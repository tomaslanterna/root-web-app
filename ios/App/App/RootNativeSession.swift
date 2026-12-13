import UIKit
import Capacitor
import CoreLocation
import CoreMotion
import Security

// La fiesta sin depender de la página.
//
// Con mala señal en una fiesta la WebView a veces no carga, y si no carga no corre nada: ni live-status (que registra
// tu llegada en el backend) ni la Live Activity. Por eso, apenas se abre la app, el código nativo:
//   1. pide live-status por su cuenta (un pedido chico, en paralelo con la carga de la página) con el GPS si el permiso
//      ya está dado (nunca lo pide);
//   2. si no hay red pero el GPS te pone dentro de la geocerca de tu fiesta de hoy, guarda la lectura y la manda
//      después con POST /v1/dance/arrival (sesión de URLSession en segundo plano: iOS la termina aunque se cierre la app);
//   3. si estás en la fiesta, arranca la Live Activity con los pasos;
//   4. después de la fiesta manda el total de pasos del podómetro (POST /v1/dance/catch-up, idempotente).
// La página le pasa la sesión (token, id, email, usuario y URL del backend) con RootSession.setSession; el token queda
// en el Keychain. Ver también src/lib/nativeSession.ts.

// MARK: - Sesión guardada

struct RootNativeSessionData: Codable {
    let token: String
    let userId: String
    let email: String?
    let username: String?
    let apiBaseUrl: String
}

final class RootSessionStore {
    static let shared = RootSessionStore()

    private let service = "com.emnetwork.root.session"
    private let account = "session"
    private let installedKey = "root.native.sessionInstalled"
    private var cached: RootNativeSessionData?
    private var loaded = false
    private let lock = NSLock()

    private init() {
        // El Keychain sobrevive a desinstalar la app; localStorage no. Tras reinstalar, la sesión vieja se borra para que
        // el nativo no siga usando una cuenta que la página ya no tiene.
        if !UserDefaults.standard.bool(forKey: installedKey) {
            deleteItem()
            UserDefaults.standard.set(true, forKey: installedKey)
        }
    }

    func load() -> RootNativeSessionData? {
        lock.lock(); defer { lock.unlock() }
        if loaded { return cached }
        loaded = true
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else {
            cached = nil
            return nil
        }
        cached = try? JSONDecoder().decode(RootNativeSessionData.self, from: data)
        return cached
    }

    func save(_ session: RootNativeSessionData) {
        lock.lock(); defer { lock.unlock() }
        guard let data = try? JSONEncoder().encode(session) else { return }
        deleteItem()
        var attributes = baseQuery()
        attributes[kSecValueData as String] = data
        // Disponible con el teléfono bloqueado después del primer desbloqueo; nunca sale del dispositivo.
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(attributes as CFDictionary, nil)
        cached = session
        loaded = true
    }

    func clear() {
        lock.lock(); defer { lock.unlock() }
        deleteItem()
        cached = nil
        loaded = true
    }

    private func baseQuery() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    private func deleteItem() {
        SecItemDelete(baseQuery() as CFDictionary)
    }
}

// MARK: - Datos de la fiesta guardados (sin secretos: UserDefaults)

/// La fiesta de hoy con su geocerca: para decidir sin conexión si una lectura de GPS te pone adentro.
struct RootArmedEvent: Codable {
    let eventId: String
    let lat: Double
    let lng: Double
    let radiusMeters: Double
    let startMs: Double
    let endMs: Double
}

/// Una lectura tomada adentro de la geocerca que todavía no llegó al backend.
struct RootPendingArrival: Codable {
    let userId: String
    let eventId: String
    let lat: Double
    let lng: Double
    let accuracy: Double
    let observedAt: Date
    var queuedAt: Date?
}

/// Hasta cuándo vale la pena preguntar por la puesta al día y, si la app te vio afuera, desde cuándo.
struct RootCatchUpHint: Codable {
    let userId: String
    let eventId: String
    let endMs: Double
    var leftAtMs: Double?
    var lastAttemptMs: Double?
    var done: [String]
}

