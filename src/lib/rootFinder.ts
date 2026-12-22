import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { UwbReading } from "@/lib/crewFinder";

/**
 * Puente con `RootFinder` (ios/App/App/RootFinder.swift): Nearby Interaction (UWB) entre iPhone y brújula.
 * En Android, la web o builds de iOS sin el plugin todo esto no hace nada y la pantalla usa solo GPS.
 */

export interface RootFinderCapabilities {
  /** El iPhone tiene UWB (iPhone 11 o posterior). */
  supported: boolean;
  precise: boolean;
  /** Da dirección sin cámara (en iPhone 14 o posteriores suele ser false). */
  direction: boolean;
  /** Puede usar la cámara (ARKit) para la dirección. */
  cameraAssistance: boolean;
  heading: boolean;
}

export type RootFinderState = "running" | "suspended" | "timeout" | "peerEnded" | "invalidated";

/**
 * Distancia extendida (EDM, iOS 17+, los dos iPhone 15 o posteriores; builds desde dic 2026): "trying" activa y
 * esperando la primera lectura, "works" ya midió con ella, "paused" se está probando sin ella (no midió en 10 s),
 * "broken" sin ella midió y con ella no (apagada para ese amigo), "unsupported" alguno de los dos no la tiene.
 */
export type FinderEdm = "unsupported" | "trying" | "works" | "paused" | "broken";

export interface RootFinderStateEvent {
  peerId: string;
  state: RootFinderState;
  cameraAssistance?: boolean;
  edm?: FinderEdm;
  /**
   * Con "invalidated": permission (no lo permitieron), timeout, limit, sessionFailed, invalidConfiguration, edmLimit
   * (demasiadas sesiones con distancia extendida: la próxima va sin ella) o error.
   */
  reason?: "permission" | "timeout" | "limit" | "sessionFailed" | "invalidConfiguration" | "edmLimit" | "error";
  message?: string;
  /** Con "suspended" (builds desde dic 2026): para saber por qué iOS la suspendió. */
  appState?: "active" | "inactive" | "background" | "unknown";
  thermal?: "nominal" | "fair" | "serious" | "critical" | "unknown";
  lowPower?: boolean;
  /** Cuántas sesiones UWB tiene la app (una por amigo) y cuántas corren. */
  sessions?: number;
  runningSessions?: number;
  /** Con "running": el nativo la volvió a correr después de una suspensión (intento N, builds desde dic 2026). */
  resumeAttempt?: number;
}

export interface RootFinderUpdateEvent extends UwbReading {
  peerId: string;
}

/**
 * La flecha hacia un amigo, 20 veces por segundo (builds desde dic 2026): la última dirección UWB pasada a un rumbo fijo
 * con la gravedad y el giroscopio, así gira al instante con el teléfono y sigue hasta 3 s sin lecturas nuevas.
 */
export interface RootFinderArrowEvent {
  peerId: string;
  /** Grados, 0 = hacia donde apunta el teléfono, positivo a la derecha. */
  angle: number;
  /** Ms desde la última lectura con dirección. */
  age: number;
}

export interface RootFinderConvergenceEvent {
  peerId: string;
  converged: boolean;
  reasons: string[];
}

export interface RootFinderHeadingEvent {
  /** Grados desde el norte (verdadero si hay permiso de ubicación; si no, magnético). */
  heading: number;
  accuracy: number;
}

/**
 * Bluetooth del teléfono: con el Bluetooth apagado iOS suspende toda sesión UWB apenas arranca (iPhone 15, dic 2026).
 * "prompt": root todavía no tiene el permiso de Bluetooth y no puede saber si está prendido; "denied": lo negaron (UWB
 * igual anda, pero no se sabe si está prendido); "unknown": build sin el método o iOS no respondió.
 */
export type FinderBluetooth = "on" | "off" | "prompt" | "denied" | "unknown";

export interface RootFinderBluetoothEvent {
  bluetooth: FinderBluetooth;
}

