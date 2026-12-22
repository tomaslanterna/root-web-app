import Foundation
import UIKit
import Capacitor
import CoreLocation
import AVFoundation
import CoreBluetooth
import CoreMotion
import CryptoKit
import NearbyInteraction
import simd

/// "Buscar a la crew" en la fiesta (pantalla /crews/[id]/find).
///
/// - Ultra Wideband con Nearby Interaction: una NISession por amigo. Cada sesión genera un discovery token que la página
///   manda al backend (PUT /v1/crews/{id}/finder) y el backend le pasa al otro iPhone; con el token del otro se corre
///   `NINearbyPeerConfiguration` y llegan distancia (cm) y dirección. Solo anda con la app abierta en los dos
///   teléfonos (iOS suspende la sesión en segundo plano) y con línea de vista razonable (unos 10 a 30 m).
/// - En iPhone 14 o posteriores la dirección entre dos iPhone casi siempre necesita la cámara (ARKit,
///   `isCameraAssistanceEnabled`, iOS 16+). Se activa solo en la sesión del amigo que se está buscando, nunca del lado
///   de quien es buscado. Sin dirección igual llega la distancia exacta ("frío o caliente").
/// - Brújula (`CLLocationManager` heading) para orientar la flecha de GPS cuando el amigo está lejos. No pide permisos
///   de ubicación: el rumbo magnético no los necesita.
///
/// - Bluetooth: con el Bluetooth apagado iOS suspende toda sesión UWB apenas arranca, sin avisar por qué (iPhone 15 con
///   iOS 27.2.1, dic 2026). La página lo consulta para pedir que lo prendan (`checkBluetooth` / `requestBluetooth`).
///
/// - Distancia extendida (EDM, iOS 17+): entre dos iPhone 15 o posteriores se activa sola. Es lo que usa Encontrar con
///   amigos (unas 3 veces más alcance). Hay reportes de EDM que arranca y nunca da distancia (iOS 26, iPhone con Watch):
///   si en `edmTrial` no llega ninguna lectura se sigue sin EDM y, si así sí mide, queda apagada para ese amigo.
/// - Flecha con el giroscopio (dic 2026): la dirección UWB se pasa al plano horizontal con la gravedad (antes se
///   desviaba con el teléfono inclinado) y se guarda como rumbo fijo en el mundo; entre lecturas la flecha gira con el
///   giroscopio al instante (`finderArrow`, 20 por segundo), como en Encontrar. Antes era la última lectura tal cual:
///   al girar el teléfono, o si faltaba una lectura, quedaba apuntando para donde estaba.
///
/// - Bluetooth directo (dic 2026): además del backend, los iPhone de la crew se pasan los tokens por Bluetooth
///   (`RootNearbyLink`, al final del archivo). Conecta antes y anda aunque en la fiesta no haya datos. Con el permiso de
///   Bluetooth ya dado (nunca lo pide: lo pide la hoja de permisos de la página). Con la pantalla de búsqueda abierta y,
///   desde la Fase 3 (dic 2026), también con el teléfono bloqueado en la ventana de una fiesta con "compartir en las
///   fiestas" (`RootFinderBackground`, claves guardadas del aviso).
///
/// Eventos para la página: `finderUpdate`, `finderState`, `finderConvergence`, `finderHeading`, `finderBluetooth`,
/// `finderArrow`, `finderNearby`, `finderDirectToken`, `finderNearbyState`.
@objc(RootFinderPlugin)
public class RootFinderPlugin: CAPPlugin, CAPBridgedPlugin, NISessionDelegate, CLLocationManagerDelegate, CBCentralManagerDelegate {
    public let identifier = "RootFinderPlugin"
    public let jsName = "RootFinder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopAll", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startHeading", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopHeading", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkCameraPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestCameraPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkBluetooth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBluetooth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startNearby", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopNearby", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getBackgroundDiagnostics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetBackgroundDiagnostics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setKeepAwake", returnType: CAPPluginReturnPromise),
    ]

    /// Con el teléfono bloqueado (`RootFinderBackground.swift`): el nativo avisa al backend y mantiene las sesiones.
    override public func load() {
        RootFinderBackground.shared.plugin = self
        RootFinderBackground.shared.start()
    }

    /// Una sesión por amigo (peerId = id de usuario del backend).
    private final class Peer {
        let session: NISession
        var remoteToken: String?
        var cameraAssistance = false
        var running = false
        /// Veces que se volvió a correr después de que iOS la suspendiera (se vuelve a 0 con una lectura o un token nuevo).
        var resumeAttempts = 0
        /// Distancia extendida (ver `Edm`).
        var edm: Edm = .unsupported
        /// Cuándo se corrió la configuración actual y cuándo llegó la última lectura (epoch, s).
        var ranAt: TimeInterval = 0
        var lastReadingAt: TimeInterval = 0
        /// Rumbo del amigo en el marco del giroscopio (rad, antihorario visto desde arriba), filtrado. No cambia al girar
        /// el teléfono: la flecha es `yaw - bearing`.
        var bearing: Double?
        var bearingAt: TimeInterval = 0
        /// Una medición que saltó lejos del rumbo: se acepta recién si la siguiente coincide con ella (rebotes).
        var outlier: Double?
        /// El discovery token de esta sesión archivado (lo que se manda al otro, por el backend o por Bluetooth).
        var archivedToken: Data?
        init(session: NISession) { self.session = session }
    }

    /// Distancia extendida: `trying` (activa, esperando la primera lectura), `works` (ya midió con ella), `paused`
    /// (`edmTrial` sin lecturas: se prueba sin ella por `edmRetry`), `broken` (sin ella midió y con ella no: queda
    /// apagada para ese amigo hasta salir de la pantalla), `unsupported` (alguno de los dos no la tiene).
    private enum Edm: String { case unsupported, trying, works, paused, broken }

    private static let edmTrial: TimeInterval = 10
    private static let edmRetry: TimeInterval = 25
    /// Cuánto sigue la flecha (girando con el giroscopio) sin una lectura de dirección nueva. 8 s, igual que el sostén de
    /// la página (`UWB_HOLD_MS`): un corte corto (alguien que pasa por el medio) no la hace desaparecer (22/12; antes 3 s).
    private static let bearingHold: TimeInterval = 8
    /// Hasta cuánto una lectura nueva se promedia con el rumbo anterior; más vieja, el rumbo arranca de la lectura nueva.
    private static let bearingFilterWindow: TimeInterval = 3
    /// Cuánto pesa cada lectura nueva en el rumbo filtrado (las lecturas UWB tiemblan 10–20°).
    private static let bearingGain = 0.35
    private static let outlierRad = 70 * Double.pi / 180

    /// Amigos con los que EDM no anduvo en esta visita (también si iOS dijo que hay demasiadas sesiones con EDM).
    private var edmBroken: Set<String> = []

    // Giroscopio y gravedad para la flecha (sin permisos: Core Motion solo pide permiso para actividad y podómetro).
    private let motionManager = CMMotionManager()
    /// "Arriba" en el marco del teléfono (x a la derecha, y hacia arriba de la pantalla, z hacia la persona).
    private var gravityUp: simd_double3?
    /// Giro acumulado del teléfono alrededor de la vertical (rad, antihorario visto desde arriba).
    private var yaw: Double = 0
    private var lastMotionTimestamp: TimeInterval?
    private var lastArrowAt: TimeInterval = 0

    /// Apple no documenta el signo de `horizontalAngle` (llega con la cámara, iPhone 14+). Se confirma con el giroscopio:
    /// al girar el teléfono a la izquierda el amigo tiene que quedar más a la derecha. Si las lecturas giran al revés, se
    /// invierte (y se recuerda en el teléfono).
    private var signAnchor: [String: (value: Double, yaw: Double, at: TimeInterval)] = [:]
    private var signVotes: [String: Int] = [:]
    private var signFlip: [String: Bool] = [:]
    private static let signFlipKey = "root.finder.signFlip."

    private var peers: [String: Peer] = [:]
    private lazy var headingManager: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.headingFilter = 2
        return manager
    }()

    // MARK: - Capacidades

    private var uwbSupported: Bool {
        if #available(iOS 16.0, *) {
            return NISession.deviceCapabilities.supportsPreciseDistanceMeasurement
        }
        return NISession.isSupported
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        var result: [String: Any] = [
            "supported": uwbSupported,
            "precise": uwbSupported,
            "direction": false,
            "cameraAssistance": false,
            "heading": CLLocationManager.headingAvailable(),
        ]
        if #available(iOS 16.0, *) {
            let caps = NISession.deviceCapabilities
            result["direction"] = caps.supportsDirectionMeasurement
            result["cameraAssistance"] = caps.supportsCameraAssistance
        } else {
            // U1 (iPhone 11 a 13): dirección sin cámara.
            result["direction"] = NISession.isSupported
        }
        call.resolve(result)
    }

    // MARK: - Cámara (dirección en iPhone 14 y posteriores)

    private func cameraState() -> String {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return "granted"
        case .notDetermined: return "prompt"
        default: return "denied"
        }
    }

    /// Solo consulta: nunca muestra el diálogo.
    @objc func checkCameraPermission(_ call: CAPPluginCall) {
        call.resolve(["camera": cameraState()])
    }

    /// Muestra el diálogo del sistema si todavía no se respondió; si ya se negó, devuelve "denied" (se activa en Ajustes).
    @objc func requestCameraPermission(_ call: CAPPluginCall) {
        guard AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined else {
            call.resolve(["camera": cameraState()])
            return
        }
        AVCaptureDevice.requestAccess(for: .video) { _ in
            DispatchQueue.main.async { call.resolve(["camera": self.cameraState()]) }
        }
    }

    // MARK: - Bluetooth (UWB no anda con el Bluetooth apagado)

    /// Se crea solo con el permiso de Bluetooth ya dado (o al tocar el botón): crearlo antes muestra el diálogo.
    private var bluetoothManager: CBCentralManager?
    private var bluetoothWaiters: [Int: (String) -> Void] = [:]
    private var nextBluetoothWaiter = 0

    /// "prompt" o "denied" si root todavía no puede leer el estado del Bluetooth; nil si ya tiene el permiso.
    private func bluetoothAuthorization() -> String? {
        switch CBCentralManager.authorization {
        case .allowedAlways: return nil
        case .notDetermined: return "prompt"
        default: return "denied"
        }
    }

    /// "on", "off" o "denied" (sin permiso no se sabe si está prendido); nil mientras iOS todavía no lo informa.
    private func bluetoothValue(_ state: CBManagerState) -> String? {
        switch state {
        case .poweredOn: return "on"
        case .poweredOff: return "off"
        case .unauthorized: return "denied"
        case .unsupported: return "unknown"
        default: return nil
        }
    }

    /// Espera el primer estado conocido del Bluetooth (como mucho `timeout`; después responde "unknown").
    private func waitForBluetooth(timeout: TimeInterval, _ done: @escaping (String) -> Void) {
        if let manager = bluetoothManager, let value = bluetoothValue(manager.state) {
            done(value)
            return
        }
        nextBluetoothWaiter += 1
        let id = nextBluetoothWaiter
        bluetoothWaiters[id] = done
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
            guard let self, let pending = self.bluetoothWaiters.removeValue(forKey: id) else { return }
            pending("unknown")
        }
    }

    private func makeBluetoothManager(showPowerAlert: Bool) {
        bluetoothManager?.delegate = nil
        bluetoothManager = CBCentralManager(
            delegate: self,
            queue: DispatchQueue.main,
            options: [CBCentralManagerOptionShowPowerAlertKey: showPowerAlert]
        )
    }

    /// Solo consulta: nunca muestra el diálogo del permiso ni el aviso de "Activá Bluetooth".
    @objc func checkBluetooth(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let auth = self.bluetoothAuthorization() {
                call.resolve(["bluetooth": auth])
                return
            }
            if self.bluetoothManager == nil { self.makeBluetoothManager(showPowerAlert: false) }
            self.waitForBluetooth(timeout: 2) { call.resolve(["bluetooth": $0]) }
        }
    }

    /// Al tocar el botón de la hoja: si root todavía no tiene el permiso de Bluetooth muestra ese diálogo, y si el
    /// Bluetooth está apagado iOS muestra su aviso "Activá Bluetooth…", con un botón a Ajustes.
    @objc func requestBluetooth(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.bluetoothAuthorization() == "denied" {
                call.resolve(["bluetooth": "denied"])
                return
            }
            // Un administrador nuevo: iOS muestra el aviso de encenderlo al crearlo, no después.
            self.makeBluetoothManager(showPowerAlert: true)
            self.waitForBluetooth(timeout: 60) { call.resolve(["bluetooth": $0]) }
        }
    }

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central === bluetoothManager, let value = bluetoothValue(central.state) else { return }
        let waiters = bluetoothWaiters
        bluetoothWaiters.removeAll()
        for (_, done) in waiters { done(value) }
        notifyListeners("finderBluetooth", data: ["bluetooth": value])
    }

    // MARK: - Sesiones UWB

    /// Crea (o reutiliza) la sesión para peerId y devuelve su discovery token en base64.
    @objc func prepare(_ call: CAPPluginCall) {
        guard let peerId = call.getString("peerId"), !peerId.isEmpty else {
            call.reject("peerId requerido")
            return
        }
        guard uwbSupported else {
            call.reject("UWB no disponible", "UNSUPPORTED")
            return
        }
        DispatchQueue.main.async {
            RootFinderBackground.shared.pageActiveAt = Date().timeIntervalSince1970
            let peer = self.peers[peerId] ?? self.makePeer(peerId)
            guard let token = peer.session.discoveryToken,
                  let data = peer.archivedToken ?? (try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: true)) else {
                self.discard(peerId)
                call.reject("No se pudo generar el token", "TOKEN")
                return
            }
            peer.archivedToken = data
            // Si ese amigo está al alcance del Bluetooth, le llega ya, sin esperar al backend.
            self.nearby?.offerAgain(peerId)
            call.resolve(["peerId": peerId, "token": data.base64EncodedString()])
        }
    }

    private func makePeer(_ peerId: String) -> Peer {
        let session = NISession()
        session.delegate = self
        session.delegateQueue = DispatchQueue.main
        let peer = Peer(session: session)
        peers[peerId] = peer
        return peer
    }

    private func peerId(for session: NISession) -> String? {
        peers.first(where: { $0.value.session === session })?.key
    }

    private func discard(_ peerId: String) {
        guard let peer = peers.removeValue(forKey: peerId) else { return }
        peer.session.invalidate()
        stopMotionIfIdle()
    }

    /// Los dos iPhone tienen distancia extendida (iPhone 15 o posteriores, iOS 17+).
    private func edmCapable(_ token: NIDiscoveryToken) -> Bool {
        if #available(iOS 17.0, *) {
            return NISession.deviceCapabilities.supportsExtendedDistanceMeasurement
                && token.deviceCapabilities.supportsExtendedDistanceMeasurement
        }
        return false
    }

    /// La configuración de la sesión según cámara y distancia extendida, con el token del otro iPhone.
    private func configuration(for peer: Peer) -> NINearbyPeerConfiguration? {
        guard let remote = peer.remoteToken, let data = Data(base64Encoded: remote),
              let token = try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: data) else { return nil }
        let config = NINearbyPeerConfiguration(peerToken: token)
        if #available(iOS 16.0, *) { config.isCameraAssistanceEnabled = peer.cameraAssistance }
        if #available(iOS 17.0, *) {
            config.isExtendedDistanceMeasurementEnabled = peer.edm == .trying || peer.edm == .works
        }
        return config
    }

    /// Corre (o vuelve a correr con otra configuración) la sesión de peerId. Re-correr la misma sesión no cambia el token.
    private func runSession(_ peerId: String, _ peer: Peer) {
        guard let config = configuration(for: peer) else { return }
        peer.running = true
        peer.ranAt = Date().timeIntervalSince1970
        peer.session.run(config)
        startMotion()
        if peer.edm == .trying || peer.edm == .paused { scheduleEdmCheck(peerId, peer) }
    }

    /// Sin ninguna lectura con EDM en `edmTrial`: se prueba sin EDM. Sin lecturas tampoco en `edmRetry`, quizás estaban
    /// lejos: EDM otra vez. Una lectura en cualquiera de los dos corta la prueba (ver `session(_:didUpdate:)`).
    private func scheduleEdmCheck(_ peerId: String, _ peer: Peer) {
        let ranAt = peer.ranAt
        let state = peer.edm
        let wait = state == .trying ? Self.edmTrial : Self.edmRetry
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self, let current = self.peers[peerId], current === peer, current.running,
                  current.ranAt == ranAt, current.edm == state, current.lastReadingAt < ranAt else { return }
            current.edm = state == .trying ? .paused : .trying
            self.runSession(peerId, current)
            self.notifyRunning(peerId, current)
        }
    }

    private func notifyRunning(_ peerId: String, _ peer: Peer) {
        notifyListeners("finderState", data: [
            "peerId": peerId,
            "state": "running",
            "cameraAssistance": peer.cameraAssistance,
            "edm": peer.edm.rawValue,
        ])
    }

    /// Corre la sesión de peerId con el token que generó el otro iPhone. Si ya corre con ese token no hace nada.
    @objc func start(_ call: CAPPluginCall) {
        guard let peerId = call.getString("peerId"), !peerId.isEmpty,
              let tokenString = call.getString("token"), let data = Data(base64Encoded: tokenString) else {
            call.reject("peerId y token requeridos")
            return
        }
        let wantsCamera = call.getBool("cameraAssistance") ?? false
        DispatchQueue.main.async {
            RootFinderBackground.shared.pageActiveAt = Date().timeIntervalSince1970
            guard let peer = self.peers[peerId] else {
                call.reject("Primero llamá a prepare", "NOT_PREPARED")
                return
            }
            if peer.running && peer.remoteToken == tokenString && peer.cameraAssistance == wantsCamera {
                call.resolve(["running": true])
                return
            }
            guard let token = try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: data) else {
                call.reject("Token inválido", "TOKEN")
                return
            }
            var camera = false
            // Sin permiso de cámara, ARKit no arranca y la sesión entera falla (NIERROR_SESSION_FAILED): sin cámara al
            // menos queda la distancia exacta. El permiso lo pide antes la página (requestCameraPermission).
            let cameraAllowed = AVCaptureDevice.authorizationStatus(for: .video) == .authorized
            if #available(iOS 16.0, *), wantsCamera, cameraAllowed, NISession.deviceCapabilities.supportsCameraAssistance {
                // Una sola sesión con cámara a la vez (ARKit corre una sola sesión): se la saca a las demás.
                for (otherId, other) in self.peers where otherId != peerId && other.cameraAssistance {
                    other.cameraAssistance = false
                    if other.remoteToken != nil { self.runSession(otherId, other) }
                }
                camera = true
            }
            // Token nuevo del otro: se vuelve a probar la distancia extendida (salvo que ya haya fallado en esta visita).
            if peer.remoteToken != tokenString {
                peer.edm = !self.edmCapable(token) ? .unsupported : self.edmBroken.contains(peerId) ? .broken : .trying
            }
            peer.remoteToken = tokenString
            peer.cameraAssistance = camera
            peer.resumeAttempts = 0
            self.runSession(peerId, peer)
            self.notifyRunning(peerId, peer)
            call.resolve(["running": true, "cameraAssistance": camera, "edm": peer.edm.rawValue])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        guard let peerId = call.getString("peerId") else {
            call.reject("peerId requerido")
            return
        }
        DispatchQueue.main.async {
            self.discard(peerId)
            call.resolve()
        }
    }

    /// Que la pantalla no se apague sola mientras se busca a la crew (Localizar abierto o alguien te busca): apagada, iOS
    /// suspende UWB y se corta la señal. La página lo prende y lo apaga; `stopAll` también lo apaga.
    @objc func setKeepAwake(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
            call.resolve(["enabled": enabled])
        }
    }

    @objc func stopAll(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = false
            for id in Array(self.peers.keys) { self.discard(id) }
            self.edmBroken.removeAll()
            self.headingManager.stopUpdatingHeading()
            self.bluetoothManager?.delegate = nil
            self.bluetoothManager = nil
            // El Bluetooth directo de la pantalla se apaga; el del teléfono bloqueado (si está en una fiesta) sigue.
            self.pageNearby = nil
            self.applyNearby()
            call.resolve()
        }
    }

    // MARK: - Bluetooth directo (tokens sin pasar por el backend)

    private var nearby: RootNearbyLink?
    /// Claves que pasó la pantalla de búsqueda (`startNearby`) y las del teléfono bloqueado en una fiesta
    /// (`RootFinderBackground`, Fase 3). El Bluetooth directo corre con las dos juntas.
    private var pageNearby: RootNearbyLink.Keys?
    private var backgroundNearby: RootNearbyLink.Keys?

    private static func dayKeys(_ items: [JSObject]?) -> [RootNearbyLink.DayKey] {
        (items ?? []).compactMap { RootNearbyLink.DayKey(day: $0["day"] as? String, base64Key: $0["key"] as? String) }
    }

    /// Prende (o actualiza) el Bluetooth directo con tus claves y las de la crew: `{keys: [{day, key}], peers: [{userId,
    /// keys}]}`. Solo con el permiso de Bluetooth ya dado: sin él responde `{started: false, reason: "permission"}` y la
    /// página sigue solo con el backend.
    @objc func startNearby(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.uwbSupported else {
                call.resolve(["started": false, "reason": "unsupported"])
                return
            }
            guard CBManager.authorization == .allowedAlways else {
                call.resolve(["started": false, "reason": "permission"])
                return
            }
            let mine = Self.dayKeys(call.getArray("keys", JSObject.self))
            guard !mine.isEmpty else {
                call.resolve(["started": false, "reason": "keys"])
                return
            }
            var friends: [String: [RootNearbyLink.DayKey]] = [:]
            for item in call.getArray("peers", JSObject.self) ?? [] {
                guard let userId = item["userId"] as? String, !userId.isEmpty else { continue }
                let keys = Self.dayKeys(item["keys"] as? [JSObject])
                if !keys.isEmpty { friends[userId] = keys }
            }
            self.pageNearby = RootNearbyLink.Keys(mine: mine, friends: friends)
            self.applyNearby()
            call.resolve(["started": true])
        }
    }

    @objc func stopNearby(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pageNearby = nil
            self.applyNearby()
            call.resolve()
        }
    }

    /// La pantalla de búsqueda está abierta y en primer plano (prendió el Bluetooth directo): las sesiones son suyas.
    var pageHandlesNearby: Bool {
        pageNearby != nil && UIApplication.shared.applicationState != .background
    }

    /// Las claves del teléfono bloqueado (nil las saca). Lo llama `RootFinderBackground`, en el hilo principal.
    func setBackgroundNearby(_ keys: RootNearbyLink.Keys?) {
        backgroundNearby = keys
        applyNearby()
    }

    /// Prende, actualiza o apaga el Bluetooth directo según quién lo necesita. Con la app en segundo plano solo cuenta
    /// lo del teléfono bloqueado (fiesta con "compartir en las fiestas"): la pantalla de búsqueda está congelada y no
    /// usaría los tokens. También lo llama `RootFinderBackground` al ir y volver de segundo plano.
    func applyNearby() {
        let foreground = UIApplication.shared.applicationState != .background
        let sources = [foreground ? pageNearby : nil, backgroundNearby].compactMap { $0 }
        let merged = RootNearbyLink.Keys.merge(sources)
        guard uwbSupported, CBManager.authorization == .allowedAlways, let merged, !merged.mine.isEmpty else {
            nearby?.stop()
            nearby = nil
            return
        }
        let link = nearby ?? makeNearby()
        link.update(myKeys: merged.mine, friends: merged.friends)
    }

    /// Para el diagnóstico del teléfono bloqueado.
    func nearbySnapshot() -> [String: Any] {
        guard let nearby else { return ["running": false] }
        let counters = nearby.counters
        var out: [String: Any] = [
            "running": nearby.isRunning,
            "offersSent": counters.offersSent,
            "offersReceived": counters.offersReceived,
            "repliesSent": counters.repliesSent,
            "repliesReceived": counters.repliesReceived,
        ]
        if let at = counters.lastTokenAt { out["lastTokenAt"] = at * 1000 }
        return out
    }

    private func makeNearby() -> RootNearbyLink {
        let link = RootNearbyLink()
        link.tokenFor = { [weak self] peerId in self?.peers[peerId]?.archivedToken }
        link.onSeen = { [weak self] peerId in
            self?.notifyListeners("finderNearby", data: ["peerId": peerId])
        }
        link.onToken = { [weak self] peerId, token in
            self?.notifyListeners("finderDirectToken", data: ["peerId": peerId, "token": token])
            // Con la pantalla de búsqueda cerrada o el teléfono bloqueado, la sesión la arma el nativo.
            RootFinderBackground.shared.directToken(peerId: peerId, token: token)
        }
        link.onState = { [weak self] state in
            self?.notifyListeners("finderNearbyState", data: state)
        }
        nearby = link
        return link
    }

    // MARK: - NISessionDelegate

    public func session(_ session: NISession, didUpdate nearbyObjects: [NINearbyObject]) {
        guard let peerId = peerId(for: session), let peer = peers[peerId], let object = nearbyObjects.first else { return }
        let now = Date().timeIntervalSince1970
        peer.resumeAttempts = 0
        peer.lastReadingAt = now
        switch peer.edm {
        case .trying: peer.edm = .works
        case .paused:
            // Con EDM no midió nunca y sin EDM sí: queda apagada para este amigo en esta visita.
            peer.edm = .broken
            edmBroken.insert(peerId)
        default: break
        }
        var data: [String: Any] = ["peerId": peerId, "at": now * 1000, "edm": peer.edm.rawValue]
        if let distance = object.distance { data["distance"] = Double(distance) }
        RootFinderBackground.shared.noteReading(peerId: peerId, distance: object.distance.map { Double($0) })
        var measured: (value: Double, source: String)?
        if let direction = object.direction {
            data["direction"] = [Double(direction.x), Double(direction.y), Double(direction.z)]
            data["elevation"] = elevation(direction)
            if let azimuth = horizontalAzimuth(direction) { measured = (azimuth, "direction") }
        }
        if #available(iOS 16.0, *) {
            // Con la cámara (iPhone 14+) muchas veces llega solo el ángulo horizontal, sin el vector 3D.
            if let angle = object.horizontalAngle, !angle.isNaN {
                data["horizontalAngle"] = Double(angle)
                if measured == nil { measured = (Double(angle), "horizontalAngle") }
            }
            switch object.verticalDirectionEstimate {
            case .same: data["vertical"] = "same"
            case .above: data["vertical"] = "above"
            case .below: data["vertical"] = "below"
            case .aboveOrBelow: data["vertical"] = "aboveOrBelow"
            default: data["vertical"] = "unknown"
            }
        }
        if let measured {
            let azimuth = calibrated(measured.value, source: measured.source, at: now)
            data["azimuth"] = azimuth
            data["azimuthSource"] = measured.source
            if signFlip[measured.source] == true { data["azimuthFlipped"] = true }
            updateBearing(peer, azimuth: azimuth, at: now)
        }
        notifyListeners("finderUpdate", data: data)
    }

    // MARK: - Flecha (gravedad + giroscopio)

    private func wrapAngle(_ angle: Double) -> Double { atan2(sin(angle), cos(angle)) }

    /// Ángulo hacia el amigo en el plano horizontal (rad, 0 = hacia donde apunta el teléfono, positivo a la derecha).
    /// "Adelante" es hacia donde apunta la parte de arriba del teléfono acostado o la parte de atrás del teléfono
    /// parado: la proyección horizontal de (y − z). Antes era `atan2(x, y − z)` en el marco del teléfono, que con el
    /// teléfono inclinado (como se lo lleva al caminar) achicaba los ángulos y no tenía en cuenta la diferencia de
    /// altura. nil si el amigo está casi justo arriba o abajo (no hay rumbo).
    private func horizontalAzimuth(_ direction: simd_float3) -> Double? {
        let v = simd_double3(Double(direction.x), Double(direction.y), Double(direction.z))
        guard let up = gravityUp else { return atan2(v.x, v.y - v.z) }
        var forward = simd_double3(0, 1, -1)
        forward -= simd_dot(forward, up) * up
        let right = simd_cross(forward, up)
        let flat = v - simd_dot(v, up) * up
        guard simd_length(forward) > 0.2, simd_length(flat) > 0.2 else { return nil }
        return atan2(simd_dot(flat, right), simd_dot(flat, forward))
    }

    /// Cuánto más arriba (positivo) o abajo está el amigo, en rad, respecto del horizonte (o de la pantalla sin gravedad).
    private func elevation(_ direction: simd_float3) -> Double {
        let v = simd_normalize(simd_double3(Double(direction.x), Double(direction.y), Double(direction.z)))
        let up = gravityUp ?? simd_double3(0, 1, 0)
        return asin(max(-1, min(1, simd_dot(v, up))))
    }

    /// Ver `signFlip`: compara cuánto giró el teléfono (giroscopio) con cuánto cambió el ángulo medido, en pares de
    /// lecturas separadas 0,4 a 1,5 s con un giro de más de 17°. Hacen falta 4 votos netos en contra para invertirlo.
    private func calibrated(_ raw: Double, source: String, at now: TimeInterval) -> Double {
        if signFlip[source] == nil { signFlip[source] = UserDefaults.standard.bool(forKey: Self.signFlipKey + source) }
        let value = signFlip[source] == true ? -raw : raw
        guard gravityUp != nil else { return value }
        if let anchor = signAnchor[source], now - anchor.at <= 1.5 {
            guard now - anchor.at >= 0.4 else { return value }
            let turned = wrapAngle(yaw - anchor.yaw)
            let moved = wrapAngle(value - anchor.value)
            if abs(turned) > 0.3, abs(moved) > 0.15 {
                let votes = max(-5, min(5, (signVotes[source] ?? 0) + (turned * moved > 0 ? 1 : -1)))
                if votes <= -4 {
                    let flipped = !(signFlip[source] ?? false)
                    signFlip[source] = flipped
                    UserDefaults.standard.set(flipped, forKey: Self.signFlipKey + source)
                    signVotes[source] = 0
                    signAnchor[source] = nil
                    return -value
                }
                signVotes[source] = votes
            }
        }
        signAnchor[source] = (value, yaw, now)
        return value
    }

    /// Pasa la lectura a un rumbo fijo en el mundo (no cambia al girar el teléfono) y lo filtra: los rebotes sueltos no
    /// mueven la flecha y el temblor de 10–20° de cada lectura se promedia.
    private func updateBearing(_ peer: Peer, azimuth: Double, at now: TimeInterval) {
        let measured = wrapAngle(yaw - azimuth)
        guard let current = peer.bearing, now - peer.bearingAt <= Self.bearingFilterWindow else {
            peer.bearing = measured
            peer.bearingAt = now
            peer.outlier = nil
            return
        }
        let diff = wrapAngle(measured - current)
        if abs(diff) > Self.outlierRad {
            if let pending = peer.outlier, abs(wrapAngle(measured - pending)) < Self.outlierRad / 2 {
                peer.bearing = measured
                peer.bearingAt = now
                peer.outlier = nil
            } else {
                peer.outlier = measured
            }
            return
        }
        peer.outlier = nil
        peer.bearing = wrapAngle(current + diff * Self.bearingGain)
        peer.bearingAt = now
    }

    private func startMotion() {
        guard motionManager.isDeviceMotionAvailable, !motionManager.isDeviceMotionActive else { return }
        lastMotionTimestamp = nil
        motionManager.deviceMotionUpdateInterval = 1.0 / 30.0
        motionManager.startDeviceMotionUpdates(to: OperationQueue.main) { [weak self] motion, _ in
            guard let self, let motion else { return }
            self.handleMotion(motion)
        }
    }

    private func stopMotionIfIdle() {
        guard peers.isEmpty, motionManager.isDeviceMotionActive else { return }
        motionManager.stopDeviceMotionUpdates()
        gravityUp = nil
        lastMotionTimestamp = nil
    }

    /// Gravedad para el plano horizontal y giro alrededor de la vertical (giroscopio): no depende de la brújula, que
    /// adentro y cerca de metales se va.
    private func handleMotion(_ motion: CMDeviceMotion) {
        let g = simd_double3(motion.gravity.x, motion.gravity.y, motion.gravity.z)
        let length = simd_length(g)
        guard length > 0.1 else { return }
        let up = -g / length
        if let last = lastMotionTimestamp {
            let dt = min(max(motion.timestamp - last, 0), 0.1)
            let rate = simd_double3(motion.rotationRate.x, motion.rotationRate.y, motion.rotationRate.z)
            yaw = wrapAngle(yaw + simd_dot(rate, up) * dt)
        }
        lastMotionTimestamp = motion.timestamp
        gravityUp = up
        emitArrows(now: Date().timeIntervalSince1970)
    }

    /// La flecha de cada amigo con dirección reciente, 20 veces por segundo: `yaw - bearing` (grados, 0 = adelante,
    /// positivo a la derecha). `age`: ms desde la última lectura con dirección.
    private func emitArrows(now: TimeInterval) {
        guard now - lastArrowAt >= 0.05 else { return }
        lastArrowAt = now
        for (peerId, peer) in peers {
            guard let bearing = peer.bearing, now - peer.bearingAt <= Self.bearingHold else { continue }
            notifyListeners("finderArrow", data: [
                "peerId": peerId,
                "angle": wrapAngle(yaw - bearing) * 180 / Double.pi,
                "age": (now - peer.bearingAt) * 1000,
            ])
        }
    }

    public func session(_ session: NISession, didRemove nearbyObjects: [NINearbyObject], reason: NINearbyObject.RemovalReason) {
        guard let peerId = peerId(for: session), let peer = peers[peerId] else { return }
        switch reason {
        case .timeout:
            // Se alejó o algo tapa la señal: se vuelve a correr (misma cámara y distancia extendida) y sigue intentando.
            runSession(peerId, peer)
            notifyListeners("finderState", data: ["peerId": peerId, "state": "timeout"])
        case .peerEnded:
            // El otro cerró la pantalla: su token ya no sirve. La página espera uno nuevo del backend.
            peer.running = false
            peer.remoteToken = nil
            notifyListeners("finderState", data: ["peerId": peerId, "state": "peerEnded"])
        @unknown default:
            notifyListeners("finderState", data: ["peerId": peerId, "state": "timeout"])
        }
    }

    public func sessionWasSuspended(_ session: NISession) {
        guard let peerId = peerId(for: session) else { return }
        var data: [String: Any] = ["peerId": peerId, "state": "suspended"]
        data.merge(systemSnapshot()) { _, new in new }
        peers[peerId]?.running = false
        notifyListeners("finderState", data: data)
        resumeAfterSuspension(peerId: peerId, session: session)
    }

    /// Cuántas veces se vuelve a correr una sesión que iOS suspendió con la app abierta, antes de dejársela a la página.
    private static let maxResumeAttempts = 3

    /// Apple: una sesión suspendida no se retoma sola; hay que volver a llamar a `run` con la misma configuración. En un
    /// iPhone 15 con iOS 27.2.1 (dic 2026) se suspendía en el mismo segundo en que arrancaba, con la app abierta y con
    /// foco, y la página solo sabía rearmarla con sesión y token nuevos. Acá se prueba lo que dice Apple, con la app
    /// activa y como mucho `maxResumeAttempts` veces seguidas; cada intento sale en el diagnóstico ("reintento N").
    private func resumeAfterSuspension(peerId: String, session: NISession) {
        guard let peer = peers[peerId], peer.resumeAttempts < Self.maxResumeAttempts else { return }
        peer.resumeAttempts += 1
        let attempt = peer.resumeAttempts
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, let current = self.peers[peerId], current.session === session, !current.running,
                  UIApplication.shared.applicationState == .active, let config = session.configuration else { return }
            current.running = true
            session.run(config)
            self.notifyListeners("finderState", data: ["peerId": peerId, "state": "running", "resumeAttempt": attempt])
        }
    }

    /// Para el diagnóstico de "suspended": iOS no dice por qué suspende una sesión (en un iPhone 15 pasaba en el mismo
    /// segundo en que arrancaba, con la app abierta y el ajuste de "Redes y conexiones inalámbricas" activado). Se manda
    /// lo que puede influir: si la app está activa, temperatura, ahorro de batería y cuántas sesiones tiene la app.
    private func systemSnapshot() -> [String: Any] {
        let appState: String
        switch UIApplication.shared.applicationState {
        case .active: appState = "active"
        case .inactive: appState = "inactive"
        case .background: appState = "background"
        @unknown default: appState = "unknown"
        }
        let thermal: String
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: thermal = "nominal"
        case .fair: thermal = "fair"
        case .serious: thermal = "serious"
        case .critical: thermal = "critical"
        @unknown default: thermal = "unknown"
        }
        return [
            "appState": appState,
            "thermal": thermal,
            "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
            "sessions": peers.count,
            "runningSessions": peers.values.filter { $0.running }.count,
        ]
    }

    public func sessionSuspensionEnded(_ session: NISession) {
        guard let peerId = peerId(for: session), let peer = peers[peerId], let config = session.configuration else { return }
        session.run(config)
        peer.running = true
        notifyListeners("finderState", data: ["peerId": peerId, "state": "running"])
    }

    public func session(_ session: NISession, didInvalidateWith error: Error) {
        guard let peerId = peerId(for: session) else { return }
        peers.removeValue(forKey: peerId)
        stopMotionIfIdle()
        let nsError = error as NSError
        // iOS a veces devuelve la clave sin traducir: se suma el código para el diagnóstico.
        var data: [String: Any] = [
            "peerId": peerId,
            "state": "invalidated",
            "message": "\(error.localizedDescription) (\(nsError.code))",
            "code": nsError.code,
        ]
        if #available(iOS 17.0, *), (error as? NIError)?.code == .activeExtendedDistanceSessionsLimitExceeded {
            // Demasiadas sesiones con distancia extendida en el teléfono: la próxima sesión con este amigo va sin ella.
            edmBroken.insert(peerId)
            data["reason"] = "edmLimit"
        } else if let niError = error as? NIError {
            switch niError.code {
            case .userDidNotAllow: data["reason"] = "permission"
            case .resourceUsageTimeout: data["reason"] = "timeout"
            case .activeSessionsLimitExceeded: data["reason"] = "limit"
            case .sessionFailed: data["reason"] = "sessionFailed"
            case .invalidConfiguration: data["reason"] = "invalidConfiguration"
            default: data["reason"] = "error"
            }
        }
        notifyListeners("finderState", data: data)
    }

    @available(iOS 16.0, *)
    public func session(_ session: NISession, didUpdateAlgorithmConvergence convergence: NIAlgorithmConvergence, for object: NINearbyObject?) {
        guard let peerId = peerId(for: session) else { return }
        var reasons: [String] = []
        var converged = false
        switch convergence.status {
        case .converged:
            converged = true
        case .notConverged(let causes):
            for cause in causes {
                switch cause {
                case .insufficientLighting: reasons.append("lighting")
                case .insufficientHorizontalSweep: reasons.append("horizontalSweep")
                case .insufficientVerticalSweep: reasons.append("verticalSweep")
                case .insufficientMovement: reasons.append("movement")
                default: reasons.append("other")
                }
            }
        case .unknown:
            reasons.append("unknown")
        @unknown default:
            reasons.append("unknown")
        }
        notifyListeners("finderConvergence", data: ["peerId": peerId, "converged": converged, "reasons": reasons])
    }

    // MARK: - Brújula

    @objc func startHeading(_ call: CAPPluginCall) {
        guard CLLocationManager.headingAvailable() else {
            call.resolve(["started": false])
            return
        }
        DispatchQueue.main.async {
            self.headingManager.startUpdatingHeading()
            call.resolve(["started": true])
        }
    }

    @objc func stopHeading(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.headingManager.stopUpdatingHeading()
            call.resolve()
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        guard newHeading.headingAccuracy >= 0 else { return }
        // trueHeading es -1 sin permiso de ubicación: ahí va el magnético (en Uruguay la diferencia es de unos 10°).
        let heading = newHeading.trueHeading >= 0 ? newHeading.trueHeading : newHeading.magneticHeading
        notifyListeners("finderHeading", data: [
            "heading": heading,
            "accuracy": newHeading.headingAccuracy,
            "true": newHeading.trueHeading >= 0,
        ])
    }

    public func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { true }
}