enum RootNativeStore {
    private static let armedKey = "root.native.armedEvent"
    private static let pendingKey = "root.native.pendingArrival"
    private static let hintKey = "root.native.catchUpHint"
    private static let lastStatusKey = "root.native.lastLiveStatus"

    static func get<T: Decodable>(_ key: String) -> T? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    static func set<T: Encodable>(_ key: String, _ value: T?) {
        if let value = value, let data = try? JSONEncoder().encode(value) {
            UserDefaults.standard.set(data, forKey: key)
        } else {
            UserDefaults.standard.removeObject(forKey: key)
        }
    }

    static var armedEvent: RootArmedEvent? {
        get { get(armedKey) }
        set { set(armedKey, newValue) }
    }
    static var pendingArrival: RootPendingArrival? {
        get { get(pendingKey) }
        set { set(pendingKey, newValue) }
    }
    static var catchUpHint: RootCatchUpHint? {
        get { get(hintKey) }
        set { set(hintKey, newValue) }
    }
    /// Último live-status nativo, tal cual vino del backend, para que la página no repita el pedido.
    static var lastLiveStatus: [String: Any]? {
        get {
            guard let data = UserDefaults.standard.data(forKey: lastStatusKey) else { return nil }
            return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        }
        set {
            if let value = newValue, let data = try? JSONSerialization.data(withJSONObject: value) {
                UserDefaults.standard.set(data, forKey: lastStatusKey)
            } else {
                UserDefaults.standard.removeObject(forKey: lastStatusKey)
            }
        }
    }

    static func clearAll() {
        armedEvent = nil
        pendingArrival = nil
        catchUpHint = nil
        lastLiveStatus = nil
    }
}

// MARK: - Fechas (mismas reglas que src/hooks/useDanceSync.ts)

enum RootEventDates {
    /// En la DB la hora de la fiesta es la hora local nominal (ej. "23:00:00Z" son las 23:00 de Uruguay): se toma la
    /// fecha y hora sin la zona y se interpreta en -03:00, como parseEventRealDate de la web.
    static func parseEventRealDate(_ raw: Any?) -> Date? {
        guard let text = raw as? String, text.count >= 19 else { return nil }
        let nominal = String(text.replacingOccurrences(of: " ", with: "T").prefix(19))
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: -3 * 3600)
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return formatter.date(from: nominal)
    }

    /// Un instante real RFC 3339 (arrivedAt, countFrom, endsAt).
    static func parseInstant(_ raw: Any?) -> Date? {
        guard let text = raw as? String, !text.isEmpty else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }

    static func iso(_ date: Date) -> String {
        ISO8601DateFormatter().string(from: date)
    }

    static func startHourLabel(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "es_AR")
        formatter.timeZone = TimeZone(identifier: "America/Argentina/Buenos_Aires")
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }
}

// MARK: - Ubicación (solo si el permiso ya está dado)

final class RootOneShotLocation: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var completion: ((CLLocation?) -> Void)?
    private var timer: Timer?

    /// Una lectura rápida. Sin permiso concedido devuelve nil sin mostrar ningún diálogo: el permiso lo pide la hoja de
    /// permisos del primer inicio (PermissionsPrompt), que explica para qué es.
    func fetch(timeout: TimeInterval, completion: @escaping (CLLocation?) -> Void) {
        DispatchQueue.main.async {
            let status: CLAuthorizationStatus
            if #available(iOS 14.0, *) {
                status = self.manager.authorizationStatus
            } else {
                status = CLLocationManager.authorizationStatus()
            }
            guard status == .authorizedWhenInUse || status == .authorizedAlways else {
                completion(nil)
                return
            }
            self.completion = completion
            self.manager.delegate = self
            self.manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            self.manager.requestLocation()
            self.timer = Timer.scheduledTimer(withTimeInterval: timeout, repeats: false) { [weak self] _ in
                // Adentro de un boliche el GPS tarda: la última lectura del sistema si es de hace menos de 2 minutos.
                guard let self = self else { return }
                let last = self.manager.location
                self.finish(last.flatMap { -$0.timestamp.timeIntervalSinceNow < 120 ? $0 : nil })
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        finish(locations.last)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let last = manager.location
        finish(last.flatMap { -$0.timestamp.timeIntervalSinceNow < 120 ? $0 : nil })
    }

    private func finish(_ location: CLLocation?) {
        timer?.invalidate()
        timer = nil
        guard let completion = completion else { return }
        self.completion = nil
        completion(location)
    }
}