/** Una clave del día (UTC) para reconocerse por Bluetooth (la da el backend; ver `CREW_FINDER.md`). */
export interface NearbyKey {
  day: string;
  key: string;
}

/**
 * Bluetooth directo (builds desde dic 2026): por qué no arrancó. "permission": root no tiene el permiso de Bluetooth
 * (nunca se pide acá); "unsupported": iPhone sin UWB; "keys": el backend no mandó claves; "unavailable": build viejo.
 */
export type NearbyStartReason = "permission" | "unsupported" | "keys" | "unavailable";

/** Alguien de la crew con la pantalla abierta está al alcance del Bluetooth. */
export interface RootFinderNearbyEvent {
  peerId: string;
}

/** Llegó por Bluetooth, firmado, el token UWB que ese amigo generó para este teléfono. */
export interface RootFinderDirectTokenEvent {
  peerId: string;
  token: string;
}

/** Estado del Bluetooth directo, para el diagnóstico. */
export interface RootFinderNearbyStateEvent {
  central: "on" | "off" | "denied" | "unsupported" | "stopped" | "unknown";
  peripheral: "on" | "off" | "denied" | "unsupported" | "stopped" | "unknown";
  advertising: boolean;
  links: number;
  peers: string[];
  /** Builds con la Fase 3: tokens escritos y recibidos, y respuestas en la misma conexión. */
  offersSent?: number;
  offersReceived?: number;
  repliesSent?: number;
  repliesReceived?: number;
}

/**
 * Lo que hizo la app con el teléfono bloqueado (`RootFinderBackground.swift`), para la prueba en TestFlight. Las horas
 * son epoch en ms. Queda guardado en el teléfono hasta "Borrar".
 */
export interface FinderBackgroundDiagnostics {
  backgroundPolls: number;
  backgroundReadings: number;
  backgroundStarts: number;
  wakes: number;
  peers: number;
  searching: string[];
  owned: number;
  liveActivityNow: boolean;
  enteredBackgroundAt?: number;
  liveActivityAtBackground?: boolean;
  lastBackgroundPollAt?: number;
  lastBackgroundReadingAt?: number;
  lastBackgroundDistance?: number;
  lastBackgroundStartAt?: number;
  lastWakeAt?: number;
  lastError?: string;
  active?: boolean;
  /** GPS con el teléfono bloqueado (builds con la segunda etapa; en los anteriores no vienen). */
  backgroundFixesSent?: number;
  backgroundFixesSaved?: number;
  locationRunning?: boolean;
  /** "granted", "reduced" (aproximada), "prompt" o "denied". */
  locationPermission?: string;
  /** El build declara el modo `location` en Info.plist. */
  locationBackgroundMode?: boolean;
  locationStartedAt?: number;
  locationStopReason?: string;
  lastBackgroundFixAt?: number;
  lastBackgroundFixAccuracy?: number;
  /** La última lectura era vieja y se mandó como actual (teléfono quieto). */
  lastBackgroundFixStill?: boolean;
  locationError?: string;
  /** Bluetooth directo con el teléfono bloqueado (builds con la Fase 3; en los anteriores no vienen). */
  bluetoothBackgroundModes?: boolean;
  /** Permiso de Bluetooth dado y iPhone con UWB. */
  bluetoothPermission?: boolean;
  /** Personas de tus crews con claves guardadas (solo mientras valen: fiesta con el interruptor). */
  bluetoothKeysFriends?: number;
  bluetoothKeysAt?: number;
  /** Tokens que llegaron por Bluetooth con el teléfono bloqueado y sesiones que arrancaron por eso. */
  bluetoothTokens?: number;
  lastBluetoothTokenAt?: number;
  bluetoothStarts?: number;
  lastBluetoothStartAt?: number;
  bluetooth?: {
    running: boolean;
    offersSent?: number;
    offersReceived?: number;
    repliesSent?: number;
    repliesReceived?: number;
    lastTokenAt?: number;
  };
}