// MARK: - Bluetooth directo

/// Los iPhone de la crew con la pantalla abierta se pasan los tokens UWB por Bluetooth, además de por el backend
/// (dic 2026): conecta antes, sin esperar el ida y vuelta con el servidor, y sigue andando si en la fiesta se caen los
/// datos. Protocolo en `CREW_FINDER.md` del backend ("Bluetooth directo").
///
/// - Cada teléfono anuncia el servicio y, al leerlo, da una etiqueta que cambia cada 5 minutos (HMAC con su clave del
///   día). Solo quien tiene esa clave (la crew que comparte, se la da el backend) sabe de quién es.
/// - Cada teléfono también busca el servicio: se conecta, lee la etiqueta y, si es alguien de la crew para quien ya
///   hay una sesión UWB armada, le escribe su token con una firma (HMAC con su clave) que prueba quién lo manda.
/// - Respuesta en la misma conexión (dic 2026, Fase 3): quien recibe un token válido le devuelve el suyo por
///   notificaciones (`replyUUID`), firmado igual. Así alcanza con que uno de los dos encuentre al otro: el que busca
///   con la pantalla abierta encuentra al que tiene el teléfono bloqueado y los dos tokens viajan en esa conexión.
/// - Con el teléfono bloqueado (Fase 3): con los modos `bluetooth-central` y `bluetooth-peripheral` iOS sigue
///   anunciando el servicio (sin nombre, en el "área de desborde", que solo ve quien lo busca por su UUID, como hace
///   este código) y buscándolo, y despierta la app para cada conexión, lectura o escritura. Lo prende
///   `RootFinderBackground` solo en la ventana de una fiesta con "compartir en las fiestas"; fuera de eso, con la app en
///   segundo plano se apaga (`RootFinderPlugin.applyNearby`).
final class RootNearbyLink: NSObject, CBCentralManagerDelegate, CBPeripheralManagerDelegate, CBPeripheralDelegate {
    static let serviceUUID = CBUUID(string: "D2B12E02-D90E-427E-8A76-99D3916C4245")
    static let helloUUID = CBUUID(string: "A28071C6-ED83-4DA6-9BE8-862DB12912EB")
    static let offerUUID = CBUUID(string: "48434997-D069-482F-B8E3-DA663D36971C")
    /// Respuesta con el token de quien anuncia, por notificaciones (builds con la Fase 3; los anteriores no la tienen y
    /// siguen andando solo con la escritura).
    static let replyUUID = CBUUID(string: "3F6FEBCA-38FB-450A-8E9B-9F2351DC7EE6")
    private static let version: UInt8 = 1
    /// Cada cuánto cambia la etiqueta (segundos).
    private static let window: TimeInterval = 300
    private static let tagBytes = 16
    private static let maxMessage = 4096
    /// Cada cuánto se vuelve a leer la etiqueta de alguien conectado (y se le reenvía el token).
    private static let refreshEvery: TimeInterval = 15
    /// Un teléfono que no es de la crew no se vuelve a mirar por un rato.
    private static let ignoreFor: TimeInterval = 120
    private static let connectTimeout: TimeInterval = 8
    private static let maxLinks = 6
    /// Buscar de nuevo cada tanto: iOS informa cada teléfono una sola vez por búsqueda.
    private static let rescanEvery: TimeInterval = 20

