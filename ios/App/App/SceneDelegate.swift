import UIKit
import Capacitor
import CoreMotion
import ActivityKit

@objc(NativePedometerPlugin)
public class NativePedometerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativePedometerPlugin"
    public let jsName = "NativePedometer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "querySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLiveUpdates", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLiveUpdates", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkMotionPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestMotionPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "queryLastVehicleEnd", returnType: CAPPluginReturnPromise)
    ]

    /// La instancia registrada: el código nativo (RootNativeLiveStatus) arranca la Live Activity sin esperar a la página.
    static weak var shared: NativePedometerPlugin?

    override public func load() {
        NativePedometerPlugin.shared = self
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.scrollView.showsVerticalScrollIndicator = false
            self?.bridge?.webView?.scrollView.showsHorizontalScrollIndicator = false
        }
    }

    private let pedometer = CMPedometer()
    private let activityManager = CMMotionActivityManager()
    private var nativeWidgetStepTimer: Timer?
    private var cachedThumbnailUrl: String?
    private var cachedThumbnailBase64: String?
    /// Pasos que mandó la app (JS) en el último sync y lectura del sensor (CMPedometer desde el inicio del evento)
    /// en ese momento. En la pantalla de bloqueo se muestra `pasos de la app + lo que avanzó el sensor desde ahí`:
    /// así sigue subiendo con la app en segundo plano aunque el total de la app venga de otra fuente (HealthKit,
    /// Apple Watch, el backend) y sea mayor que lo que cuenta el sensor del teléfono. Antes se mostraba
    /// `max(app, sensor)` y en ese caso el número quedaba congelado hasta volver a abrir la app.
    private var lockScreenAppSteps: Int = 0
    private var lockScreenSensorAnchor: Int?
    private var latestLiveActivityState: (
        eventId: String,
        mode: String,
        headerTitle: String,
        stepsCount: Int,
        subtitle: String,
        footerLabel: String,
        eventStartEpochMs: Double,
        eventEndEpochMs: Double?
    )?

    private let isoFormatter: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private let fallbackFormatter: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private func parseISO(_ raw: String?) -> Date? {
        guard let raw = raw else { return nil }
        return isoFormatter.date(from: raw) ?? fallbackFormatter.date(from: raw)
    }

    private func fetchCompressedThumbnailBase64(from urlString: String?) async -> String? {
        guard let urlString = urlString, !urlString.isEmpty, let url = URL(string: urlString) else {
            return nil
        }
        // El caché se lee y escribe en main: varias llamadas pueden estar bajando el flyer a la vez.
        let cached = await MainActor.run { () -> String? in
            self.cachedThumbnailUrl == urlString ? self.cachedThumbnailBase64 : nil
        }
        if let cached = cached {
            return cached
        }
        do {
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let image = UIImage(data: data) else { return nil }
            let targetSize = CGSize(width: 64, height: 64)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1.0
            format.opaque = true
            let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
            let resized = renderer.image { _ in
                // Aspect-fill center crop to 64x64 @1x
                let imgSize = image.size
                let scale = max(targetSize.width / max(1, imgSize.width), targetSize.height / max(1, imgSize.height))
                let scaledW = imgSize.width * scale
                let scaledH = imgSize.height * scale
                let drawRect = CGRect(
                    x: (targetSize.width - scaledW) / 2.0,
                    y: (targetSize.height - scaledH) / 2.0,
                    width: scaledW,
                    height: scaledH
                )
                image.draw(in: drawRect)
            }
            for quality in [0.55, 0.42, 0.30, 0.20] {
                if let jpegData = resized.jpegData(compressionQuality: quality),
                   jpegData.count <= 2400 {
                    let b64 = jpegData.base64EncodedString()
                    await MainActor.run {
                        self.cachedThumbnailUrl = urlString
                        self.cachedThumbnailBase64 = b64
                    }
                    return b64
                }
            }
            return nil
        } catch {
            return nil
        }
    }

    /// Si una lectura del sensor cuenta desde la misma hora que la Live Activity (margen de 1 s por redondeos).
    private func countsFromLiveActivityStart(_ start: Date, _ liveActivityStartEpochMs: Double) -> Bool {
        abs(start.timeIntervalSince1970 * 1000.0 - liveActivityStartEpochMs) <= 1000.0
    }

    /// Suma a la Live Activity los pasos de una lectura del sensor.
    ///
    /// `countedFrom` es desde cuándo cuenta la lectura: solo sirve si es la misma hora desde la que cuenta la Live
    /// Activity. Antes `querySteps` mandaba acá el total de cualquier rango que pidiera la página, por ejemplo la
    /// puesta al día de una fiesta anterior: sus pasos (1.934 el 17/12) aparecían en la Live Activity de la fiesta de
    /// hoy, aunque la app y el backend dijeran 0.
    @available(iOS 16.2, *)
    private func pushLiveStepsToLockScreen(_ newSensorSteps: Int, countedFrom start: Date) {
        // Los callbacks de CMPedometer llegan en otra cola: el estado se toca siempre en main.
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.pushLiveStepsToLockScreen(newSensorSteps, countedFrom: start) }
            return
        }
        guard var current = latestLiveActivityState, current.mode == "dancing" else { return }
        // Una lectura de otra ventana (otra fiesta, o una hora de llegada anterior) no son pasos de esta.
        guard countsFromLiveActivityStart(start, current.eventStartEpochMs) else { return }
        // Terminada la fiesta, lo que camines ya no se suma al banner.
        if let endMs = current.eventEndEpochMs, Date().timeIntervalSince1970 * 1000.0 > endMs { return }
        guard let anchor = lockScreenSensorAnchor, newSensorSteps >= anchor else {
            // Primera lectura después de un sync de la app (o el sensor se reinició): queda como referencia.
            lockScreenSensorAnchor = newSensorSteps
            RootLockScreenStepsAnchor.save(
                eventId: current.eventId,
                eventStartEpochMs: current.eventStartEpochMs,
                appSteps: lockScreenAppSteps,
                sensorAnchor: newSensorSteps
            )
            return
        }
        let updatedSteps = max(current.stepsCount, lockScreenAppSteps + (newSensorSteps - anchor))
        guard updatedSteps != current.stepsCount else { return }
        current.stepsCount = updatedSteps
        latestLiveActivityState = current
        let contentState = RootLiveEventAttributes.ContentState(
            mode: current.mode,
            headerTitle: current.headerTitle,
            stepsCount: updatedSteps,
            subtitle: current.subtitle,
            footerLabel: current.footerLabel,
            eventStartEpochMs: current.eventStartEpochMs,
            thumbnailBase64: cachedThumbnailBase64,
            eventEndEpochMs: current.eventEndEpochMs
        )
        // Solo actualiza la que ya existe (nunca la crea) y en la misma fila que la página y el nativo.
        let attributes = RootLiveEventAttributes(
            eventId: current.eventId,
            eventTitle: "",
            startHourLabel: "",
            venueLabel: ""
        )
        let seq = RootLiveActivityStore.nextSeq()
        Task {
            _ = await RootLiveActivityStore.shared.apply(seq: seq, attributes: attributes, state: contentState, allowStart: false)
        }
    }

    /// Toma la lectura actual del sensor como referencia para los pasos que acaba de mandar la app.
    private func anchorLockScreenSteps(appSteps: Int, eventStart: Date) {
        // Los métodos del plugin corren fuera de main: el estado se toca siempre en main.
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.anchorLockScreenSteps(appSteps: appSteps, eventStart: eventStart) }
            return
        }
        lockScreenAppSteps = appSteps
        lockScreenSensorAnchor = nil
        let now = Date()
        guard CMPedometer.isStepCountingAvailable(), now > eventStart else { return }
        pedometer.queryPedometerData(from: eventStart, to: now) { [weak self] data, error in
            guard error == nil, let steps = data?.numberOfSteps.intValue else { return }
            DispatchQueue.main.async {
                guard let self = self, self.lockScreenSensorAnchor == nil else { return }
                // Si mientras tanto la Live Activity pasó a contar desde otra hora, esta referencia ya no sirve.
                guard let current = self.latestLiveActivityState,
                      self.countsFromLiveActivityStart(eventStart, current.eventStartEpochMs) else { return }
                self.lockScreenSensorAnchor = steps
                RootLockScreenStepsAnchor.save(
                    eventId: current.eventId,
                    eventStartEpochMs: current.eventStartEpochMs,
                    appSteps: self.lockScreenAppSteps,
                    sensorAnchor: steps
                )
            }
        }
    }

    private func startBackgroundStepLoopForWidget(eventStartDate: Date) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }

            // Timer nativo que consulta CMPedometer cada 4s y actualiza la Live Activity mientras la app corre.
            // Sin ubicación en background (Apple, guideline 2.5.4): con el teléfono bloqueado iOS suspende la app,
            // el timer se frena y los pasos se ponen al día al volver a abrirla (CMPedometer los sigue contando).
            self.nativeWidgetStepTimer?.invalidate()
            self.nativeWidgetStepTimer = Timer.scheduledTimer(withTimeInterval: 4.0, repeats: true) { [weak self] _ in
                guard let self = self,
                      let current = self.latestLiveActivityState,
                      current.mode == "dancing",
                      CMPedometer.isStepCountingAvailable() else {
                    return
                }
                let start = Date(timeIntervalSince1970: current.eventStartEpochMs / 1000.0)
                let now = Date()
                guard now > start else { return }
                self.pedometer.queryPedometerData(from: start, to: now) { [weak self] data, error in
                    guard let self = self, error == nil, let data = data else { return }
                    let steps = data.numberOfSteps.intValue
                    if #available(iOS 16.2, *) {
                        self.pushLiveStepsToLockScreen(steps, countedFrom: start)
                    }
                    // Notificar también al WebView por si está activo o acaba de volver al foreground
                    self.notifyListeners("pedometerUpdate", data: [
                        "steps": steps,
                        "distanceMeters": data.distance?.doubleValue ?? 0,
                        "startDate": self.isoFormatter.string(from: data.startDate),
                        "endDate": self.isoFormatter.string(from: data.endDate)
                    ])
                }
            }
        }
    }

    private func stopBackgroundStepLoopForWidget() {
        DispatchQueue.main.async { [weak self] in
            self?.nativeWidgetStepTimer?.invalidate()
            self?.nativeWidgetStepTimer = nil
        }
    }

    @objc func querySteps(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve([
                "available": false,
                "steps": 0,
                "reason": "CMPedometer step counting not available on this device"
            ])
            return
        }

        let startDate = parseISO(call.getString("startDate")) ?? Date().addingTimeInterval(-3600)
        let endDate = parseISO(call.getString("endDate")) ?? Date()

        pedometer.queryPedometerData(from: startDate, to: endDate) { [weak self] data, error in
            DispatchQueue.main.async {
                if let error = error {
                    call.reject(error.localizedDescription, nil, error)
                    return
                }
                let steps = data?.numberOfSteps.intValue ?? 0
                let distance = data?.distance?.doubleValue ?? 0
                // Solo si la consulta es desde la misma hora que la Live Activity (el conteo en vivo). La página
                // también consulta otros rangos (la puesta al día de fiestas anteriores, la vuelta a casa) y esos
                // pasos no son de la fiesta que se está mostrando.
                if #available(iOS 16.2, *) {
                    self?.pushLiveStepsToLockScreen(steps, countedFrom: startDate)
                }
                call.resolve([
                    "available": true,
                    "steps": steps,
                    "distanceMeters": distance,
                    "startDate": self?.isoFormatter.string(from: data?.startDate ?? startDate) ?? "",
                    "endDate": self?.isoFormatter.string(from: data?.endDate ?? endDate) ?? "",
                    "authStatus": CMPedometer.authorizationStatus().rawValue
                ])
            }
        }
    }

    @objc func startLiveUpdates(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["available": false, "started": false])
            return
        }
        let startDate = parseISO(call.getString("startDate")) ?? Date()
        pedometer.stopUpdates()
        pedometer.startUpdates(from: startDate) { [weak self] data, error in
            guard let self = self else { return }
            if let error = error {
                self.notifyListeners("pedometerError", data: ["message": error.localizedDescription])
                return
            }
            guard let data = data else { return }
            let liveSteps = data.numberOfSteps.intValue
            if #available(iOS 16.2, *) {
                self.pushLiveStepsToLockScreen(liveSteps, countedFrom: startDate)
            }
            self.notifyListeners("pedometerUpdate", data: [
                "steps": liveSteps,
                "distanceMeters": data.distance?.doubleValue ?? 0,
                "startDate": self.isoFormatter.string(from: data.startDate),
                "endDate": self.isoFormatter.string(from: data.endDate)
            ])
        }
        call.resolve(["available": true, "started": true])
    }

    @objc func stopLiveUpdates(_ call: CAPPluginCall) {
        pedometer.stopUpdates()
        call.resolve(["stopped": true])
    }

    /// Permiso de Motion & Fitness (CMAuthorizationStatus: 0 sin determinar, 1 restringido, 2 negado, 3 autorizado).
    /// La hoja de permisos del primer inicio (PermissionsPrompt) lo consulta para saber si falta preguntar.
    @objc func checkMotionPermission(_ call: CAPPluginCall) {
        call.resolve([
            "available": CMPedometer.isStepCountingAvailable(),
            "status": CMPedometer.authorizationStatus().rawValue
        ])
    }

    /// iOS no tiene un pedido explícito de Motion & Fitness: el diálogo sale con la primera consulta al podómetro.
    /// Se consulta el último minuto y se responde cuando la persona eligió (el resultado de la consulta no importa).
    @objc func requestMotionPermission(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["available": false, "status": CMPedometer.authorizationStatus().rawValue])
            return
        }
        guard CMPedometer.authorizationStatus() == .notDetermined else {
            call.resolve(["available": true, "status": CMPedometer.authorizationStatus().rawValue])
            return
        }
        let now = Date()
        pedometer.queryPedometerData(from: now.addingTimeInterval(-60), to: now) { _, _ in
            DispatchQueue.main.async {
                call.resolve(["available": true, "status": CMPedometer.authorizationStatus().rawValue])
            }
        }
    }

    /// Historial de movimiento de iOS (Motion & Fitness, el mismo permiso que el podómetro; iOS guarda 7 días): a qué
    /// hora terminó el último tramo en vehículo (auto, Uber, ómnibus) entre startDate y endDate. La app lo usa para
    /// estimar tu llegada a la fiesta cuando abriste root recién adentro (src/lib/danceArrival.ts). El tramo termina
    /// con la primera actividad a pie o quieta fuera del vehículo; si al final seguías en el vehículo, termina en
    /// endDate. Sin tramos en vehículo no manda `vehicleEndDate`. No usa ubicación.
    @objc func queryLastVehicleEnd(_ call: CAPPluginCall) {
        guard CMMotionActivityManager.isActivityAvailable() else {
            call.resolve(["available": false])
            return
        }
        guard let startDate = parseISO(call.getString("startDate")),
              let endDate = parseISO(call.getString("endDate")),
              startDate < endDate else {
            call.reject("startDate y endDate son obligatorios y startDate tiene que ser anterior")
            return
        }
        activityManager.queryActivityStarting(from: startDate, to: endDate, to: OperationQueue.main) { [weak self] activities, error in
            if let error = error {
                call.reject(error.localizedDescription, nil, error)
                return
            }
            var inVehicle = false
            var lastVehicleEnd: Date?
            for activity in activities ?? [] {
                guard activity.confidence != .low else { continue }
                if activity.automotive {
                    inVehicle = true
                } else if inVehicle && (activity.walking || activity.running || activity.stationary || activity.cycling) {
                    inVehicle = false
                    lastVehicleEnd = activity.startDate
                }
            }
            if inVehicle {
                lastVehicleEnd = endDate
            }
            var result: [String: Any] = [
                "available": true,
                "authStatus": CMMotionActivityManager.authorizationStatus().rawValue
            ]
            if let end = lastVehicleEnd, let iso = self?.isoFormatter.string(from: end) {
                result["vehicleEndDate"] = iso
            }
            call.resolve(result)
        }
    }

    /// Abre los ajustes de root en la app Ajustes, para activar un permiso que se negó.
    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.resolve(["opened": false])
                return
            }
            UIApplication.shared.open(url) { opened in
                call.resolve(["opened": opened])
            }
        }
    }

    @objc func syncLiveActivity(_ call: CAPPluginCall) {
        var options: [String: Any] = [:]
        for (key, value) in (call.options ?? [:]) {
            if let key = key as? String { options[key] = value }
        }
        applyLiveActivity(
            options: options,
            resolve: { call.resolve($0) },
            reject: { message, error in call.reject(message, nil, error) }
        )
    }

    /// Arranca o actualiza la Live Activity. La usan la página (syncLiveActivity) y el código nativo al abrir la app
    /// (RootNativeLiveStatus), con las mismas opciones.
    func applyLiveActivity(
        options: [String: Any],
        resolve: @escaping ([String: Any]) -> Void,
        reject: @escaping (String, Error?) -> Void
    ) {
        // La página llama desde la cola del plugin y el nativo desde main: el estado (latestLiveActivityState, el
        // ancla de pasos, el timer) se toca solo en main. Antes dos llamadas a la vez podían romper la memoria.
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.applyLiveActivity(options: options, resolve: resolve, reject: reject)
            }
            return
        }
        guard #available(iOS 16.2, *) else {
            resolve(["supported": false, "reason": "iOS 16.2+ required"])
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            resolve(["supported": false, "reason": "Live Activities disabled in iOS Settings"])
            return
        }

        func string(_ key: String) -> String? { options[key] as? String }
        func number(_ key: String) -> Double? { (options[key] as? NSNumber)?.doubleValue }

        let eventId = string("eventId") ?? ""
        let eventTitle = string("eventTitle") ?? "Evento Root"
        let startHourLabel = string("startHourLabel") ?? "23:59"
        let venueLabel = string("venueLabel") ?? eventTitle
        let bannerUrl = string("bannerUrl")
        let mode = string("mode") ?? "before_start"
        let headerTitle = string("headerTitle") ?? "TU EVENTO DE HOY"
        let requestedSteps = number("stepsCount").map { Int($0) } ?? 0
        let subtitle = string("subtitle") ?? ""
        let footerLabel = string("footerLabel") ?? "Ver entradas y detalles"
        let eventStartEpochMs = number("eventStartEpochMs") ?? (Date().timeIntervalSince1970 * 1000.0)
        // Sin hora de fin (página vieja) el banner queda como antes: "En vivo" hasta que se abre la app.
        let eventEndEpochMs = number("eventEndEpochMs").flatMap { $0 > eventStartEpochMs ? $0 : nil }

        // Ventana de 5 horas: la Live Activity con cuenta regresiva en Pantalla de Bloqueo
        // únicamente se activa cuando faltan 5 horas o menos para el inicio del evento.
        // En la app se muestra todo el día.
        let fiveHoursMs: Double = 5.0 * 60.0 * 60.0 * 1000.0
        let nowEpochMs = Date().timeIntervalSince1970 * 1000.0
        let msUntilStart = eventStartEpochMs - nowEpochMs

        // Número de orden de esta llamada, antes de cualquier espera (ver RootLiveActivityStore).
        let seq = RootLiveActivityStore.nextSeq()

        if mode == "before_start" && msUntilStart > fiveHoursMs {
            Task {
                await RootLiveActivityStore.shared.endAll(seq: seq)
            }
            resolve([
                "supported": true,
                "started": false,
                "reason": "more_than_5_hours_away",
                "msUntilStart": msUntilStart
            ])
            return
        }

        let previousSteps = (latestLiveActivityState?.eventId == eventId) ? (latestLiveActivityState?.stepsCount ?? 0) : 0
        let safeSteps = max(requestedSteps, previousSteps)

        latestLiveActivityState = (
            eventId: eventId,
            mode: mode,
            headerTitle: headerTitle,
            stepsCount: safeSteps,
            subtitle: subtitle,
            footerLabel: footerLabel,
            eventStartEpochMs: eventStartEpochMs,
            eventEndEpochMs: eventEndEpochMs
        )

        if mode == "dancing" {
            let startDate = Date(timeIntervalSince1970: eventStartEpochMs / 1000.0)
            anchorLockScreenSteps(appSteps: safeSteps, eventStart: startDate)
            startBackgroundStepLoopForWidget(eventStartDate: startDate)
        } else {
            stopBackgroundStepLoopForWidget()
        }

        Task {
            let thumbB64 = await self.fetchCompressedThumbnailBase64(from: bannerUrl)
            let contentStateWithThumb = RootLiveEventAttributes.ContentState(
                mode: mode,
                headerTitle: headerTitle,
                stepsCount: safeSteps,
                subtitle: subtitle,
                footerLabel: footerLabel,
                eventStartEpochMs: eventStartEpochMs,
                thumbnailBase64: thumbB64,
                eventEndEpochMs: eventEndEpochMs
            )

            let attributes = RootLiveEventAttributes(
                eventId: eventId,
                eventTitle: eventTitle,
                startHourLabel: startHourLabel,
                venueLabel: venueLabel,
                thumbnailBase64: thumbB64
            )
            // Reusa la del evento si ya existe, termina las sobrantes y solo si no hay ninguna la crea. En fila con
            // las demás llamadas: la página y el nativo nunca crean dos.
            let outcome = await RootLiveActivityStore.shared.apply(
                seq: seq,
                attributes: attributes,
                state: contentStateWithThumb,
                allowStart: true
            )
            DispatchQueue.main.async {
                switch outcome {
                case .started(let id):
                    resolve(["supported": true, "started": true, "activityId": id, "hasThumbnail": thumbB64 != nil])
                case .updated(let id):
                    resolve(["supported": true, "updated": true, "activityId": id, "hasThumbnail": thumbB64 != nil])
                case .superseded, .notRunning:
                    resolve(["supported": true, "started": false, "reason": "superseded"])
                case .failed(let error):
                    reject("Error iniciando Live Activity: \(error.localizedDescription)", error)
                }
            }
        }
    }

    /// Pasos que puso en la Live Activity el toque al flyer (`RootLiveStepsRefresher`), para no volver a mostrar menos.
    func noteRefreshedLockScreenSteps(eventId: String, eventStartEpochMs: Double, steps: Int) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.noteRefreshedLockScreenSteps(eventId: eventId, eventStartEpochMs: eventStartEpochMs, steps: steps)
            }
            return
        }
        guard var current = latestLiveActivityState,
              current.eventId == eventId,
              current.eventStartEpochMs == eventStartEpochMs,
              steps > current.stepsCount else { return }
        current.stepsCount = steps
        latestLiveActivityState = current
    }

    @objc func stopLiveActivity(_ call: CAPPluginCall) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.stopLiveActivity(call) }
            return
        }
        latestLiveActivityState = nil
        lockScreenSensorAnchor = nil
        RootLockScreenStepsAnchor.clear()
        stopBackgroundStepLoopForWidget()
        guard #available(iOS 16.2, *) else {
            call.resolve(["stopped": true])
            return
        }
        let seq = RootLiveActivityStore.nextSeq()
        Task {
            await RootLiveActivityStore.shared.endAll(seq: seq)
            DispatchQueue.main.async {
                call.resolve(["stopped": true])
            }
        }
    }
}