interface RootFinderPlugin {
  getCapabilities(): Promise<RootFinderCapabilities>;
  prepare(options: { peerId: string }): Promise<{ peerId: string; token: string }>;
  start(options: {
    peerId: string;
    token: string;
    cameraAssistance?: boolean;
  }): Promise<{ running: boolean; cameraAssistance?: boolean; edm?: FinderEdm }>;
  stop(options: { peerId: string }): Promise<void>;
  stopAll(): Promise<void>;
  startHeading(): Promise<{ started: boolean }>;
  stopHeading(): Promise<void>;
  checkCameraPermission(): Promise<{ camera: CameraPermission }>;
  requestCameraPermission(): Promise<{ camera: CameraPermission }>;
  checkBluetooth(): Promise<{ bluetooth: FinderBluetooth }>;
  requestBluetooth(): Promise<{ bluetooth: FinderBluetooth }>;
  startNearby(options: {
    keys: NearbyKey[];
    peers: { userId: string; keys: NearbyKey[] }[];
  }): Promise<{ started: boolean; reason?: NearbyStartReason }>;
  stopNearby(): Promise<void>;
  getBackgroundDiagnostics(): Promise<FinderBackgroundDiagnostics>;
  resetBackgroundDiagnostics(): Promise<void>;
  /** Que la pantalla no se apague sola (`isIdleTimerDisabled`). Builds desde el 22/12; `stopAll` lo apaga. */
  setKeepAwake(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  addListener(event: "finderUpdate", fn: (e: RootFinderUpdateEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderState", fn: (e: RootFinderStateEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderConvergence", fn: (e: RootFinderConvergenceEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderHeading", fn: (e: RootFinderHeadingEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderBluetooth", fn: (e: RootFinderBluetoothEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderArrow", fn: (e: RootFinderArrowEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderNearby", fn: (e: RootFinderNearbyEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderDirectToken", fn: (e: RootFinderDirectTokenEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderNearbyState", fn: (e: RootFinderNearbyStateEvent) => void): Promise<PluginListenerHandle>;
}

export const RootFinder = registerPlugin<RootFinderPlugin>("RootFinder");

export function rootFinderAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("RootFinder");
}

const NO_UWB: RootFinderCapabilities = { supported: false, precise: false, direction: false, cameraAssistance: false, heading: false };

/** Permiso de cámara para la dirección UWB en iPhone 14 y posteriores. "unknown": build sin el método. */
export type CameraPermission = "granted" | "denied" | "prompt" | "unknown";

function toCameraPermission(value: unknown): CameraPermission {
  return value === "granted" || value === "denied" || value === "prompt" ? value : "unknown";
}

/** Solo consulta, nunca muestra el diálogo. */
export async function checkFinderCamera(): Promise<CameraPermission> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toCameraPermission((await RootFinder.checkCameraPermission()).camera);
  } catch {
    return "unknown";
  }
}

/** Muestra el diálogo del sistema si todavía no se respondió. */
export async function requestFinderCamera(): Promise<CameraPermission> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toCameraPermission((await RootFinder.requestCameraPermission()).camera);
  } catch {
    return "unknown";
  }
}

export function toFinderBluetooth(value: unknown): FinderBluetooth {
  return value === "on" || value === "off" || value === "prompt" || value === "denied" ? value : "unknown";
}

/** Solo consulta: nunca muestra el diálogo del permiso ni el aviso de encenderlo. */
export async function checkFinderBluetooth(): Promise<FinderBluetooth> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toFinderBluetooth((await RootFinder.checkBluetooth()).bluetooth);
  } catch {
    return "unknown";
  }
}

/** Muestra el diálogo del permiso de Bluetooth si falta y, si está apagado, el aviso de iOS para prenderlo. */
export async function requestFinderBluetooth(): Promise<FinderBluetooth> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toFinderBluetooth((await RootFinder.requestBluetooth()).bluetooth);
  } catch {
    return "unknown";
  }
}