    struct DayKey {
        let day: String
        let key: SymmetricKey

        init(day: String, key: SymmetricKey) {
            self.day = day
            self.key = key
        }

        /// `{day: "2026-12-20", key: base64}` como lo da el backend (nil si no sirve).
        init?(day: String?, base64Key: String?) {
            guard let day, !day.isEmpty, let base64Key, let data = Data(base64Encoded: base64Key), data.count >= 16 else {
                return nil
            }
            self.init(day: day, key: SymmetricKey(data: data))
        }
    }

    /// Tus claves y las de la crew. Pueden venir de la pantalla de búsqueda y del teléfono bloqueado a la vez.
    struct Keys {
        var mine: [DayKey]
        var friends: [String: [DayKey]]

        /// Junta varias fuentes: una clave por día (son las mismas en todas, salen del mismo secreto del backend).
        static func merge(_ sources: [Keys]) -> Keys? {
            guard !sources.isEmpty else { return nil }
            func union(_ a: [DayKey], _ b: [DayKey]) -> [DayKey] {
                var out = a
                for key in b where !out.contains(where: { $0.day == key.day }) { out.append(key) }
                return out
            }
            var merged = Keys(mine: [], friends: [:])
            for source in sources {
                merged.mine = union(merged.mine, source.mine)
                for (peerId, keys) in source.friends { merged.friends[peerId] = union(merged.friends[peerId] ?? [], keys) }
            }
            return merged
        }
    }

