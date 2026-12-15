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
        eventStartEpochMs: Double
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
        if cachedThumbnailUrl == urlString, let cached = cachedThumbnailBase64 {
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
                    cachedThumbnailUrl = urlString
                    cachedThumbnailBase64 = b64
                    return b64
                }
            }
            return nil
        } catch {
            return nil
        }
    }

    @available(iOS 16.2, *)
    private func pushLiveStepsToLockScreen(_ newSensorSteps: Int) {
        // Los callbacks de CMPedometer llegan en otra cola: el estado se toca siempre en main.
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.pushLiveStepsToLockScreen(newSensorSteps) }
            return
        }
        guard var current = latestLiveActivityState, current.mode == "dancing" else { return }
        guard let anchor = lockScreenSensorAnchor, newSensorSteps >= anchor else {
            // Primera lectura después de un sync de la app (o el sensor se reinició): queda como referencia.
            lockScreenSensorAnchor = newSensorSteps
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
            thumbnailBase64: cachedThumbnailBase64
        )
        Task {
            for activity in Activity<RootLiveEventAttributes>.activities where activity.attributes.eventId == current.eventId {
                await activity.update(ActivityContent(state: contentState, staleDate: nil, relevanceScore: 100.0))
            }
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
                self.lockScreenSensorAnchor = steps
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
                        self.pushLiveStepsToLockScreen(steps)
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
                if #available(iOS 16.2, *) {
                    self?.pushLiveStepsToLockScreen(steps)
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
                self.pushLiveStepsToLockScreen(liveSteps)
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

        // Ventana de 5 horas: la Live Activity con cuenta regresiva en Pantalla de Bloqueo
        // únicamente se activa cuando faltan 5 horas o menos para el inicio del evento.
        // En la app se muestra todo el día.
        let fiveHoursMs: Double = 5.0 * 60.0 * 60.0 * 1000.0
        let nowEpochMs = Date().timeIntervalSince1970 * 1000.0
        let msUntilStart = eventStartEpochMs - nowEpochMs

        if mode == "before_start" && msUntilStart > fiveHoursMs {
            Task {
                for activity in Activity<RootLiveEventAttributes>.activities {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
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
            eventStartEpochMs: eventStartEpochMs
        )

        if mode == "dancing" {
            let startDate = Date(timeIntervalSince1970: eventStartEpochMs / 1000.0)
            anchorLockScreenSteps(appSteps: safeSteps, eventStart: startDate)
            startBackgroundStepLoopForWidget(eventStartDate: startDate)
        } else {
            stopBackgroundStepLoopForWidget()
        }

        let contentState = RootLiveEventAttributes.ContentState(
            mode: mode,
            headerTitle: headerTitle,
            stepsCount: safeSteps,
            subtitle: subtitle,
            footerLabel: footerLabel,
            eventStartEpochMs: eventStartEpochMs
        )

        Task {
            let thumbB64 = await self.fetchCompressedThumbnailBase64(from: bannerUrl)
            let contentStateWithThumb = RootLiveEventAttributes.ContentState(
                mode: mode,
                headerTitle: headerTitle,
                stepsCount: safeSteps,
                subtitle: subtitle,
                footerLabel: footerLabel,
                eventStartEpochMs: eventStartEpochMs,
                thumbnailBase64: thumbB64
            )

            let existing = Activity<RootLiveEventAttributes>.activities.first(where: { $0.attributes.eventId == eventId })
            if let existing = existing {
                await existing.update(ActivityContent(state: contentStateWithThumb, staleDate: nil, relevanceScore: 100.0))
                DispatchQueue.main.async {
                    resolve(["supported": true, "updated": true, "activityId": existing.id, "hasThumbnail": thumbB64 != nil])
                }
                return
            }

            // Finalizar cualquier Live Activity vieja de otro evento
            for old in Activity<RootLiveEventAttributes>.activities {
                await old.end(nil, dismissalPolicy: .immediate)
            }

            let attributes = RootLiveEventAttributes(
                eventId: eventId,
                eventTitle: eventTitle,
                startHourLabel: startHourLabel,
                venueLabel: venueLabel,
                thumbnailBase64: thumbB64
            )

            do {
                let activity = try Activity.request(
                    attributes: attributes,
                    content: ActivityContent(state: contentStateWithThumb, staleDate: nil, relevanceScore: 100.0),
                    pushType: nil
                )
                DispatchQueue.main.async {
                    resolve(["supported": true, "started": true, "activityId": activity.id, "hasThumbnail": thumbB64 != nil])
                }
            } catch {
                DispatchQueue.main.async {
                    reject("Error iniciando Live Activity: \(error.localizedDescription)", error)
                }
            }
        }
    }

    @objc func stopLiveActivity(_ call: CAPPluginCall) {
        latestLiveActivityState = nil
        lockScreenSensorAnchor = nil
        stopBackgroundStepLoopForWidget()
        guard #available(iOS 16.2, *) else {
            call.resolve(["stopped": true])
            return
        }
        Task {
            for activity in Activity<RootLiveEventAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            DispatchQueue.main.async {
                call.resolve(["stopped": true])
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
