import Foundation
import UIKit
import Capacitor
import CoreLocation
import AVFoundation
import CoreBluetooth
import CoreMotion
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
/// Eventos para la página: `finderUpdate`, `finderState`, `finderConvergence`, `finderHeading`, `finderBluetooth`,
/// `finderArrow`.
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
    ]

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
        init(session: NISession) { self.session = session }
    }

    /// Distancia extendida: `trying` (activa, esperando la primera lectura), `works` (ya midió con ella), `paused`
    /// (`edmTrial` sin lecturas: se prueba sin ella por `edmRetry`), `broken` (sin ella midió y con ella no: queda
    /// apagada para ese amigo hasta salir de la pantalla), `unsupported` (alguno de los dos no la tiene).
    private enum Edm: String { case unsupported, trying, works, paused, broken }

    private static let edmTrial: TimeInterval = 10
    private static let edmRetry: TimeInterval = 25
    /// Cuánto sigue la flecha (girando con el giroscopio) sin una lectura de dirección nueva.
    private static let bearingHold: TimeInterval = 3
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
            let peer = self.peers[peerId] ?? self.makePeer(peerId)
            guard let token = peer.session.discoveryToken,
                  let data = try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: true) else {
                self.discard(peerId)
                call.reject("No se pudo generar el token", "TOKEN")
                return
            }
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

    @objc func stopAll(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            for id in Array(self.peers.keys) { self.discard(id) }
            self.edmBroken.removeAll()
            self.headingManager.stopUpdatingHeading()
            self.bluetoothManager?.delegate = nil
            self.bluetoothManager = nil
            call.resolve()
        }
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
        guard let current = peer.bearing, now - peer.bearingAt <= Self.bearingHold else {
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