    /// El token archivado que este teléfono generó para ese amigo (nil si todavía no hay sesión con él).
    var tokenFor: ((String) -> Data?)?
    /// Alguien de la crew con la pantalla abierta está al alcance del Bluetooth.
    var onSeen: ((String) -> Void)?
    /// Llegó, firmado, el token que ese amigo generó para este teléfono (base64).
    var onToken: ((String, String) -> Void)?
    /// Estado del Bluetooth directo, para el diagnóstico.
    var onState: (([String: Any]) -> Void)?

    private var myKeys: [DayKey] = []
    private var friendKeys: [String: [DayKey]] = [:]
    private var central: CBCentralManager?
    private var peripheralManager: CBPeripheralManager?
    private var serviceAdded = false
    private var timer: Timer?
    private var lastScanAt: TimeInterval = 0

    /// Para el diagnóstico: qué pasó por Bluetooth desde que se prendió.
    struct Counters {
        /// Tokens que este teléfono escribió a otro (como central) y que le llegaron escritos (como periférico).
        var offersSent = 0
        var offersReceived = 0
        /// Respuestas con tu token mandadas por notificación y las que llegaron de otros.
        var repliesSent = 0
        var repliesReceived = 0
        var lastTokenAt: TimeInterval?
    }

    private(set) var counters = Counters()

