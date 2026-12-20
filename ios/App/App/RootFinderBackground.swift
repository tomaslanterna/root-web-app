import CoreLocation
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
/// - GPS con el teléfono bloqueado (segunda etapa, Mathi 18/12): en esa misma ventana, si el permiso de ubicación
///   "Cuando se usa la app" ya está dado (nunca se pide acá ni se pide "Siempre"), `RootFinderLocation` sigue leyendo el
///   GPS en segundo plano (modo `location`, iOS muestra el indicador azul) y cada aviso manda la última lectura, así la
///   crew te ve moverte en el radar. Arranca solo con la app abierta (iOS no deja empezarlo bloqueado con ese permiso)
///   y se corta al terminar la ventana, al apagar el interruptor o al cerrar sesión. La Live Activity dice
///   "Compartiendo con tu crew" mientras tanto.
/// - Bluetooth directo con el teléfono bloqueado (Fase 3, Mathi 20/12): en esa misma ventana el aviso trae las claves
///   del Bluetooth directo (`nearby`), que se guardan en el teléfono, y `RootNearbyLink` sigue anunciando y buscando
///   con el teléfono bloqueado (modos `bluetooth-central` y `bluetooth-peripheral`). Quien te busca con la pantalla
///   abierta se conecta, te escribe su token y le respondés el tuyo en la misma conexión: la sesión UWB arranca sin
///   esperar a este aviso ni al push, y también sin datos en la fiesta (con las claves guardadas). Solo con el permiso
///   de Bluetooth ya dado (lo pide la hoja de permisos de la página; acá nunca).
/// - Ningún permiso nuevo.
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

    /// Desde cuánto antes del inicio y hasta cuánto después del fin de la fiesta (igual que `CrewFinderPartyLead` y
    /// `CrewFinderPartyTail` del backend).
    private static let partyLead: TimeInterval = 2 * 3600
    private static let partyTail: TimeInterval = 3600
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
    /// El backend dijo `active: true` en el último aviso (fiesta en la ventana y el interruptor prendido).
    private var sharingActive = false
    private let location = RootFinderLocation()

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
        // GPS con el teléfono bloqueado.
        var locationStartedAt: Double?
        var locationStopReason: String?
        var backgroundFixesSent = 0
        var backgroundFixesSaved = 0
        var lastBackgroundFixAt: Double?
        var lastBackgroundFixAccuracy: Double?
        var lastBackgroundFixStill: Bool?
        // Bluetooth directo con el teléfono bloqueado.
        var bluetoothTokens = 0
        var lastBluetoothTokenAt: Double?
        var bluetoothStarts = 0
        var lastBluetoothStartAt: Double?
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
            "backgroundFixesSent": stats.backgroundFixesSent,
            "backgroundFixesSaved": stats.backgroundFixesSaved,
            "locationRunning": location.running,
            "locationPermission": location.permission,
            "locationBackgroundMode": RootFinderLocation.backgroundModeDeclared,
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
        put("locationStartedAt", stats.locationStartedAt)
        put("locationStopReason", stats.locationStopReason)
        put("lastBackgroundFixAt", stats.lastBackgroundFixAt)
        put("lastBackgroundFixAccuracy", stats.lastBackgroundFixAccuracy)
        put("lastBackgroundFixStill", stats.lastBackgroundFixStill)
        put("locationError", location.lastError)
        // Bluetooth directo (Fase 3).
        out["bluetoothBackgroundModes"] = Self.bluetoothModesDeclared
        out["bluetoothTokens"] = stats.bluetoothTokens
        out["bluetoothStarts"] = stats.bluetoothStarts
        put("lastBluetoothTokenAt", stats.lastBluetoothTokenAt)
        put("lastBluetoothStartAt", stats.lastBluetoothStartAt)
        if let store = validNearbyStore() {
            out["bluetoothKeysFriends"] = store.friends.count
            out["bluetoothKeysAt"] = store.savedAt * 1000
        }
        if let nearby = plugin?.nearbySnapshot() { out["bluetooth"] = nearby }
        out["bluetoothPermission"] = plugin?.canUseNearby ?? false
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
            // La pantalla de búsqueda vuelve a contar para el Bluetooth directo.
            self?.plugin?.applyNearby()
            self?.schedule(after: 0.5)
        }
    }

    /// Lo llama el plugin al cargar: arranca el ciclo si hay una fiesta. Con las claves guardadas, el Bluetooth directo
    /// arranca ya, sin esperar al aviso (puede no haber datos).
    func start() {
        DispatchQueue.main.async {
            self.applyStoredNearby()
            self.schedule(after: 2)
        }
    }

    private static func nowSec() -> TimeInterval { Date().timeIntervalSince1970 }

    private var isBackground: Bool { UIApplication.shared.applicationState != .active }

    /// La pantalla de búsqueda está abierta: arma ella las sesiones (también si hace rato que no llama a prepare/start,
    /// mientras tenga prendido el Bluetooth directo). Así un token que llega por Bluetooth no arranca acá una sesión
    /// sin cámara que la página después tendría que reiniciar con cámara.
    private var pageOwnsSessions: Bool {
        !isBackground && (Self.nowSec() - pageActiveAt < Self.pageOwnsFor || plugin?.pageHandlesNearby == true)
    }

    /// Una fiesta con "voy" desde 2 h antes del inicio hasta 1 h después del fin (las que guardó el bootstrap nativo o
    /// la página), la misma ventana que usa el backend.
    private func inPartyWindow() -> Bool {
        let nowMs = Self.nowSec() * 1000
        return RootNativeStore.armedEvents.contains {
            nowMs >= $0.startMs - Self.partyLead * 1000 && nowMs <= $0.endMs + Self.partyTail * 1000
        }
    }

    private func liveActivityPresent() -> Bool {
        if #available(iOS 16.2, *) { return RootLiveActivityStore.hasLiveActivity() }
        return false
    }

    private func didEnterBackground() {
        stats.enteredBackgroundAt = Self.nowSec() * 1000
        stats.liveActivityAtBackground = liveActivityPresent()
        saveStats()
        // Sin fiesta, el Bluetooth directo de la pantalla de búsqueda se apaga al bloquear.
        plugin?.applyNearby()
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
            sharingActive = false
            stopLocation(unsupported ? "backend sin el endpoint" : (inPartyWindow() ? "sin sesión" : "terminó la ventana"))
            clearNearby()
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
        var body: [String: Any] = ["uwb": offers]
        // Las claves del Bluetooth directo, solo si este iPhone lo puede usar y no las tiene (o son de hace 10 min).
        if wantsNearbyKeys(userId: auth.userId) { body["nearby"] = true }
        // La ubicación va solo con el teléfono bloqueado o en otra app: con root abierta la manda la página.
        let sentFix = isBackground && sharingActive ? location.currentFix() : nil
        if let fix = sentFix {
            body["lat"] = fix.latitude
            body["lng"] = fix.longitude
            body["accuracy"] = fix.accuracy
            body["observedAt"] = ISO8601DateFormatter().string(from: fix.observedAt)
        }
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let wasBackground = isBackground
        session.dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                self.inFlight = false
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                if wasBackground {
                    self.stats.backgroundPolls += 1
                    self.stats.lastBackgroundPollAt = Self.nowSec() * 1000
                }
                if let sentFix {
                    self.stats.backgroundFixesSent += 1
                    self.stats.lastBackgroundFixAt = Self.nowSec() * 1000
                    self.stats.lastBackgroundFixAccuracy = sentFix.accuracy
                    self.stats.lastBackgroundFixStill = sentFix.still
                }
                var delay = self.nextPoll
                if status == 404 {
                    // Backend sin el endpoint: no se insiste en esta apertura de la app.
                    self.unsupported = true
                    self.stats.lastError = "backend sin /v1/finder/background"
                } else if status == 401 {
                    self.stats.lastError = "sesión vencida"
                    self.sharingActive = false
                    self.stopLocation("sesión vencida")
                    self.clearNearby()
                    self.clearCrewLine()
                    delay = Self.idlePoll
                } else if status == 200, let data,
                          let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                    self.stats.lastError = nil
                    self.lastPollOkAt = Self.nowSec()
                    delay = self.apply(json, userId: auth.userId)
                } else {
                    self.stats.lastError = error.map { $0.localizedDescription } ?? "HTTP \(status)"
                    delay = Self.defaultPoll
                    // Sin datos en la fiesta: el Bluetooth directo sigue con las claves guardadas, y lo que dijo el
                    // backend hace rato (quién te busca) deja de valer para no mantener sesiones de más.
                    if Self.nowSec() - self.lastPollOkAt > Self.peersStaleAfter, !self.peers.isEmpty {
                        self.peers.removeAll()
                        self.updateCrewLine()
                    }
                    if !self.pageOwnsSessions { self.releaseOwned(all: false) }
                    self.applyStoredNearby()
                }
                self.saveStats()
                self.finishWakes()
                if self.again {
                    self.again = false
                    delay = min(delay, 0.5)
                }
                if self.unsupported {
                    self.sharingActive = false
                    self.stopLocation("backend sin el endpoint")
                    self.clearNearby()
                    self.clearCrewLine()
                    self.endBackgroundTask()
                    return
                }
                // Con jitter, para que no avisen todos los teléfonos de la fiesta en el mismo segundo.
                self.schedule(after: delay * Double.random(in: 1.0...1.2))
                // Ya avisó una vez: si iOS deja la app viva es por el GPS de la fiesta o por la sesión UWB con la Live
                // Activity, no por esta tarea.
                self.endBackgroundTask()
            }
        }.resume()
    }

    /// Aplica la respuesta y devuelve cuándo volver a avisar.
    private func apply(_ json: [String: Any], userId: String) -> TimeInterval {
        let active = json["active"] as? Bool ?? false
        stats.active = active
        sharingActive = active
        if json["locationSaved"] as? Bool == true { stats.backgroundFixesSaved += 1 }
        let pollMs = (json["nextPollMs"] as? NSNumber)?.doubleValue ?? Self.defaultPoll * 1000
        nextPoll = max(Self.minPoll, pollMs / 1000)
        guard active else {
            peers.removeAll()
            releaseOwned(all: true)
            stopLocation("el backend dice que no comparte (sin fiesta o sin el interruptor)")
            clearNearby()
            clearCrewLine()
            return nextPoll
        }
        if let nearby = json["nearby"] as? [String: Any] {
            saveNearby(nearby, userId: userId, until: (json["until"] as? String).flatMap(Self.parseDate))
        } else {
            applyStoredNearby()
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
                // Un token por Bluetooth reciente es más nuevo que el del backend.
                guard let token = freshDirectToken(peerId) ?? peer.token else { continue }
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
        updateLocation()
        updateCrewLine()
        // Un token nuevo tuyo: el otro lo necesita cuanto antes.
        return prepared ? 1 : nextPoll
    }

    /// Corta las sesiones que arrancó este código y que ya nadie necesita (nunca las de la página).
    private func releaseOwned(all: Bool) {
        guard let plugin else { return }
        let now = Self.nowSec()
        for (peerId, since) in owned {
            // También quien te sigue mandando su token por Bluetooth (sin datos el backend no lo dice).
            let needed = (peers[peerId].map { $0.searchingYou || $0.live } ?? false) || freshDirectToken(peerId) != nil
            if all || pageOwnsSessions || (!needed && now - since > Self.releaseAfter) {
                owned.removeValue(forKey: peerId)
                if !pageOwnsSessions { plugin.backgroundStop(peerId) }
            } else if needed {
                owned[peerId] = now
            }
        }
    }

    // MARK: - Bluetooth directo con el teléfono bloqueado (Fase 3)

    /// Las claves del Bluetooth directo que dio el backend en el aviso (`nearby`), guardadas para que anden aunque en la
    /// fiesta no haya datos. Solo de esta cuenta y hasta el fin de la ventana que dijo el backend (`until`).
    private struct NearbyStore: Codable {
        struct Key: Codable {
            let day: String
            let key: String
        }

        var userId: String
        var mine: [Key]
        var friends: [String: [Key]]
        var savedAt: Double
        var until: Double
    }

    private static let nearbyStoreKey = "root.finder.nearby"
    /// Cada cuánto se vuelven a pedir las claves (alguien prende el interruptor, entra a la crew, cambia el día).
    private static let nearbyRefresh: TimeInterval = 10 * 60
    /// Sin `until` del backend, las claves guardadas valen esto.
    private static let nearbyDefaultLife: TimeInterval = 8 * 3600
    /// Un token por Bluetooth manda sobre el del backend mientras es de hace menos que esto (el otro lo reenvía cada
    /// 15 s mientras está conectado), igual que `freshestToken` de la página.
    private static let directTokenFresh: TimeInterval = 45
    /// Sin respuesta del backend por más que esto, lo que dijo la última vez (quién te busca) ya no vale.
    private static let peersStaleAfter: TimeInterval = 120

    private var nearbyStore: NearbyStore? = RootNativeStore.get(RootFinderBackground.nearbyStoreKey)
    private var directTokens: [String: (token: String, at: TimeInterval)] = [:]
    private var lastPollOkAt: TimeInterval = 0

    /// El build declara los dos modos de Bluetooth en segundo plano (sin ellos, bloqueado iOS deja de anunciar).
    static let bluetoothModesDeclared: Bool = {
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        return modes.contains("bluetooth-central") && modes.contains("bluetooth-peripheral")
    }()

    private static func parseDate(_ value: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: value) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: value)
    }

    private func wantsNearbyKeys(userId: String) -> Bool {
        guard plugin?.canUseNearby == true else { return false }
        guard let store = validNearbyStore(), store.userId == userId else { return true }
        return Self.nowSec() - store.savedAt > Self.nearbyRefresh
    }

    /// Las claves guardadas si siguen sirviendo: misma cuenta, ventana sin terminar y una fiesta armada.
    private func validNearbyStore() -> NearbyStore? {
        guard let store = nearbyStore else { return nil }
        guard let auth = RootSessionStore.shared.load(), auth.userId == store.userId, store.until > Self.nowSec() else {
            nearbyStore = nil
            RootNativeStore.set(Self.nearbyStoreKey, nil as NearbyStore?)
            return nil
        }
        return store
    }

    private func saveNearby(_ json: [String: Any], userId: String, until: Date?) {
        func keys(_ items: Any?) -> [NearbyStore.Key] {
            ((items as? [[String: Any]]) ?? []).compactMap { item in
                guard let day = item["day"] as? String, let key = item["key"] as? String,
                      RootNearbyLink.DayKey(day: day, base64Key: key) != nil else { return nil }
                return NearbyStore.Key(day: day, key: key)
            }
        }
        let mine = keys(json["keys"])
        guard !mine.isEmpty else {
            // El backend no tiene el secreto de las claves: no hay Bluetooth directo.
            clearNearby()
            return
        }
        var friends: [String: [NearbyStore.Key]] = [:]
        for item in (json["peers"] as? [[String: Any]]) ?? [] {
            guard let peerId = item["userId"] as? String, !peerId.isEmpty else { continue }
            let list = keys(item["keys"])
            if !list.isEmpty { friends[peerId] = list }
        }
        let now = Self.nowSec()
        nearbyStore = NearbyStore(
            userId: userId,
            mine: mine,
            friends: friends,
            savedAt: now,
            until: until?.timeIntervalSince1970 ?? now + Self.nearbyDefaultLife
        )
        RootNativeStore.set(Self.nearbyStoreKey, nearbyStore)
        applyStoredNearby()
    }

    /// Prende (o apaga) el Bluetooth directo del teléfono bloqueado con las claves guardadas: solo en la ventana de una
    /// fiesta, con la sesión de la misma cuenta y si el backend no dijo que se dejó de compartir.
    private func applyStoredNearby() {
        guard let plugin else { return }
        guard !unsupported, inPartyWindow(), let store = validNearbyStore() else {
            plugin.setBackgroundNearby(nil)
            return
        }
        func dayKeys(_ list: [NearbyStore.Key]) -> [RootNearbyLink.DayKey] {
            list.compactMap { RootNearbyLink.DayKey(day: $0.day, base64Key: $0.key) }
        }
        var friends: [String: [RootNearbyLink.DayKey]] = [:]
        for (peerId, list) in store.friends {
            let keys = dayKeys(list)
            if !keys.isEmpty { friends[peerId] = keys }
        }
        plugin.setBackgroundNearby(RootNearbyLink.Keys(mine: dayKeys(store.mine), friends: friends))
    }

    private func clearNearby() {
        nearbyStore = nil
        RootNativeStore.set(Self.nearbyStoreKey, nil as NearbyStore?)
        directTokens.removeAll()
        plugin?.setBackgroundNearby(nil)
    }

    private func freshDirectToken(_ peerId: String) -> String? {
        guard let direct = directTokens[peerId], Self.nowSec() - direct.at < Self.directTokenFresh else { return nil }
        return direct.token
    }

    /// Llegó por Bluetooth el token que generó para vos alguien de la crew (lo llama el plugin, en el hilo principal).
    /// Si la pantalla de búsqueda no está manejando las sesiones (teléfono bloqueado, otra pantalla), se arma acá: tu
    /// sesión para esa persona (su token le vuelve en la misma conexión) y se corre con el suyo, sin cámara.
    func directToken(peerId: String, token: String) {
        let now = Self.nowSec()
        directTokens = directTokens.filter { now - $0.value.at < 10 * 60 }
        directTokens[peerId] = (token, now)
        if isBackground {
            stats.bluetoothTokens += 1
            stats.lastBluetoothTokenAt = now * 1000
            saveStats()
        }
        guard !pageOwnsSessions, !unsupported, inPartyWindow(), validNearbyStore() != nil, let plugin else { return }
        if plugin.backgroundToken(peerId) == nil { _ = plugin.backgroundPrepare(peerId) }
        if plugin.backgroundRunning(peerId, token: token) {
            if owned[peerId] != nil { owned[peerId] = now }
            return
        }
        guard plugin.backgroundStart(peerId, token: token) else { return }
        owned[peerId] = now
        if isBackground {
            stats.backgroundStarts += 1
            stats.lastBackgroundStartAt = now * 1000
            stats.bluetoothStarts += 1
            stats.lastBluetoothStartAt = now * 1000
            saveStats()
        }
    }

    // MARK: - GPS con el teléfono bloqueado

    /// Con la fiesta y el interruptor activos: arranca el GPS si se puede (solo con la app abierta) y lo pone preciso
    /// mientras alguien te busca.
    private func updateLocation() {
        guard sharingActive, inPartyWindow() else {
            stopLocation("terminó la ventana")
            return
        }
        location.precise = peers.values.contains { $0.searchingYou }
        if !location.running, location.start() {
            stats.locationStartedAt = Self.nowSec() * 1000
            stats.locationStopReason = nil
            saveStats()
        }
    }

    private func stopLocation(_ reason: String) {
        guard location.running else { return }
        location.stop()
        stats.locationStopReason = reason
        saveStats()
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

    /// Con la fiesta y el interruptor activos, la Live Activity dice "Compartiendo con tu crew" (la crew te puede
    /// encontrar aunque tengas el teléfono bloqueado). Si alguien te busca, "X te está buscando · N m" con el link a
    /// Localizar hacia esa persona.
    private static let sharingLine = "Compartiendo con tu crew"

    private func updateCrewLine() {
        guard let (peerId, peer) = peers.first(where: { $0.value.searchingYou }) else {
            if sharingActive, inPartyWindow() {
                showCrewLine(Self.sharingLine, link: nil)
            } else {
                clearCrewLine()
            }
            return
        }
        var line = "\(peer.name) te está buscando"
        if let reading = lastDistance[peerId], Self.nowSec() - reading.at <= Self.readingFresh {
            line += " · " + Self.formatDistance(reading.meters)
        }
        var link: String?
        if !peer.crewId.isEmpty { link = "root://crews/\(peer.crewId)/find?u=\(peerId)" }
        showCrewLine(line, link: link)
    }

    private func showCrewLine(_ line: String, link: String?) {
        guard line != shownLine else { return }
        shownLine = line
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

/// GPS con el teléfono bloqueado para "Buscar a la crew" (segunda etapa, dic 2026). Lo maneja `RootFinderBackground`:
/// solo durante la ventana de una fiesta con "voy" y con "compartir en las fiestas" activado.
///
/// - Permiso "Cuando se usa la app" ya dado (lo pide la página al compartir). Nunca pide permisos ni "Siempre".
/// - Arranca solo con la app abierta: con ese permiso iOS deja seguir en segundo plano lo que empezó adelante (modo
///   `location` en `UIBackgroundModes`, `allowsBackgroundLocationUpdates`) y muestra el indicador azul
///   (`showsBackgroundLocationIndicator`). En iOS 17+ además abre una `CLBackgroundActivitySession`, la forma que
///   recomienda Apple para eso.
/// - Sin la ubicación precisa (el usuario eligió "aproximada") no arranca: no serviría para encontrar a nadie.
/// - Normalmente a ~10 m (`kCLLocationAccuracyNearestTenMeters`, menos batería); mientras alguien te busca, la mejor.
/// - Con el teléfono quieto iOS casi no manda lecturas nuevas (avisa cuando te movés más que `distanceFilter`): si la
///   última tiene más de `stillAfter`, se manda como actual con `stillMargin` más de error (`Fix.still`).
final class RootFinderLocation: NSObject, CLLocationManagerDelegate {
    struct Fix {
        let latitude: Double
        let longitude: Double
        let accuracy: Double
        let observedAt: Date
        /// La lectura es vieja y se manda como actual (teléfono quieto).
        let still: Bool
    }

    private static let distanceFilter: CLLocationDistance = 5
    private static let stillAfter: TimeInterval = 30
    private static let stillMargin: Double = 10
    /// Igual que `CrewFinderMaxAccuracyMeters` del backend: peor que esto no se manda.
    private static let maxAccuracy: Double = 250

    private let manager = CLLocationManager()
    private var activitySession: AnyObject?
    private var last: CLLocation?
    private(set) var running = false
    private(set) var lastError: String?

    var precise = false {
        didSet { if precise != oldValue { applyAccuracy() } }
    }

    /// El build declara el modo `location` (sin él, `allowsBackgroundLocationUpdates = true` cierra la app).
    static let backgroundModeDeclared: Bool = {
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        return modes.contains("location")
    }()

    override init() {
        super.init()
        manager.delegate = self
        manager.activityType = .other
        manager.pausesLocationUpdatesAutomatically = false
        manager.distanceFilter = Self.distanceFilter
        applyAccuracy()
    }

    /// Para el diagnóstico: "granted", "reduced" (aproximada), "prompt" o "denied".
    var permission: String {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            return manager.accuracyAuthorization == .fullAccuracy ? "granted" : "reduced"
        case .notDetermined:
            return "prompt"
        default:
            return "denied"
        }
    }

    private var canRun: Bool {
        permission == "granted" && Self.backgroundModeDeclared && CLLocationManager.locationServicesEnabled()
    }

    private func applyAccuracy() {
        manager.desiredAccuracy = precise ? kCLLocationAccuracyBest : kCLLocationAccuracyNearestTenMeters
    }

    /// Arranca las lecturas. Solo con la app abierta; devuelve si quedó corriendo.
    @discardableResult
    func start() -> Bool {
        if running { return true }
        guard UIApplication.shared.applicationState == .active, canRun else { return false }
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        if #available(iOS 17.0, *) { activitySession = CLBackgroundActivitySession() }
        applyAccuracy()
        manager.startUpdatingLocation()
        running = true
        lastError = nil
        return true
    }

    func stop() {
        guard running else { return }
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        if #available(iOS 17.0, *) { (activitySession as? CLBackgroundActivitySession)?.invalidate() }
        activitySession = nil
        running = false
        last = nil
    }

    /// La lectura para el aviso al backend (nil si no hay una que sirva).
    func currentFix(now: Date = Date()) -> Fix? {
        guard running, let last, last.horizontalAccuracy > 0 else { return nil }
        let age = now.timeIntervalSince(last.timestamp)
        let still = age > Self.stillAfter
        let accuracy = last.horizontalAccuracy + (still ? Self.stillMargin : 0)
        guard accuracy <= Self.maxAccuracy else { return nil }
        return Fix(
            latitude: last.coordinate.latitude,
            longitude: last.coordinate.longitude,
            accuracy: accuracy,
            observedAt: still ? now : last.timestamp,
            still: still
        )
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last(where: { $0.horizontalAccuracy > 0 }) else { return }
        if let last, location.timestamp < last.timestamp { return }
        last = location
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        lastError = error.localizedDescription
        // Sin permiso no hay nada que hacer hasta que la persona lo vuelva a dar (y abra la app).
        if (error as? CLError)?.code == .denied { stop() }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if running, permission != "granted" {
            lastError = "permiso de ubicación cambiado: \(permission)"
            stop()
        }
    }
}
