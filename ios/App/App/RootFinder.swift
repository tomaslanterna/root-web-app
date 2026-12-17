import Foundation
import UIKit
import Capacitor
import CoreLocation
import AVFoundation
import CoreBluetooth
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
/// Eventos para la página: `finderUpdate`, `finderState`, `finderConvergence`, `finderHeading`, `finderBluetooth`.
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
        init(session: NISession) { self.session = session }
    }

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
            let config = NINearbyPeerConfiguration(peerToken: token)
            var camera = false
            // Sin permiso de cámara, ARKit no arranca y la sesión entera falla (NIERROR_SESSION_FAILED): sin cámara al
            // menos queda la distancia exacta. El permiso lo pide antes la página (requestCameraPermission).
            let cameraAllowed = AVCaptureDevice.authorizationStatus(for: .video) == .authorized
            if #available(iOS 16.0, *), wantsCamera, cameraAllowed, NISession.deviceCapabilities.supportsCameraAssistance {
                // Una sola sesión con cámara a la vez (ARKit corre una sola sesión): se la saca a las demás.
                for (otherId, other) in self.peers where otherId != peerId && other.cameraAssistance {
                    other.cameraAssistance = false
                    if let remote = other.remoteToken, let otherData = Data(base64Encoded: remote),
                       let otherToken = try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: otherData) {
                        other.session.run(NINearbyPeerConfiguration(peerToken: otherToken))
                    }
                }
                config.isCameraAssistanceEnabled = true
                camera = true
            }
            peer.remoteToken = tokenString
            peer.cameraAssistance = camera
            peer.running = true
            peer.resumeAttempts = 0
            peer.session.run(config)
            self.notifyListeners("finderState", data: ["peerId": peerId, "state": "running", "cameraAssistance": camera])
            call.resolve(["running": true, "cameraAssistance": camera])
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
            self.headingManager.stopUpdatingHeading()
            self.bluetoothManager?.delegate = nil
            self.bluetoothManager = nil
            call.resolve()
        }
    }

    // MARK: - NISessionDelegate

    public func session(_ session: NISession, didUpdate nearbyObjects: [NINearbyObject]) {
        guard let peerId = peerId(for: session), let object = nearbyObjects.first else { return }
        peers[peerId]?.resumeAttempts = 0
        var data: [String: Any] = ["peerId": peerId, "at": Date().timeIntervalSince1970 * 1000]
        if let distance = object.distance { data["distance"] = Double(distance) }
        if let direction = object.direction {
            // Marco del teléfono: x a la derecha, y hacia arriba de la pantalla, -z hacia atrás del teléfono.
            // "Adelante" es -z con el teléfono parado y +y con el teléfono acostado; y - z sirve para los dos.
            data["azimuth"] = Double(atan2(direction.x, direction.y - direction.z))
            data["elevation"] = Double(asin(max(-1, min(1, direction.y))))
            data["direction"] = [Double(direction.x), Double(direction.y), Double(direction.z)]
        }
        if #available(iOS 16.0, *) {
            // Con la cámara, a veces llega solo el ángulo horizontal (sin el vector 3D).
            if object.direction == nil, let angle = object.horizontalAngle, !angle.isNaN {
                data["horizontalAngle"] = Double(angle)
            }
            switch object.verticalDirectionEstimate {
            case .same: data["vertical"] = "same"
            case .above: data["vertical"] = "above"
            case .below: data["vertical"] = "below"
            case .aboveOrBelow: data["vertical"] = "aboveOrBelow"
            default: data["vertical"] = "unknown"
            }
        }
        notifyListeners("finderUpdate", data: data)
    }

    public func session(_ session: NISession, didRemove nearbyObjects: [NINearbyObject], reason: NINearbyObject.RemovalReason) {
        guard let peerId = peerId(for: session), let peer = peers[peerId] else { return }
        switch reason {
        case .timeout:
            // Se alejó o algo tapa la señal: se vuelve a correr y sigue intentando.
            if let remote = peer.remoteToken, let data = Data(base64Encoded: remote),
               let token = try? NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: data) {
                let config = NINearbyPeerConfiguration(peerToken: token)
                if #available(iOS 16.0, *) { config.isCameraAssistanceEnabled = peer.cameraAssistance }
                session.run(config)
            }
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
        let nsError = error as NSError
        // iOS a veces devuelve la clave sin traducir: se suma el código para el diagnóstico.
        var data: [String: Any] = [
            "peerId": peerId,
            "state": "invalidated",
            "message": "\(error.localizedDescription) (\(nsError.code))",
            "code": nsError.code,
        ]
        if let niError = error as? NIError {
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
