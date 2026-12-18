import Foundation
import UIKit

/// "Buscar a la crew" con el teléfono bloqueado (dic 2026).
///
/// En iOS 18.4+ una sesión UWB (Nearby Interaction) sigue midiendo en segundo plano si la app tiene una Live Activity
/// (la de pasos de la fiesta) y declara el modo `nearby-interaction`. La página se congela al bloquear, así que esto
/// lo hace el nativo: durante una fiesta con "voy" (las de `RootNativeStore.armedEvents`, desde 2 h antes del inicio)
/// avisa al backend que sigue ahí (`POST /v1/finder/background`), le pasa el token UWB que generó para cada
/// integrante de la crew y, si alguien lo está buscando, corre la sesión con el token de esa persona. Así quien busca
/// lo encuentra con precisión aunque el otro tenga el teléfono en el bolsillo.
///
/// - Solo con "compartir en las fiestas" activado: si no, el backend responde `active: false` y no se vuelve a
///   preguntar hasta dentro de 10 min (o hasta volver a abrir la app).
/// - Nunca ubicación (el GPS en segundo plano es otra etapa) ni permisos nuevos.
/// - Mientras la pantalla de búsqueda está abierta, las sesiones las maneja la página (`RootFinderPlugin`): acá solo
///   se avisa y se pasan tokens.
/// - Con el teléfono bloqueado la sesión va sin cámara: bloqueado se mide la distancia, no la dirección.
/// - El aviso "X te está buscando" (`crew.finder_ping`, con `content-available`) despierta la app unos segundos para
///   que reciba el token de quien busca (`wake`). Si iOS cerró la app del todo, nada de esto corre hasta abrirla.
///
/// Diagnóstico para la prueba de TestFlight: `snapshot()` (lo muestra el panel de diagnóstico UWB de la página).
final class RootFinderBackground {
    static let shared = RootFinderBackground()

    weak var plugin: RootFinderPlugin?

    /// Desde cuánto antes del inicio de la fiesta (igual que `CrewFinderPartyLead` del backend).
    private static let partyLead: TimeInterval = 2 * 3600
    private static let defaultPoll: TimeInterval = 30
    private static let idlePoll: TimeInterval = 10 * 60
    private static let minPoll: TimeInterval = 3
    /// Una lectura UWB más vieja que esto no va en la Live Activity.
    private static let readingFresh: TimeInterval = 10
    /// Una sesión que este código arrancó y ya nadie la busca se corta después de esto.
    private static let releaseAfter: TimeInterval = 60
    /// La página llamó a prepare/start hace menos que esto: la pantalla de búsqueda está abierta y manda ella.
    private static let pageOwnsFor: TimeInterval = 10

    private struct Peer {
        var name: String
        var crewId: String
        var token: String?
        var live: Bool
        var searchingYou: Bool
        var seenAt: TimeInterval
    }

    private var peers: [String: Peer] = [:]
    /// Sesiones que arrancó este código (no la página), con la última vez que alguien las necesitaba.
    private var owned: [String: TimeInterval] = [:]
    private var lastDistance: [String: (meters: Double, at: TimeInterval)] = [:]
    private var timer: DispatchWorkItem?
    private var inFlight = false
    private var again = false
    private var unsupported = false
    private var nextPoll: TimeInterval = defaultPoll
    private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
    private var wakeCompletions: [() -> Void] = []
    var pageActiveAt: TimeInterval = 0

    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 15
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    // MARK: - Diagnóstico (persistido: la prueba se mira al volver a abrir la app)

    private struct Stats: Codable {
        var enteredBackgroundAt: Double?
        var liveActivityAtBackground: Bool?
        var backgroundPolls = 0
        var lastBackgroundPollAt: Double?
        var backgroundReadings = 0
        var lastBackgroundReadingAt: Double?
        var lastBackgroundDistance: Double?
        var backgroundStarts = 0
        var lastBackgroundStartAt: Double?
        var wakes = 0
        var lastWakeAt: Double?
        var lastError: String?
        var active: Bool?
    }

    private static let statsKey = "root.finder.background.stats"
    private var stats: Stats = RootNativeStore.get(statsKey) ?? Stats()

    private func saveStats() { RootNativeStore.set(Self.statsKey, stats) }

    func snapshot() -> [String: Any] {
        var out: [String: Any] = [
            "backgroundPolls": stats.backgroundPolls,
            "backgroundReadings": stats.backgroundReadings,
            "backgroundStarts": stats.backgroundStarts,
            "wakes": stats.wakes,
            "peers": peers.count,
            "searching": peers.values.filter { $0.searchingYou }.map { $0.name },
            "owned": owned.count,
            "liveActivityNow": liveActivityPresent(),
        ]
        func put(_ key: String, _ value: Any?) { if let value { out[key] = value } }
        put("enteredBackgroundAt", stats.enteredBackgroundAt)
        put("liveActivityAtBackground", stats.liveActivityAtBackground)
        put("lastBackgroundPollAt", stats.lastBackgroundPollAt)
        put("lastBackgroundReadingAt", stats.lastBackgroundReadingAt)
        put("lastBackgroundDistance", stats.lastBackgroundDistance)
        put("lastBackgroundStartAt", stats.lastBackgroundStartAt)
        put("lastWakeAt", stats.lastWakeAt)
        put("lastError", stats.lastError)
        put("active", stats.active)
        return out
    }