    private final class Link {
        let peripheral: CBPeripheral
        let createdAt: TimeInterval
        var connected = false
        var hello: CBCharacteristic?
        var offer: CBCharacteristic?
        var reply: CBCharacteristic?
        /// Partes de la respuesta que van llegando por notificación.
        var replyBuffer: Data?
        var peerId: String?
        var remoteTag: Data?
        var helloAt: TimeInterval = 0
        var reading = false
        var offeredToken: Data?
        var offeredAt: TimeInterval = 0
        var pending: [Data] = []
        var writing = false
        init(peripheral: CBPeripheral, createdAt: TimeInterval) {
            self.peripheral = peripheral
            self.createdAt = createdAt
        }
    }

    private var links: [UUID: Link] = [:]
    private var ignoredUntil: [UUID: TimeInterval] = [:]
    /// Partes de un mensaje que va escribiendo cada teléfono que se conectó a este.
    private var inbox: [UUID: Data] = [:]
    /// Último token entregado a la página por amigo (para no repetirlo en cada reenvío).
    private var delivered: [String: (token: Data, at: TimeInterval)] = [:]

    // Del lado de quien anuncia: la respuesta con tu token.
    private var replyCharacteristic: CBMutableCharacteristic?
    /// Teléfonos conectados a este que se suscribieron a la respuesta.
    private var subscribers: [UUID: CBCentral] = [:]
    /// De quién es cada teléfono conectado que ya mandó un token válido, y su etiqueta (para firmarle la respuesta).
    private var centralPeers: [UUID: (peerId: String, tag: Data)] = [:]
    /// Último token respondido a cada teléfono conectado (no se repite en cada reenvío).
    private var replied: [UUID: (token: Data, at: TimeInterval)] = [:]
    /// Partes de respuestas que faltan mandar (iOS avisa cuando hay lugar de nuevo).
    private var outbox: [(central: UUID, chunk: Data)] = []

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private static func now() -> TimeInterval { Date().timeIntervalSince1970 }