// MARK: - Coordinador

final class RootNativeLiveStatus: NSObject, URLSessionDataDelegate {
    static let shared = RootNativeLiveStatus()

    /// No más de un live-status nativo cada 45 s (al volver a la app llegan juntos varios avisos).
    private static let minIntervalSec: TimeInterval = 45
    /// La puesta al día sale recién 30 min después del fin: para entonces la página ya mandó lo que tenía pendiente
    /// (sus pasos son deltas; si llegaran después de este total, se sumarían dos veces).
    private static let catchUpDelaySec: TimeInterval = 30 * 60
    private static let catchUpMaxAgeSec: TimeInterval = 7 * 24 * 3600
    private static let maxAccuracyMeters: Double = 250
    static let backgroundSessionId = "com.emnetwork.root.dance-arrival"

    private var lastRunAt: Date?
    private var running = false
    private let location = RootOneShotLocation()
    private let pedometer = CMPedometer()
    /// El completion que iOS da al despertar la app por la sesión en segundo plano (AppDelegate).
    var backgroundCompletionHandler: (() -> Void)?
    /// Cuerpos de respuesta de la sesión en segundo plano, por tarea.
    private var responseStatus: [Int: Int] = [:]

    /// La página escucha "nativeLiveStatus" para usar este resultado en vez de pedir otro.
    weak var plugin: RootSessionPlugin?