/// Única puerta para crear, actualizar y terminar la Live Activity de pasos.
///
/// Antes cada llamada (la página con `syncLiveActivity`, el nativo al abrir con `applyLiveActivity` y el timer del
/// podómetro) corría en su propio `Task`, bajaba el flyer y recién después miraba `Activity.activities`. Si dos
/// llamadas miraban antes de que alguna llamara a `Activity.request` (pasa al abrir la app en la fiesta: el nativo y
/// la página arrancan juntas, y la página vuelve a llamar con cada cambio de pasos), las dos pedían una actividad y en
/// la pantalla de bloqueo quedaban dos banners de pasos.
///
/// Ahora las operaciones van en fila, de a una y en orden de llegada (`enqueue`): cada una espera a que termine la
/// anterior, incluidas sus esperas (`await end/update`), así que nunca hay dos chequeos de `activities` a la vez.
/// Además cada llamada recibe un número (`nextSeq`) en el momento en que se hace: si una vieja llega tarde (bajó el
/// flyer más lento) y otra más nueva ya se aplicó, se descarta, para no volver atrás los pasos ni revivir una
/// actividad que ya se terminó.
@available(iOS 16.2, *)
actor RootLiveActivityStore {
    static let shared = RootLiveActivityStore()

    enum Outcome {
        case started(String)
        case updated(String)
        case superseded
        case notRunning
        case failed(Error)
    }

    private static let seqLock = NSLock()
    private static var lastIssuedSeq: UInt64 = 0

    /// Número de orden de una llamada. Se pide en el momento de la llamada, antes de cualquier espera.
    nonisolated static func nextSeq() -> UInt64 {
        seqLock.lock()
        defer { seqLock.unlock() }
        lastIssuedSeq += 1
        return lastIssuedSeq
    }

    private var lastAppliedSeq: UInt64 = 0
    private var tail: Task<Void, Never>?

    /// Corre `operation` después de todas las anteriores (aunque esas se suspendan en un `await`).
    private func enqueue<T: Sendable>(_ operation: @escaping @Sendable () async -> T) async -> T {
        let previous = tail
        let task = Task { () -> T in
            await previous?.value
            return await operation()
        }
        tail = Task { _ = await task.value }
        return await task.value
    }

    /// Marca la llamada como aplicada si es la más nueva hasta ahora; false si ya se aplicó una posterior.
    private func claim(_ seq: UInt64) -> Bool {
        guard seq > lastAppliedSeq else { return false }
        lastAppliedSeq = seq
        return true
    }

    /// Actividades que siguen en pantalla (las terminadas pueden seguir un rato en `activities`).
    private static func liveActivities() -> [Activity<RootLiveEventAttributes>] {
        Activity<RootLiveEventAttributes>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    /// Deja una sola actividad, la del evento, con este contenido. Reusa la que haya (la más vieja) y termina las
    /// sobrantes: duplicadas del mismo evento o de otro evento. Si no hay ninguna y `allowStart`, la crea.
    func apply(
        seq: UInt64,
        attributes: RootLiveEventAttributes,
        state: RootLiveEventAttributes.ContentState,
        allowStart: Bool
    ) async -> Outcome {
        await enqueue { [self] in
            let live = Self.liveActivities()
            let mine = live.filter { $0.attributes.eventId == attributes.eventId }
            let keep = mine.first
            // Una actualización del timer sin actividad no hace nada ni gana el turno: si no, le ganaría a la llamada
            // de la página que la está por crear (todavía bajando el flyer) y esa se descartaría.
            if keep == nil && !allowStart { return .notRunning }
            guard await self.claim(seq) else { return .superseded }
            for activity in live where activity.id != keep?.id {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            if let keep = keep {
                var newState = state
                // La línea de la crew la maneja el nativo (`setCrewLine`): las actualizaciones de pasos no la borran.
                newState.crewLine = await self.crewLine
                newState.crewLink = await self.crewLink
                if newState.eventEndEpochMs == nil { newState.eventEndEpochMs = keep.content.state.eventEndEpochMs }
                // El timer no siempre tiene el flyer a mano: se conserva el que ya muestra.
                if newState.thumbnailBase64 == nil {
                    newState.thumbnailBase64 = keep.content.state.thumbnailBase64
                }
                // Mientras cuenta los pasos de la misma ventana nunca muestra menos. Hace falta por el toque al flyer:
                // si iOS había cerrado la app, la actualiza un proceso nuevo y la página, al abrirse, puede mandar
                // un número menor antes de leer el sensor (antes de eso solo se cuidaba en memoria).
                let shown = keep.content.state
                if newState.mode == "dancing", shown.mode == "dancing",
                   abs(newState.eventStartEpochMs - shown.eventStartEpochMs) <= 1000.0 {
                    newState.stepsCount = max(newState.stepsCount, shown.stepsCount)
                }
                await keep.update(ActivityContent(state: newState, staleDate: newState.eventEnd, relevanceScore: 100.0))
                return .updated(keep.id)
            }
            let content = ActivityContent(state: state, staleDate: state.eventEnd, relevanceScore: 100.0)
            guard allowStart else { return .notRunning }
            do {
                let activity = try Activity.request(attributes: attributes, content: content, pushType: nil)
                return .started(activity.id)
            } catch {
                return .failed(error)
            }
        }
    }

    /// "Buscar a la crew" con el teléfono bloqueado: la línea "X te está buscando · N m" (nil la saca).
    private var crewLine: String?
    private var crewLink: String?

    /// Pone o saca la línea de la crew en la actividad que esté en pantalla, sin tocar pasos ni flyer. No crea una
    /// actividad: false si no hay ninguna (ver `RootFinderBackground`).
    @discardableResult
    func setCrewLine(_ line: String?, link: String?) async -> Bool {
        await enqueue { [self] in
            await self.storeCrewLine(line, link: link)
            guard let activity = Self.liveActivities().first else { return false }
            var state = activity.content.state
            guard state.crewLine != line || state.crewLink != link else { return true }
            state.crewLine = line
            state.crewLink = link
            await activity.update(ActivityContent(state: state, staleDate: state.eventEnd, relevanceScore: 100.0))
            return true
        }
    }

    private func storeCrewLine(_ line: String?, link: String?) {
        crewLine = line
        crewLink = link
    }

    /// Si hay una actividad de pasos en pantalla (UWB sigue en segundo plano solo con una Live Activity, iOS 18.4+).
    static func hasLiveActivity() -> Bool {
        !liveActivities().isEmpty
    }

    /// Termina todas las actividades de pasos.
    func endAll(seq: UInt64) async {
        await enqueue { [self] in
            guard await self.claim(seq) else { return }
            for activity in Activity<RootLiveEventAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
    }
}

/// Referencia de pasos de la pantalla de bloqueo (ver `lockScreenAppSteps` en `NativePedometerPlugin`), guardada en
/// el teléfono: si iOS cerró la app, el toque al flyer corre en un proceso nuevo y sin esto no sabría cuántos pasos
/// mandó la app (pueden venir de Salud o del backend y ser más que los del sensor).
enum RootLockScreenStepsAnchor {
    private static let key = "root.liveActivity.stepsAnchor"

    struct Value {
        let eventId: String
        let eventStartEpochMs: Double
        let appSteps: Int
        let sensorAnchor: Int
    }

    static func save(eventId: String, eventStartEpochMs: Double, appSteps: Int, sensorAnchor: Int) {
        UserDefaults.standard.set([
            "eventId": eventId,
            "eventStartEpochMs": eventStartEpochMs,
            "appSteps": appSteps,
            "sensorAnchor": sensorAnchor
        ], forKey: key)
    }

    static func load() -> Value? {
        guard let raw = UserDefaults.standard.dictionary(forKey: key),
              let eventId = raw["eventId"] as? String,
              let start = (raw["eventStartEpochMs"] as? NSNumber)?.doubleValue,
              let appSteps = (raw["appSteps"] as? NSNumber)?.intValue,
              let sensorAnchor = (raw["sensorAnchor"] as? NSNumber)?.intValue else { return nil }
        return Value(eventId: eventId, eventStartEpochMs: start, appSteps: appSteps, sensorAnchor: sensorAnchor)
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
    }
}

/// Lo que hace el toque al flyer de la Live Activity (`RootRefreshStepsIntent`, iOS 17+). Corre en la app, que iOS
/// despierta unos segundos en segundo plano: lee el podómetro desde la hora en que cuenta la Live Activity y la
/// actualiza. No usa ubicación ni pide permisos; Salud no se lee porque con el teléfono bloqueado no está disponible.
/// Los pasos no se mandan al backend: se guardan al abrir la app, como siempre (el backend suma diferencias y la
/// página manda las suyas; mandarlas también desde acá las contaría dos veces).
@available(iOS 17.0, *)
enum RootLiveStepsRefresher {
    /// Lo mínimo que se ven las flechas sobre el flyer, para que se note que el toque hizo algo.
    private static let minimumSpinnerNanos: UInt64 = 600_000_000

    static func refresh(eventId: String) async {
        guard let activity = Activity<RootLiveEventAttributes>.activities.first(where: {
            $0.attributes.eventId == eventId && ($0.activityState == .active || $0.activityState == .stale)
        }) else { return }
        let shown = activity.content.state
        guard shown.mode == "dancing" else { return }
        let start = Date(timeIntervalSince1970: shown.eventStartEpochMs / 1000.0)
        guard CMPedometer.isStepCountingAvailable(), Date() > start else { return }

        var spinning = shown
        spinning.refreshing = true
        await apply(spinning, to: activity)

        async let wait: Void? = try? Task.sleep(nanoseconds: minimumSpinnerNanos)
        // Después del fin se cuenta solo hasta esa hora: el toque deja el total de la fiesta, no lo de la vuelta.
        let sensorSteps = await querySensorSteps(from: start, to: min(Date(), shown.eventEnd ?? .distantFuture))
        _ = await wait

        // Parte de lo que muestra ahora (pudo cambiar mientras se leía el sensor).
        var final = activity.content.state
        final.refreshing = nil
        if let sensorSteps = sensorSteps {
            var steps = sensorSteps
            if let anchor = RootLockScreenStepsAnchor.load(),
               anchor.eventId == eventId,
               abs(anchor.eventStartEpochMs - shown.eventStartEpochMs) <= 1000.0,
               sensorSteps >= anchor.sensorAnchor {
                steps = anchor.appSteps + (sensorSteps - anchor.sensorAnchor)
            }
            final.stepsCount = max(final.stepsCount, steps)
        }
        await apply(final, to: activity)
        NativePedometerPlugin.shared?.noteRefreshedLockScreenSteps(
            eventId: eventId,
            eventStartEpochMs: shown.eventStartEpochMs,
            steps: final.stepsCount
        )
    }

    /// En la misma fila que la página, el nativo y el timer; nunca la crea.
    private static func apply(_ state: RootLiveEventAttributes.ContentState, to activity: Activity<RootLiveEventAttributes>) async {
        let seq = RootLiveActivityStore.nextSeq()
        _ = await RootLiveActivityStore.shared.apply(
            seq: seq,
            attributes: activity.attributes,
            state: state,
            allowStart: false
        )
    }

    private static func querySensorSteps(from start: Date, to end: Date) async -> Int? {
        let pedometer = CMPedometer()
        return await withCheckedContinuation { continuation in
            pedometer.queryPedometerData(from: start, to: end) { data, error in
                // Retiene el podómetro hasta que responde.
                _ = pedometer
                continuation.resume(returning: error == nil ? data?.numberOfSteps.intValue : nil)
            }
        }
    }
}

class RootBridgeViewController: CAPBridgeViewController {
    private var verticalIndicatorObservation: NSKeyValueObservation?
    private var horizontalIndicatorObservation: NSKeyValueObservation?

    private func hideNativeScrollIndicators() {
        guard let scrollView = webView?.scrollView else { return }
        scrollView.showsVerticalScrollIndicator = false
        scrollView.showsHorizontalScrollIndicator = false

        if verticalIndicatorObservation == nil {
            verticalIndicatorObservation = scrollView.observe(\.showsVerticalScrollIndicator, options: [.new]) { sv, _ in
                if sv.showsVerticalScrollIndicator {
                    sv.showsVerticalScrollIndicator = false
                }
            }
        }
        if horizontalIndicatorObservation == nil {
            horizontalIndicatorObservation = scrollView.observe(\.showsHorizontalScrollIndicator, options: [.new]) { sv, _ in
                if sv.showsHorizontalScrollIndicator {
                    sv.showsHorizontalScrollIndicator = false
                }
            }
        }
    }

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(NativePedometerPlugin())
        bridge?.registerPluginInstance(RootSessionPlugin())
        bridge?.registerPluginInstance(RootFinderPlugin())
        hideNativeScrollIndicators()
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        hideNativeScrollIndicators()
    }

    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        hideNativeScrollIndicators()
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = RootBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    /// Al abrir la app y al volver a primer plano: live-status nativo, sin esperar a que cargue la página
    /// (ver RootNativeSession.swift). Con mala señal la página puede no cargar nunca.
    func sceneDidBecomeActive(_ scene: UIScene) {
        RootNativeLiveStatus.shared.run()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