    // MARK: Claves y etiquetas

    private static func windowIndex(_ at: TimeInterval) -> UInt64 { UInt64(max(0, at) / window) }

    private static func hmac(_ key: SymmetricKey, _ message: Data) -> Data {
        Data(Data(HMAC<SHA256>.authenticationCode(for: message, using: key)).prefix(tagBytes))
    }

    /// `HMAC-SHA256(clave, "root-hello" || ventana en 8 bytes big endian)`, primeros 16 bytes.
    private static func tag(_ key: SymmetricKey, window: UInt64) -> Data {
        var message = Data("root-hello".utf8)
        withUnsafeBytes(of: window.bigEndian) { message.append(contentsOf: $0) }
        return hmac(key, message)
    }

    /// `HMAC-SHA256(clave de quien manda, "root-offer" || etiqueta de quien recibe || token)`, primeros 16 bytes.
    private static func mac(_ key: SymmetricKey, recipientTag: Data, token: Data) -> Data {
        var message = Data("root-offer".utf8)
        message.append(recipientTag)
        message.append(token)
        return hmac(key, message)
    }

    private static func sameBytes(_ a: Data, _ b: Data) -> Bool {
        guard a.count == b.count else { return false }
        var diff: UInt8 = 0
        for (x, y) in zip(a, b) { diff |= x ^ y }
        return diff == 0
    }

    private static func nearbyWindows(_ at: TimeInterval) -> [UInt64] {
        let w = windowIndex(at)
        return w > 0 ? [w, w - 1, w + 1] : [w, w + 1]
    }

    /// Tu clave de hoy (UTC); si el backend no la mandó, la primera que haya.
    private func myKey() -> SymmetricKey? {
        let today = Self.dayFormatter.string(from: Date())
        return (myKeys.first { $0.day == today } ?? myKeys.first)?.key
    }

    /// De quién es una etiqueta (ventana actual ± 1, cualquiera de sus claves).
    private func identify(_ tag: Data, at: TimeInterval) -> (peerId: String, key: SymmetricKey)? {
        let windows = Self.nearbyWindows(at)
        for (peerId, keys) in friendKeys {
            for dayKey in keys {
                for window in windows where Self.sameBytes(Self.tag(dayKey.key, window: window), tag) {
                    return (peerId, dayKey.key)
                }
            }
        }
        return nil
    }

    // MARK: Ciclo