    private lazy var foregroundSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 20
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    private lazy var backgroundSession: URLSession = {
        let config = URLSessionConfiguration.background(withIdentifier: RootNativeLiveStatus.backgroundSessionId)
        config.sessionSendsLaunchEvents = true
        config.isDiscretionary = false
        config.timeoutIntervalForResource = 7 * 24 * 3600
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    /// Se llama al abrir la app y cada vez que vuelve a primer plano (SceneDelegate).
    func run(force: Bool = false) {
        DispatchQueue.main.async {
            if self.running { return }
            if !force, let last = self.lastRunAt, Date().timeIntervalSince(last) < Self.minIntervalSec { return }
            guard let session = RootSessionStore.shared.load() else { return }
            self.running = true
            self.lastRunAt = Date()
            _ = self.backgroundSession // retoma las subidas pendientes de una ejecución anterior
            self.queuePendingArrivalIfNeeded(session: session)
            self.location.fetch(timeout: 6) { fix in
                self.requestLiveStatus(session: session, fix: fix) {
                    self.runCatchUpIfDue(session: session)
                    DispatchQueue.main.async { self.running = false }
                }
            }
        }
    }

    func clearState() {
        RootNativeStore.clearAll()
    }

    /// Recrea la sesión en segundo plano para que iOS le entregue los resultados de las subidas (AppDelegate).
    func resumeBackgroundSession() {
        DispatchQueue.main.async { _ = self.backgroundSession }
    }

    // MARK: live-status

    private func requestLiveStatus(session: RootNativeSessionData, fix: CLLocation?, done: @escaping () -> Void) {
        guard var components = URLComponents(string: session.apiBaseUrl + "/v1/events/live-status") else { done(); return }
        if let fix = fix {
            components.queryItems = [URLQueryItem(name: "lat", value: String(fix.coordinate.latitude)),
                                     URLQueryItem(name: "lng", value: String(fix.coordinate.longitude))]
        } else {
            components.queryItems = [URLQueryItem(name: "lat", value: "0"), URLQueryItem(name: "lng", value: "0"),
                                     URLQueryItem(name: "hasLocation", value: "false")]
        }
        guard let url = components.url else { done(); return }
        var request = URLRequest(url: url)
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        foregroundSession.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 {
                // El token venció o se cerró la sesión en otro lado: el nativo deja de usarlo.
                RootSessionStore.shared.clear()
                self.clearState()
                done()
                return
            }
            guard error == nil, status == 200, let data = data,
                  let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                // Sin red (o el backend no respondió): si el GPS te pone en tu fiesta de hoy, se guarda la lectura.
                self.recordOfflineArrival(session: session, fix: fix)
                done()
                return
            }
            self.handleLiveStatus(json, session: session, fix: fix)
            done()
        }.resume()
    }

    private func handleLiveStatus(_ json: [String: Any], session: RootNativeSessionData, fix: CLLocation?) {
        let now = Date()
        var stored: [String: Any] = ["status": json, "at": now.timeIntervalSince1970 * 1000, "userId": session.userId]
        if let fix = fix {
            stored["fix"] = ["lat": fix.coordinate.latitude, "lng": fix.coordinate.longitude,
                             "accuracy": fix.horizontalAccuracy, "at": fix.timestamp.timeIntervalSince1970 * 1000]
        }
        RootNativeStore.lastLiveStatus = stored
        DispatchQueue.main.async { self.plugin?.emitLiveStatus(stored) }

        guard (json["isLive"] as? Bool) == true, let event = json["event"] as? [String: Any],
              let eventId = event["id"] as? String,
              let start = RootEventDates.parseEventRealDate(event["date"]) else { return }
        let end = RootEventDates.parseEventRealDate(event["endDate"]).flatMap { $0 > start ? $0 : nil }
            ?? start.addingTimeInterval(7 * 3600) // Sin endDate: inicio + 7 h, igual que el backend.

        if let lat = event["latitude"] as? Double, let lng = event["longitude"] as? Double {
            let radius = (event["geofenceRadiusMeters"] as? Double) ?? 300
            RootNativeStore.armedEvent = RootArmedEvent(eventId: eventId, lat: lat, lng: lng, radiusMeters: radius,
                                                        startMs: start.timeIntervalSince1970 * 1000,
                                                        endMs: end.timeIntervalSince1970 * 1000)
        }

        let arrivedAt = RootEventDates.parseInstant(json["arrivedAt"])
        let isAtVenue = (json["isAtVenue"] as? Bool) == true
        if arrivedAt != nil {
            var hint = RootNativeStore.catchUpHint
            if hint?.eventId != eventId || hint?.userId != session.userId {
                hint = RootCatchUpHint(userId: session.userId, eventId: eventId,
                                       endMs: end.timeIntervalSince1970 * 1000, leftAtMs: nil, lastAttemptMs: nil, done: [])
            }
            // La primera vez que la app te ve afuera después de haber llegado: hasta ahí se cuentan los pasos.
            if !isAtVenue, hint?.leftAtMs == nil { hint?.leftAtMs = now.timeIntervalSince1970 * 1000 }
            if isAtVenue { hint?.leftAtMs = nil }
            RootNativeStore.catchUpHint = hint
        }

        if isAtVenue && now >= start && now <= end {
            let countFrom = RootEventDates.parseInstant(json["countFrom"]) ?? start
            let serverSteps = (json["userSteps"] as? Int) ?? 0
            startLiveActivity(event: event, eventId: eventId, start: start, end: end, countFrom: countFrom, serverSteps: serverSteps)
        }
    }

    // MARK: Live Activity

    private func startLiveActivity(event: [String: Any], eventId: String, start: Date, end: Date, countFrom: Date, serverSteps: Int) {
        // Igual que la página: sin permiso de Motion no se toca el podómetro (sacaría el diálogo del sistema antes de la
        // hoja de permisos). En ese caso la Live Activity la arranca la página cuando carga.
        guard CMPedometer.isStepCountingAvailable(), CMPedometer.authorizationStatus() == .authorized else { return }
        let title = (event["title"] as? String) ?? "Evento Root"
        let location = (event["location"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let banner = event["bannerUrl"] as? String
        let now = Date()
        pedometer.queryPedometerData(from: countFrom, to: max(countFrom, now)) { data, _ in
            // Si la página nunca cargó, el backend tiene menos pasos que el sensor: se muestra el mayor.
            let sensorSteps = data?.numberOfSteps.intValue ?? 0
            let options: [String: Any] = [
                "eventId": eventId,
                "eventTitle": title,
                "startHourLabel": RootEventDates.startHourLabel(start),
                "venueLabel": location.isEmpty ? title : location,
                "bannerUrl": banner ?? "",
                "mode": "dancing",
                "headerTitle": "EN VIVO",
                "stepsCount": max(serverSteps, sensorSteps),
                "subtitle": "",
                "footerLabel": "Ver estadísticas de baile",
                "eventStartEpochMs": countFrom.timeIntervalSince1970 * 1000,
            ]
            DispatchQueue.main.async {
                guard UIApplication.shared.applicationState != .background else { return }
                NativePedometerPlugin.shared?.applyLiveActivity(options: options, resolve: { _ in }, reject: { _, _ in })
            }
        }
    }

    // MARK: Llegada sin conexión

    private func recordOfflineArrival(session: RootNativeSessionData, fix: CLLocation?) {
        guard let fix = fix, fix.horizontalAccuracy >= 0, fix.horizontalAccuracy <= Self.maxAccuracyMeters,
              let armed = RootNativeStore.armedEvent else { return }
        let observedMs = fix.timestamp.timeIntervalSince1970 * 1000
        guard observedMs >= armed.startMs, observedMs <= armed.endMs else { return }
        let distance = fix.distance(from: CLLocation(latitude: armed.lat, longitude: armed.lng))
        guard distance <= armed.radiusMeters else { return }
        // Se guarda la primera lectura adentro: la más temprana es la que más pasos habilita.
        if let existing = RootNativeStore.pendingArrival, existing.eventId == armed.eventId, existing.userId == session.userId {
            return
        }
        RootNativeStore.pendingArrival = RootPendingArrival(
            userId: session.userId, eventId: armed.eventId,
            lat: fix.coordinate.latitude, lng: fix.coordinate.longitude,
            accuracy: fix.horizontalAccuracy, observedAt: fix.timestamp, queuedAt: nil)
        queuePendingArrivalIfNeeded(session: session)
    }

    /// Manda la lectura guardada con la sesión en segundo plano: iOS la reintenta sola cuando vuelve la red, aunque la
    /// app se cierre. Se vuelve a encolar como mucho cada 10 min (por si iOS descartó la tarea).
    private func queuePendingArrivalIfNeeded(session: RootNativeSessionData) {
        guard var pending = RootNativeStore.pendingArrival else { return }
        guard pending.userId == session.userId, -pending.observedAt.timeIntervalSinceNow < 7 * 24 * 3600 else {
            RootNativeStore.pendingArrival = nil
            return
        }
        if let queued = pending.queuedAt, -queued.timeIntervalSinceNow < 600 { return }
        guard let url = URL(string: session.apiBaseUrl + "/v1/dance/arrival") else { return }
        let body: [String: Any] = ["eventId": pending.eventId, "lat": pending.lat, "lng": pending.lng,
                                   "accuracy": pending.accuracy, "observedAt": RootEventDates.iso(pending.observedAt)]
        guard let data = try? JSONSerialization.data(withJSONObject: body) else { return }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("root-arrival-\(UUID().uuidString).json")
        do { try data.write(to: file) } catch { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let task = backgroundSession.uploadTask(with: request, fromFile: file)
        task.taskDescription = "arrival:\(pending.eventId)"
        task.resume()
        pending.queuedAt = Date()
        RootNativeStore.pendingArrival = pending
    }

    // URLSessionDataDelegate (sesión en segundo plano)

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        responseStatus[dataTask.taskIdentifier] = (response as? HTTPURLResponse)?.statusCode ?? 0
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        let status = responseStatus.removeValue(forKey: task.taskIdentifier)
            ?? (task.response as? HTTPURLResponse)?.statusCode ?? 0
        guard error == nil, let description = task.taskDescription, description.hasPrefix("arrival:") else { return }
        let eventId = String(description.dropFirst("arrival:".count))
        DispatchQueue.main.async {
            switch status {
            case 200, 400, 422:
                // Guardada, o el backend dice que esa lectura no sirve: no se reintenta.
                if RootNativeStore.pendingArrival?.eventId == eventId { RootNativeStore.pendingArrival = nil }
                if status == 200 {
                    self.lastRunAt = nil // el próximo live-status ya trae la llegada
                    // Hubo llegada: queda anotada para la puesta al día después de la fiesta.
                    if let armed = RootNativeStore.armedEvent, armed.eventId == eventId,
                       let session = RootSessionStore.shared.load(),
                       RootNativeStore.catchUpHint?.eventId != eventId {
                        RootNativeStore.catchUpHint = RootCatchUpHint(
                            userId: session.userId, eventId: eventId, endMs: armed.endMs,
                            leftAtMs: nil, lastAttemptMs: nil, done: [])
                    }
                }
            case 401:
                RootSessionStore.shared.clear()
                self.clearState()
            default:
                // 5xx o 404 transitorio: se vuelve a encolar en la próxima apertura.
                if var pending = RootNativeStore.pendingArrival, pending.eventId == eventId {
                    pending.queuedAt = nil
                    RootNativeStore.pendingArrival = pending
                }
            }
        }
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        DispatchQueue.main.async {
            self.backgroundCompletionHandler?()
            self.backgroundCompletionHandler = nil
        }
    }

    // MARK: Puesta al día después de la fiesta

    private func runCatchUpIfDue(session: RootNativeSessionData) {
        guard var hint = RootNativeStore.catchUpHint, hint.userId == session.userId else { return }
        let nowMs = Date().timeIntervalSince1970 * 1000
        if nowMs > hint.endMs + Self.catchUpMaxAgeSec * 1000 {
            RootNativeStore.catchUpHint = nil
            return
        }
        guard nowMs > hint.endMs + Self.catchUpDelaySec * 1000 else { return }
        if let last = hint.lastAttemptMs, nowMs - last < 10 * 60 * 1000 { return }
        guard CMPedometer.isStepCountingAvailable(), CMPedometer.authorizationStatus() == .authorized,
              let url = URL(string: session.apiBaseUrl + "/v1/dance/catch-up") else { return }
        hint.lastAttemptMs = nowMs
        RootNativeStore.catchUpHint = hint

        var request = URLRequest(url: url)
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        foregroundSession.dataTask(with: request) { data, response, error in
            guard error == nil, (response as? HTTPURLResponse)?.statusCode == 200, let data = data,
                  let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let items = json["data"] as? [[String: Any]] else { return }
            for item in items {
                guard let eventId = item["eventId"] as? String, !hint.done.contains(eventId),
                      let countFrom = RootEventDates.parseInstant(item["countFrom"]),
                      let endsAt = RootEventDates.parseInstant(item["endsAt"]) else { continue }
                let serverSteps = (item["steps"] as? Int) ?? 0
                var to = endsAt
                if eventId == hint.eventId, let left = hint.leftAtMs {
                    to = min(to, Date(timeIntervalSince1970: left / 1000))
                }
                // CMPedometer guarda 7 días.
                let from = max(countFrom, Date().addingTimeInterval(-7 * 24 * 3600 + 60))
                guard to > from else { self.markCatchUpDone(eventId); continue }
                self.pedometer.queryPedometerData(from: from, to: to) { data, error in
                    guard error == nil, let total = data?.numberOfSteps.intValue else { return }
                    guard total > serverSteps else { self.markCatchUpDone(eventId); return }
                    self.sendCatchUp(session: session, eventId: eventId, total: total, to: to)
                }
            }
        }.resume()
    }

    private func sendCatchUp(session: RootNativeSessionData, eventId: String, total: Int, to: Date) {
        guard let url = URL(string: session.apiBaseUrl + "/v1/dance/catch-up") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body: [String: Any] = ["eventId": eventId, "totalSteps": min(total, 60000), "to": RootEventDates.iso(to)]
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        foregroundSession.dataTask(with: request) { _, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            // 200 guardado; 409 ya no corresponde (vencida o sin asistencia): no se insiste.
            if error == nil && (status == 200 || status == 409) { self.markCatchUpDone(eventId) }
        }.resume()
    }

    private func markCatchUpDone(_ eventId: String) {
        DispatchQueue.main.async {
            guard var hint = RootNativeStore.catchUpHint else { return }
            if !hint.done.contains(eventId) { hint.done.append(eventId) }
            RootNativeStore.catchUpHint = hint
        }
    }
}

// MARK: - Plugin para la página

@objc(RootSessionPlugin)
public class RootSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RootSessionPlugin"
    public let jsName = "RootSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "armEvent", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getLastLiveStatus", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        RootNativeLiveStatus.shared.plugin = self
    }

    func emitLiveStatus(_ stored: [String: Any]) {
        notifyListeners("nativeLiveStatus", data: stored)
    }

    /// Solo HTTPS (HTTP solo hacia la red local, para desarrollo): el token nunca viaja en claro.
    private func allowedBaseUrl(_ raw: String) -> String? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard let url = URL(string: trimmed), let host = url.host, let scheme = url.scheme?.lowercased() else { return nil }
        if scheme == "https" { return trimmed }
        let local = host == "localhost" || host.hasPrefix("192.168.") || host.hasPrefix("10.") || host.hasPrefix("127.")
        return scheme == "http" && local ? trimmed : nil
    }

    @objc func setSession(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty,
              let userId = call.getString("userId"), !userId.isEmpty,
              let base = call.getString("apiBaseUrl").flatMap(allowedBaseUrl) else {
            call.reject("Sesión inválida")
            return
        }
        let previous = RootSessionStore.shared.load()
        if previous?.userId != userId { RootNativeLiveStatus.shared.clearState() }
        RootSessionStore.shared.save(RootNativeSessionData(
            token: token, userId: userId, email: call.getString("email"), username: call.getString("username"), apiBaseUrl: base))
        call.resolve(["saved": true])
        // Primera vez con sesión (recién se inició sesión): se corre ya.
        if previous == nil { RootNativeLiveStatus.shared.run(force: true) }
    }

    @objc func clearSession(_ call: CAPPluginCall) {
        RootSessionStore.shared.clear()
        RootNativeLiveStatus.shared.clearState()
        call.resolve(["cleared": true])
    }

    /// Lo que tiene guardado el nativo, sin el token.
    @objc func getSession(_ call: CAPPluginCall) {
        guard let session = RootSessionStore.shared.load() else {
            call.resolve(["hasSession": false])
            return
        }
        call.resolve(["hasSession": true, "userId": session.userId, "email": session.email.map { $0 as Any } ?? NSNull(),
                      "username": session.username.map { $0 as Any } ?? NSNull(), "apiBaseUrl": session.apiBaseUrl])
    }

    /// La fiesta de hoy con su geocerca, desde la página (por si el nativo todavía no la vio).
    @objc func armEvent(_ call: CAPPluginCall) {
        guard let eventId = call.getString("eventId"), let lat = call.getDouble("lat"), let lng = call.getDouble("lng"),
              let startMs = call.getDouble("startMs"), let endMs = call.getDouble("endMs"), endMs > startMs else {
            call.reject("Evento inválido")
            return
        }
        RootNativeStore.armedEvent = RootArmedEvent(eventId: eventId, lat: lat, lng: lng,
                                                    radiusMeters: call.getDouble("radiusMeters") ?? 300,
                                                    startMs: startMs, endMs: endMs)
        call.resolve(["armed": true])
    }

    @objc func getLastLiveStatus(_ call: CAPPluginCall) {
        var result = RootNativeStore.lastLiveStatus ?? [:]
        // La última fiesta con llegada registrada: la página la usa para la puesta al día después de la fiesta.
        if let hint = RootNativeStore.catchUpHint {
            result["arrival"] = ["userId": hint.userId, "eventId": hint.eventId, "endMs": hint.endMs] as [String: Any]
        }
        call.resolve(result)
    }
}