export async function finderCapabilities(): Promise<RootFinderCapabilities> {
  if (!rootFinderAvailable()) return NO_UWB;
  try {
    return await RootFinder.getCapabilities();
  } catch {
    return NO_UWB;
  }
}

/**
 * Brújula para la flecha de GPS. En iOS nativo, la del plugin; en el navegador, `deviceorientation`
 * (`webkitCompassHeading` en Safari, `deviceorientationabsolute` en Android). Devuelve una función para cortar.
 * En iOS Safari hace falta `requestCompassPermission()` desde un toque antes.
 */
export function watchHeading(onHeading: (heading: number) => void): () => void {
  let disposed = false;
  if (rootFinderAvailable()) {
    let handle: PluginListenerHandle | undefined;
    void RootFinder.addListener("finderHeading", (e) => {
      if (Number.isFinite(e.heading)) onHeading(e.heading);
    }).then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    });
    void RootFinder.startHeading().catch(() => undefined);
    return () => {
      disposed = true;
      void handle?.remove();
      void RootFinder.stopHeading().catch(() => undefined);
    };
  }
  if (typeof window === "undefined") return () => undefined;
  const onOrientation = (event: DeviceOrientationEvent) => {
    const webkit = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    if (typeof webkit === "number" && Number.isFinite(webkit)) {
      onHeading(webkit);
      return;
    }
    if (event.absolute && typeof event.alpha === "number") onHeading((360 - event.alpha) % 360);
  };
  const absolute = "ondeviceorientationabsolute" in window;
  const name = absolute ? "deviceorientationabsolute" : "deviceorientation";
  window.addEventListener(name, onOrientation as EventListener);
  return () => {
    disposed = true;
    window.removeEventListener(name, onOrientation as EventListener);
  };
}

/** iOS Safari pide permiso para la brújula (tiene que ser desde un toque). En el resto devuelve true. */
export async function requestCompassPermission(): Promise<boolean> {
  if (rootFinderAvailable() || typeof window === "undefined") return true;
  const ctor = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<"granted" | "denied"> } | undefined;
  if (typeof ctor?.requestPermission !== "function") return true;
  try {
    return (await ctor.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/**
 * Prende (o actualiza) el Bluetooth directo con tus claves y las de la crew. Nunca pide permisos: sin el de Bluetooth
 * responde `permission` y todo sigue por el backend. En builds viejos, `unavailable`.
 */
export async function startFinderNearby(
  keys: NearbyKey[],
  peers: { userId: string; keys: NearbyKey[] }[],
): Promise<{ started: boolean; reason?: NearbyStartReason }> {
  if (!rootFinderAvailable()) return { started: false, reason: "unavailable" };
  try {
    return await RootFinder.startNearby({ keys, peers });
  } catch {
    return { started: false, reason: "unavailable" };
  }
}

export async function stopFinderNearby(): Promise<void> {
  if (!rootFinderAvailable()) return;
  await RootFinder.stopNearby().catch(() => undefined);
}

/** Diagnóstico de segundo plano; null en la web, Android o builds sin el método. */
export async function getFinderBackgroundDiagnostics(): Promise<FinderBackgroundDiagnostics | null> {
  if (!rootFinderAvailable()) return null;
  try {
    return await RootFinder.getBackgroundDiagnostics();
  } catch {
    return null;
  }
}

export async function resetFinderBackgroundDiagnostics(): Promise<void> {
  if (!rootFinderAvailable()) return;
  await RootFinder.resetBackgroundDiagnostics().catch(() => undefined);
}

/**
 * Que la pantalla no se apague sola mientras buscás a alguien (o alguien te busca) con root abierto: si se apaga, iOS
 * suspende UWB y la señal se corta. En la app nativa lo hace iOS (`isIdleTimerDisabled`); en builds sin el método no
 * pasa nada (queda el wake lock de la web, ver `useKeepScreenAwake`).
 */
export async function setFinderKeepAwake(enabled: boolean): Promise<void> {
  if (!rootFinderAvailable()) return;
  await RootFinder.setKeepAwake({ enabled }).catch(() => undefined);
}