    func update(myKeys: [DayKey], friends: [String: [DayKey]]) {
        // Alguien nuevo en la lista: los teléfonos descartados por "no es de la crew" se vuelven a mirar.
        if !Set(friends.keys).isSubset(of: Set(friendKeys.keys)) { ignoredUntil.removeAll() }
        self.myKeys = myKeys
        friendKeys = friends
        if central == nil {
            central = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
            peripheralManager = CBPeripheralManager(
                delegate: self,
                queue: .main,
                options: [CBPeripheralManagerOptionShowPowerAlertKey: false]
            )
            timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.tick() }
        }
        // Quien ya no está en la lista (dejó de compartir o se fue de la crew): se corta.
        for (id, link) in links {
            if let peerId = link.peerId, friendKeys[peerId] == nil { drop(id) }
        }
        for (id, peer) in centralPeers where friendKeys[peer.peerId] == nil {
            centralPeers[id] = nil
            replied[id] = nil
        }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        if let central {
            if central.state == .poweredOn { central.stopScan() }
            for link in links.values { central.cancelPeripheralConnection(link.peripheral) }
        }
        if let peripheralManager {
            peripheralManager.stopAdvertising()
            peripheralManager.removeAllServices()
        }
        central?.delegate = nil
        peripheralManager?.delegate = nil
        central = nil
        peripheralManager = nil
        serviceAdded = false
        links.removeAll()
        inbox.removeAll()
        delivered.removeAll()
        ignoredUntil.removeAll()
        forgetCentrals()
    }

    var isRunning: Bool { central != nil }

    /// Hay una sesión (o un token) nuevo para ese amigo: se le manda ya si está conectado, en cualquiera de los dos
    /// sentidos.
    func offerAgain(_ peerId: String) {
        for link in links.values where link.peerId == peerId {
            link.offeredToken = nil
            refresh(link)
        }
        for (id, peer) in centralPeers where peer.peerId == peerId {
            replied[id] = nil
            reply(to: id)
        }
    }

    private func forgetCentrals() {
        replyCharacteristic = nil
        subscribers.removeAll()
        centralPeers.removeAll()
        replied.removeAll()
        outbox.removeAll()
    }

    private func tick() {
        let now = Self.now()
        if now - lastScanAt >= Self.rescanEvery { scan() }
        for (id, link) in links {
            if !link.connected {
                if now - link.createdAt > Self.connectTimeout { drop(id) }
                continue
            }
            guard let peerId = link.peerId else { continue }
            let tokenChanged = tokenFor?(peerId).map { $0 != link.offeredToken } ?? false
            if tokenChanged || now - link.helloAt >= Self.refreshEvery { refresh(link) }
        }
        ignoredUntil = ignoredUntil.filter { $0.value > now }
    }

    private func reportState() {
        var state: [String: Any] = [
            "central": Self.stateName(central?.state),
            "peripheral": Self.stateName(peripheralManager?.state),
            "advertising": peripheralManager?.isAdvertising ?? false,
            "links": links.count,
            "offersSent": counters.offersSent,
            "offersReceived": counters.offersReceived,
            "repliesSent": counters.repliesSent,
            "repliesReceived": counters.repliesReceived,
        ]
        state["peers"] = links.values.compactMap { $0.peerId }
        onState?(state)
    }

    private static func stateName(_ state: CBManagerState?) -> String {
        switch state {
        case .poweredOn: return "on"
        case .poweredOff: return "off"
        case .unauthorized: return "denied"
        case .unsupported: return "unsupported"
        case nil: return "stopped"
        default: return "unknown"
        }
    }

    private func drop(_ id: UUID) {
        guard let link = links.removeValue(forKey: id) else { return }
        central?.cancelPeripheralConnection(link.peripheral)
    }

    // MARK: Anunciar (los demás leen la etiqueta y escriben su token)

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        guard peripheral === peripheralManager else { return }
        if peripheral.state == .poweredOn {
            // Al apagar el Bluetooth iOS descarta el servicio: se vuelve a publicar cada vez que se prende.
            peripheral.removeAllServices()
            serviceAdded = false
            forgetCentrals()
            let hello = CBMutableCharacteristic(type: Self.helloUUID, properties: [.read], value: nil, permissions: [.readable])
            let offer = CBMutableCharacteristic(type: Self.offerUUID, properties: [.write], value: nil, permissions: [.writeable])
            let reply = CBMutableCharacteristic(type: Self.replyUUID, properties: [.notify], value: nil, permissions: [.readable])
            replyCharacteristic = reply
            let service = CBMutableService(type: Self.serviceUUID, primary: true)
            service.characteristics = [hello, offer, reply]
            peripheral.add(service)
        } else {
            serviceAdded = false
            inbox.removeAll()
            forgetCentrals()
        }
        reportState()
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        guard peripheral === peripheralManager, characteristic.uuid == Self.replyUUID else { return }
        subscribers[central.identifier] = central
        // Si ya mandó su token antes de suscribirse, la respuesta sale ahora.
        reply(to: central.identifier)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
        guard characteristic.uuid == Self.replyUUID else { return }
        let id = central.identifier
        subscribers[id] = nil
        centralPeers[id] = nil
        replied[id] = nil
        inbox[id] = nil
        outbox.removeAll { $0.central == id }
    }

    func peripheralManagerIsReady(toUpdateSubscribers peripheral: CBPeripheralManager) {
        flushOutbox()
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        guard peripheral === peripheralManager, error == nil else { return }
        serviceAdded = true
        if !peripheral.isAdvertising {
            peripheral.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [Self.serviceUUID]])
        }
    }

    func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
        reportState()
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
        guard request.characteristic.uuid == Self.helloUUID, let key = myKey() else {
            peripheral.respond(to: request, withResult: .requestNotSupported)
            return
        }
        var value = Data([Self.version])
        value.append(Self.tag(key, window: Self.windowIndex(Self.now())))
        guard request.offset <= value.count else {
            peripheral.respond(to: request, withResult: .invalidOffset)
            return
        }
        request.value = value.subdata(in: request.offset..<value.count)
        peripheral.respond(to: request, withResult: .success)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
        guard let first = requests.first else { return }
        // Se responde una sola vez, a la primera: si alguna no sirve, no se procesa ninguna.
        for request in requests {
            guard request.characteristic.uuid == Self.offerUUID, request.offset == 0, let value = request.value, !value.isEmpty else {
                peripheral.respond(to: first, withResult: .requestNotSupported)
                return
            }
        }
        for request in requests {
            guard let value = request.value, let flags = value.first else { continue }
            let sender = request.central.identifier
            let isFirst = flags & 1 != 0
            let isLast = flags & 2 != 0
            guard isFirst || inbox[sender] != nil else { continue }
            var buffer = isFirst ? Data() : (inbox[sender] ?? Data())
            buffer.append(value.dropFirst())
            if buffer.count > Self.maxMessage {
                inbox[sender] = nil
                continue
            }
            if isLast {
                inbox[sender] = nil
                receiveOffer(buffer, from: sender)
            } else {
                inbox[sender] = buffer
            }
        }
        peripheral.respond(to: first, withResult: .success)
    }

    /// `versión || etiqueta de quien manda || mac || token`: se acepta solo si la etiqueta es de alguien de la crew y la
    /// firma es suya y para este teléfono. Mismo formato para lo que se escribe y para la respuesta.
    private func verify(_ message: Data) -> (peerId: String, senderTag: Data, token: Data)? {
        let bytes = [UInt8](message)
        let header = 1 + Self.tagBytes * 2
        guard bytes.count > header, bytes[0] == Self.version else { return nil }
        let senderTag = Data(bytes[1..<(1 + Self.tagBytes)])
        let mac = Data(bytes[(1 + Self.tagBytes)..<header])
        let token = Data(bytes[header...])
        let now = Self.now()
        guard let sender = identify(senderTag, at: now) else { return nil }
        let windows = Self.nearbyWindows(now)
        let signedForMe = myKeys.contains { dayKey in
            windows.contains { window in
                Self.sameBytes(Self.mac(sender.key, recipientTag: Self.tag(dayKey.key, window: window), token: token), mac)
            }
        }
        guard signedForMe,
              (try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: token)) != nil else { return nil }
        return (sender.peerId, senderTag, token)
    }

    /// Entrega un token válido (a la página y, con el teléfono bloqueado, a `RootFinderBackground`).
    private func deliver(peerId: String, token: Data) {
        let now = Self.now()
        onSeen?(peerId)
        counters.lastTokenAt = now
        if let last = delivered[peerId], last.token == token, now - last.at < 10 { return }
        delivered[peerId] = (token, now)
        onToken?(peerId, token.base64EncodedString())
        reportState()
    }

    /// Alguien conectado a este teléfono le escribió su token: se entrega y se le responde con el tuyo.
    private func receiveOffer(_ message: Data, from central: UUID) {
        guard let opened = verify(message) else { return }
        counters.offersReceived += 1
        // Antes de entregar: si quien lo recibe arma la sesión en el momento (`offerAgain`), la respuesta ya sabe a quién.
        centralPeers[central] = (opened.peerId, opened.senderTag)
        deliver(peerId: opened.peerId, token: opened.token)
        reply(to: central)
    }

    /// Tu token para ese teléfono conectado, por notificación (si se suscribió y ya hay sesión con esa persona).
    private func reply(to centralId: UUID) {
        guard let central = subscribers[centralId], let peer = centralPeers[centralId], replyCharacteristic != nil,
              let token = tokenFor?(peer.peerId), let key = myKey() else { return }
        let now = Self.now()
        if let last = replied[centralId], last.token == token, now - last.at < Self.refreshEvery - 1 { return }
        replied[centralId] = (token, now)
        var message = Data([Self.version])
        message.append(Self.tag(key, window: Self.windowIndex(now)))
        message.append(Self.mac(key, recipientTag: peer.tag, token: token))
        message.append(token)
        outbox.removeAll { $0.central == centralId }
        outbox += Self.chunks(message, size: max(20, central.maximumUpdateValueLength) - 1).map { (central: centralId, chunk: $0) }
        counters.repliesSent += 1
        flushOutbox()
    }

    private func flushOutbox() {
        guard let peripheralManager, let replyCharacteristic else {
            outbox.removeAll()
            return
        }
        while let next = outbox.first {
            guard let central = subscribers[next.central] else {
                outbox.removeFirst()
                continue
            }
            // false: la cola de iOS está llena; sigue en `peripheralManagerIsReady`.
            guard peripheralManager.updateValue(next.chunk, for: replyCharacteristic, onSubscribedCentrals: [central]) else { return }
            outbox.removeFirst()
        }
    }

    /// Parte un mensaje en paquetes `flags || datos` (1 = primero, 2 = último) que entran cada uno en una escritura o
    /// notificación, así quien recibe nunca ve escrituras largas con offset.
    private static func chunks(_ message: Data, size: Int) -> [Data] {
        var chunks: [Data] = []
        var offset = 0
        while offset < message.count {
            let end = min(offset + size, message.count)
            var flags: UInt8 = 0
            if offset == 0 { flags |= 1 }
            if end == message.count { flags |= 2 }
            var chunk = Data([flags])
            chunk.append(message.subdata(in: offset..<end))
            chunks.append(chunk)
            offset = end
        }
        return chunks
    }

    // MARK: Buscar (leer la etiqueta de los demás y escribirles el token)

    private func scan() {
        lastScanAt = Self.now()
        guard let central, central.state == .poweredOn else { return }
        central.stopScan()
        central.scanForPeripherals(withServices: [Self.serviceUUID], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central === self.central else { return }
        if central.state == .poweredOn {
            scan()
        } else {
            links.removeAll()
        }
        reportState()
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let id = peripheral.identifier
        let now = Self.now()
        guard links[id] == nil, (ignoredUntil[id] ?? 0) <= now, links.count < Self.maxLinks else { return }
        links[id] = Link(peripheral: peripheral, createdAt: now)
        peripheral.delegate = self
        central.connect(peripheral, options: nil)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard let link = links[peripheral.identifier] else {
            central.cancelPeripheralConnection(peripheral)
            return
        }
        link.connected = true
        peripheral.discoverServices([Self.serviceUUID])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        links[peripheral.identifier] = nil
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let hadPeer = links[peripheral.identifier]?.peerId != nil
        links[peripheral.identifier] = nil
        if hadPeer { reportState() }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let service = peripheral.services?.first(where: { $0.uuid == Self.serviceUUID }) else {
            drop(peripheral.identifier)
            return
        }
        peripheral.discoverCharacteristics([Self.helloUUID, Self.offerUUID, Self.replyUUID], for: service)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let link = links[peripheral.identifier] else { return }
        link.hello = service.characteristics?.first { $0.uuid == Self.helloUUID }
        link.offer = service.characteristics?.first { $0.uuid == Self.offerUUID }
        guard link.hello != nil, link.offer != nil else {
            drop(peripheral.identifier)
            return
        }
        // Builds con la Fase 3: el otro devuelve su token por notificación. Los anteriores no la tienen.
        link.reply = service.characteristics?.first { $0.uuid == Self.replyUUID }
        if let reply = link.reply { peripheral.setNotifyValue(true, for: reply) }
        refresh(link)
    }

    /// Vuelve a leer la etiqueta (cambia cada 5 min) y, si hace falta, le manda el token.
    private func refresh(_ link: Link) {
        guard link.connected, let hello = link.hello, !link.reading, !link.writing else { return }
        link.reading = true
        link.peripheral.readValue(for: hello)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if characteristic.uuid == Self.replyUUID {
            receiveReply(characteristic.value, from: peripheral, error: error)
            return
        }
        guard characteristic.uuid == Self.helloUUID, let link = links[peripheral.identifier] else { return }
        link.reading = false
        let now = Self.now()
        guard error == nil, let value = characteristic.value, value.count == 1 + Self.tagBytes, value.first == Self.version else {
            drop(peripheral.identifier)
            return
        }
        let tag = Data(value.dropFirst())
        guard let match = identify(tag, at: now) else {
            // No es de la crew (o dejó de compartir): no se lo vuelve a mirar por un rato.
            ignoredUntil[peripheral.identifier] = now + Self.ignoreFor
            drop(peripheral.identifier)
            return
        }
        let isNew = link.peerId == nil
        link.peerId = match.peerId
        link.remoteTag = tag
        link.helloAt = now
        onSeen?(match.peerId)
        if isNew { reportState() }
        sendOffer(link, now: now)
    }

    private func sendOffer(_ link: Link, now: TimeInterval) {
        guard let peerId = link.peerId, let remoteTag = link.remoteTag, link.offer != nil, !link.writing,
              let token = tokenFor?(peerId), let key = myKey() else { return }
        // Mismo token hace poco: no hace falta (se reenvía cada `refreshEvery` por si el otro rearmó su sesión).
        if link.offeredToken == token && now - link.offeredAt < Self.refreshEvery - 1 { return }
        var message = Data([Self.version])
        message.append(Self.tag(key, window: Self.windowIndex(now)))
        message.append(Self.mac(key, recipientTag: remoteTag, token: token))
        message.append(token)
        link.pending = Self.chunks(message, size: max(20, link.peripheral.maximumWriteValueLength(for: .withoutResponse)) - 1)
        link.writing = true
        link.offeredToken = token
        link.offeredAt = now
        counters.offersSent += 1
        writeNext(link)
    }

    /// Una parte de la respuesta del otro (su token, firmado para este teléfono). Tiene que ser de la misma persona cuya
    /// etiqueta se leyó en esta conexión.
    private func receiveReply(_ value: Data?, from peripheral: CBPeripheral, error: Error?) {
        guard let link = links[peripheral.identifier] else { return }
        guard error == nil, let value, let flags = value.first else {
            link.replyBuffer = nil
            return
        }
        let isFirst = flags & 1 != 0
        let isLast = flags & 2 != 0
        guard isFirst || link.replyBuffer != nil else { return }
        var buffer = isFirst ? Data() : (link.replyBuffer ?? Data())
        buffer.append(value.dropFirst())
        guard buffer.count <= Self.maxMessage else {
            link.replyBuffer = nil
            return
        }
        guard isLast else {
            link.replyBuffer = buffer
            return
        }
        link.replyBuffer = nil
        guard let opened = verify(buffer), link.peerId == nil || link.peerId == opened.peerId else { return }
        counters.repliesReceived += 1
        deliver(peerId: opened.peerId, token: opened.token)
    }

    private func writeNext(_ link: Link) {
        guard let offer = link.offer, !link.pending.isEmpty else {
            link.writing = false
            return
        }
        let chunk = link.pending.removeFirst()
        link.peripheral.writeValue(chunk, for: offer, type: .withResponse)
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let link = links[peripheral.identifier] else { return }
        if error != nil {
            // Se reintenta en el próximo `tick`.
            link.pending.removeAll()
            link.writing = false
            link.offeredToken = nil
            return
        }
        writeNext(link)
    }
}