    func resetStats() {
        stats = Stats()
        saveStats()
    }

    // MARK: - Ciclo de vida

    private init() {
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.didEnterBackground()
        }
        center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.schedule(after: 0.5)
        }
    }

    /// Lo llama el plugin al cargar: arranca el ciclo si hay una fiesta.
    func start() {
        DispatchQueue.main.async { self.schedule(after: 2) }
    }

    private static func nowSec() -> TimeInterval { Date().timeIntervalSince1970 }

    private var isBackground: Bool { UIApplication.shared.applicationState != .active }

    private var pageOwnsSessions: Bool {
        !isBackground && Self.nowSec() - pageActiveAt < Self.pageOwnsFor
    }

    /// Una fiesta con "voy" desde 2 h antes del inicio hasta el fin (las que guardó el bootstrap nativo o la página).
    private func inPartyWindow() -> Bool {
        let nowMs = Self.nowSec() * 1000
        return RootNativeStore.armedEvents.contains { nowMs >= $0.startMs - Self.partyLead * 1000 && nowMs <= $0.endMs }
    }

    private func liveActivityPresent() -> Bool {
        if #available(iOS 16.2, *) { return RootLiveActivityStore.hasLiveActivity() }
        return false
    }

    private func didEnterBackground() {
        stats.enteredBackgroundAt = Self.nowSec() * 1000
        stats.liveActivityAtBackground = liveActivityPresent()
        saveStats()
        guard inPartyWindow(), !unsupported else { return }
        // Unos segundos para avisar una vez más antes de que iOS suspenda la app (con una sesión UWB corriendo y la
        // Live Activity, iOS la deja seguir).
        beginBackgroundTask()
        schedule(after: 0)
    }

    private func beginBackgroundTask() {
        guard backgroundTask == .invalid else { return }
        backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "root.finder.background") { [weak self] in
            self?.endBackgroundTask()
        }
    }

    private func endBackgroundTask() {
        guard backgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(backgroundTask)
        backgroundTask = .invalid
    }

    /// El push "te está buscando" despertó la app: un aviso ya, para recibir el token de quien busca.
    func wake(_ completion: @escaping () -> Void) {
        DispatchQueue.main.async {
            self.stats.wakes += 1
            self.stats.lastWakeAt = Self.nowSec() * 1000
            self.saveStats()
            guard !self.unsupported, self.inPartyWindow() else {
                completion()
                return
            }
            self.wakeCompletions.append(completion)
            self.schedule(after: 0)
        }
    }

    private func finishWakes() {
        let completions = wakeCompletions
        wakeCompletions.removeAll()
        completions.forEach { $0() }
    }

    private func schedule(after delay: TimeInterval) {
        timer?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.poll() }
        timer = item
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, delay), execute: item)
    }

    // MARK: - Aviso al backend

    private func poll() {
        guard !unsupported, plugin != nil, inPartyWindow(), let auth = RootSessionStore.shared.load() else {
            clearCrewLine()
            finishWakes()
            endBackgroundTask()
            return
        }
        if inFlight {
            again = true
            return
        }
        guard let url = URL(string: auth.apiBaseUrl + "/v1/finder/background") else { return }
        inFlight = true
        let offers: [[String: String]] = peers.keys.compactMap { peerId in
            plugin?.backgroundToken(peerId).map { ["userId": peerId, "token": $0] }
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(auth.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["uwb": offers])
        let wasBackground = isBackground
        session.dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                self.inFlight = false
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                if wasBackground {
                    self.stats.backgroundPolls += 1
                    self.stats.lastBackgroundPollAt = Self.nowSec() * 1000
                }
                var delay = self.nextPoll
                if status == 404 {
                    // Backend sin el endpoint: no se insiste en esta apertura de la app.
                    self.unsupported = true
                    self.stats.lastError = "backend sin /v1/finder/background"
                } else if status == 401 {
                    self.stats.lastError = "sesión vencida"
                    delay = Self.idlePoll
                } else if status == 200, let data,
                          let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                    self.stats.lastError = nil
                    delay = self.apply(json)
                } else {
                    self.stats.lastError = error.map { $0.localizedDescription } ?? "HTTP \(status)"
                    delay = Self.defaultPoll
                }
                self.saveStats()
                self.finishWakes()
                if self.again {
                    self.again = false
                    delay = min(delay, 0.5)
                }
                if self.unsupported {
                    self.endBackgroundTask()
                    return
                }
                // Con jitter, para que no avisen todos los teléfonos de la fiesta en el mismo segundo.
                self.schedule(after: delay * Double.random(in: 1.0...1.2))
                // Ya avisó una vez: si iOS deja la app viva es por la sesión UWB y la Live Activity, no por esta tarea.
                self.endBackgroundTask()
            }
        }.resume()
    }

    /// Aplica la respuesta y devuelve cuándo volver a avisar.
    private func apply(_ json: [String: Any]) -> TimeInterval {
        let active = json["active"] as? Bool ?? false
        stats.active = active
        let pollMs = (json["nextPollMs"] as? NSNumber)?.doubleValue ?? Self.defaultPoll * 1000
        nextPoll = max(Self.minPoll, pollMs / 1000)
        guard active else {
            peers.removeAll()
            releaseOwned(all: true)
            clearCrewLine()
            return nextPoll
        }
        let now = Self.nowSec()
        var next: [String: Peer] = [:]
        for item in (json["peers"] as? [[String: Any]]) ?? [] {
            guard let userId = item["userId"] as? String, !userId.isEmpty else { continue }
            next[userId] = Peer(
                name: (item["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Alguien de tu crew",
                crewId: item["crewId"] as? String ?? "",
                token: item["uwbToken"] as? String,
                live: item["live"] as? Bool ?? false,
                searchingYou: item["searchingYou"] as? Bool ?? false,
                seenAt: now
            )
        }
        peers = next
        var prepared = false
        if !pageOwnsSessions, let plugin {
            for (peerId, peer) in peers where peer.searchingYou || peer.live {
                // El token tuyo para esa persona: si recién se crea, hay que mandarlo ya.
                if plugin.backgroundToken(peerId) == nil {
                    prepared = plugin.backgroundPrepare(peerId) != nil || prepared
                }
                guard let token = peer.token else { continue }
                if !plugin.backgroundRunning(peerId, token: token) {
                    if plugin.backgroundStart(peerId, token: token) {
                        owned[peerId] = now
                        if isBackground {
                            stats.backgroundStarts += 1
                            stats.lastBackgroundStartAt = now * 1000
                        }
                    }
                } else if owned[peerId] != nil {
                    owned[peerId] = now
                }
            }
            releaseOwned(all: false)
        }
        updateCrewLine()
        // Un token nuevo tuyo: el otro lo necesita cuanto antes.
        return prepared ? 1 : nextPoll
    }

    /// Corta las sesiones que arrancó este código y que ya nadie necesita (nunca las de la página).
    private func releaseOwned(all: Bool) {
        guard let plugin else { return }
        let now = Self.nowSec()
        for (peerId, since) in owned {
            let needed = peers[peerId].map { $0.searchingYou || $0.live } ?? false
            if all || pageOwnsSessions || (!needed && now - since > Self.releaseAfter) {
                owned.removeValue(forKey: peerId)
                if !pageOwnsSessions { plugin.backgroundStop(peerId) }
            } else if needed {
                owned[peerId] = now
            }
        }
    }

    // MARK: - Lecturas y Live Activity

    /// Lo llama el plugin con cada lectura UWB.
    func noteReading(peerId: String, distance: Double?) {
        let now = Self.nowSec()
        if let distance { lastDistance[peerId] = (distance, now) }
        guard isBackground else { return }
        stats.backgroundReadings += 1
        stats.lastBackgroundReadingAt = now * 1000
        if let distance { stats.lastBackgroundDistance = distance }
        // No se guarda en cada lectura (llegan varias por segundo): cada 20.
        if stats.backgroundReadings % 20 == 1 { saveStats() }
        if peers[peerId]?.searchingYou == true { updateCrewLine() }
    }

    private var shownLine: String?

    private func updateCrewLine() {
        guard let (peerId, peer) = peers.first(where: { $0.value.searchingYou }) else {
            clearCrewLine()
            return
        }
        var line = "\(peer.name) te está buscando"
        if let reading = lastDistance[peerId], Self.nowSec() - reading.at <= Self.readingFresh {
            line += " · " + Self.formatDistance(reading.meters)
        }
        guard line != shownLine else { return }
        shownLine = line
        var link: String?
        if !peer.crewId.isEmpty { link = "root://crews/\(peer.crewId)/find?u=\(peerId)" }
        if #available(iOS 16.2, *) {
            Task { await RootLiveActivityStore.shared.setCrewLine(line, link: link) }
        }
    }

    private func clearCrewLine() {
        guard shownLine != nil else { return }
        shownLine = nil
        if #available(iOS 16.2, *) {
            Task { await RootLiveActivityStore.shared.setCrewLine(nil, link: nil) }
        }
    }

    static func formatDistance(_ meters: Double) -> String {
        if meters < 1 { return "menos de 1 m" }
        if meters < 10 { return String(format: "%.0f m", meters.rounded()) }
        return "\(Int((meters / 5).rounded() * 5)) m"
    }
}