// MARK: - Con el teléfono bloqueado

/// Lo que usa `RootFinderBackground` (mismo archivo para llegar a las sesiones). Todo en el hilo principal.
extension RootFinderPlugin {
    /// Este iPhone puede usar el Bluetooth directo: tiene UWB y el permiso de Bluetooth ya está dado (nunca se pide acá).
    var canUseNearby: Bool {
        uwbSupported && CBManager.authorization == .allowedAlways
    }

    /// El token de la sesión con peerId en base64 (nil si todavía no hay sesión).
    func backgroundToken(_ peerId: String) -> String? {
        peers[peerId]?.archivedToken?.base64EncodedString()
    }

    /// Crea (o reutiliza) la sesión con peerId y devuelve su token, igual que `prepare`.
    @discardableResult
    func backgroundPrepare(_ peerId: String) -> String? {
        guard uwbSupported else { return nil }
        let peer = peers[peerId] ?? makePeer(peerId)
        if peer.archivedToken == nil, let token = peer.session.discoveryToken {
            peer.archivedToken = try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: true)
        }
        guard let data = peer.archivedToken else {
            discard(peerId)
            return nil
        }
        nearby?.offerAgain(peerId)
        return data.base64EncodedString()
    }

    /// Ya corre con ese token del otro.
    func backgroundRunning(_ peerId: String, token: String) -> Bool {
        guard let peer = peers[peerId] else { return false }
        return peer.running && peer.remoteToken == token
    }

    /// Corre la sesión con el token del otro, sin cámara (bloqueado no hay ARKit: se mide la distancia).
    func backgroundStart(_ peerId: String, token: String) -> Bool {
        guard let peer = peers[peerId], let data = Data(base64Encoded: token),
              let remote = try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: data) else { return false }
        if peer.running && peer.remoteToken == token { return true }
        if peer.remoteToken != token {
            peer.edm = !edmCapable(remote) ? .unsupported : edmBroken.contains(peerId) ? .broken : .trying
        }
        peer.remoteToken = token
        peer.cameraAssistance = false
        peer.resumeAttempts = 0
        runSession(peerId, peer)
        notifyRunning(peerId, peer)
        return true
    }

    func backgroundStop(_ peerId: String) {
        discard(peerId)
    }

    /// Para la prueba: qué pasó en segundo plano (ver `RootFinderBackground.snapshot`).
    @objc func getBackgroundDiagnostics(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(RootFinderBackground.shared.snapshot()) }
    }

    @objc func resetBackgroundDiagnostics(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            RootFinderBackground.shared.resetStats()
            call.resolve()
        }
    }
}
