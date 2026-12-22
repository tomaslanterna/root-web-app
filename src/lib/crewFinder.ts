/**
 * "Buscar a la crew" en la fiesta: cuentas puras (sin React ni Capacitor) para el radar de GPS y la flecha UWB.
 * Tests en `crewFinder.test.mjs`.
 *
 * Dos etapas:
 * - Lejos: GPS de los dos teléfonos (5 a 15 m al aire libre, peor bajo techo). Distancia y rumbo entre las dos
 *   lecturas; la flecha gira con la brújula del teléfono.
 * - Cerca: Ultra Wideband (Nearby Interaction de iOS) entre dos iPhone con la pantalla abierta. Distancia al
 *   centímetro y, si el teléfono la da, dirección relativa al teléfono (no necesita brújula).
 */

import type { CrewFinderMember } from "@/types/crewFinder";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface FinderFix extends LatLng {
  accuracy: number;
  /** Cuándo se tomó (ms epoch). Sin él no se suma error por antigüedad. */
  at?: number;
}

/** Precisión mínima que se le cree a una lectura de GPS: con gente y edificios iOS informa de menos. */
export const GPS_MIN_ACCURACY_M = 5;
/** `accuracy` de iOS/Android es un radio de ~68 %: se agranda para que "< N m" casi nunca mienta. */
export const GPS_ACCURACY_FACTOR = 1.25;
/** Una lectura vieja suma lo que la persona pudo caminar desde entonces (a paso de fiesta), con tope. */
export const GPS_STALE_SPEED_MPS = 1;
export const GPS_STALE_MAX_M = 60;
/**
 * El GPS da dirección solo si la distancia es al menos este múltiplo del error. Adentro (casa, techos) iOS informa
 * una precisión optimista: con los teléfonos a menos de 1 m marcaba 29 m y una flecha para cualquier lado (dic 2026).
 */
export const GPS_DIRECTION_FACTOR = 2;

function fixError(fix: FinderFix, nowMs: number): number {
  const base = Math.max(fix.accuracy, GPS_MIN_ACCURACY_M) * GPS_ACCURACY_FACTOR;
  if (typeof fix.at !== "number" || !Number.isFinite(fix.at)) return base;
  const ageS = Math.max(0, (nowMs - fix.at) / 1000);
  return base + Math.min(ageS * GPS_STALE_SPEED_MPS, GPS_STALE_MAX_M);
}

/**
 * Error posible de la distancia entre dos lecturas de GPS: precisión de cada una (agrandada) más lo que cada uno pudo
 * moverse desde su lectura. Si la distancia es menor, se dice "a menos de N m" en vez de un número que mentiría (caso
 * de la feria del Parque Rodó, dic 2026: a 1–2 m el radar decía 40 m).
 */
export function gpsUncertainty(me: FinderFix, friend: FinderFix, nowMs: number): number {
  return fixError(me, nowMs) + fixError(friend, nowMs);
}

/** Lectura UWB de un amigo, como la manda el plugin nativo `RootFinder` (`finderUpdate`). */
export interface UwbReading {
  /** Metros. */
  distance?: number;
  /** Radianes, 0 = adelante del teléfono, positivo a la derecha. */
  azimuth?: number;
  /** Radianes; solo cuando no hay vector 3D (con cámara). Mismo sentido que azimuth. */
  horizontalAngle?: number;
  vertical?: "same" | "above" | "below" | "aboveOrBelow" | "unknown";
  /** De dónde salió `azimuth` (builds desde dic 2026): el vector 3D o el ángulo horizontal de la cámara. */
  azimuthSource?: "direction" | "horizontalAngle";
  /** El nativo invirtió el signo del ángulo porque giraba al revés que el teléfono (giroscopio). */
  azimuthFlipped?: boolean;
  /** Distancia extendida (ver `FinderEdm` en rootFinder.ts). */
  edm?: "unsupported" | "trying" | "works" | "paused" | "broken";
  /** Epoch ms de la lectura. */
  at: number;
}

/** La flecha que manda el nativo (`finderArrow`), con la hora en que llegó. */
export interface UwbArrow {
  /** Grados, 0 = adelante, positivo a la derecha. */
  angle: number;
  /** Epoch ms. */
  at: number;
}

/** El nativo la manda 20 veces por segundo: más vieja que esto, la app quedó en pausa o se perdió la dirección. */
export const UWB_ARROW_FRESH_MS = 600;

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Distancia en metros entre dos puntos (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumbo de a hacia b, en grados desde el norte en sentido horario (0–360). */
export function bearingDegrees(a: LatLng, b: LatLng): number {
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normalizeDegrees(toDeg(Math.atan2(y, x)));
}

export function normalizeDegrees(deg: number): number {
  const value = deg % 360;
  return value < 0 ? value + 360 : value;
}

/** Diferencia con signo de a hasta b, en (-180, 180]. */
export function angleDelta(from: number, to: number): number {
  let delta = normalizeDegrees(to) - normalizeDegrees(from);
  if (delta > 180) delta -= 360;
  if (delta <= -180) delta += 360;
  return delta;
}

/** Hacia dónde apunta la flecha en la pantalla (0 = arriba, positivo en sentido horario) dado el rumbo al amigo y
 * hacia dónde mira el teléfono. */
export function screenAngle(bearing: number, heading: number): number {
  return angleDelta(heading, bearing);
}

/**
 * Suaviza un ángulo (grados) sin dar la vuelta larga al cruzar 0/360: la brújula y la dirección UWB tiemblan y la
 * flecha no tiene que bailar.
 */
export function smoothAngle(previous: number | null, next: number, factor = 0.25): number {
  if (previous === null || !Number.isFinite(previous)) return next;
  return previous + angleDelta(previous, next) * factor;
}

/** Posición en el radar (x a la derecha, y hacia arriba, en unidades del radio) para un amigo a `distance` metros en
 * `angle` grados respecto de arriba. La escala es logarítmica: 5 m y 300 m entran en la misma pantalla. */
export function radarPoint(distance: number, angle: number, maxMeters = 400): { x: number; y: number; r: number } {
  const clamped = Math.max(0, Math.min(distance, maxMeters));
  const r = Math.log1p(clamped) / Math.log1p(maxMeters);
  const rad = toRad(angle);
  return { x: r * Math.sin(rad), y: r * Math.cos(rad), r };
}

/**
 * Ángulo "desenrollado": suma al anterior el giro más corto hasta `next` (0–360), así 359° → 1° es +2°, no −358°.
 * Para animar una rotación sin que dé la vuelta larga al cruzar el norte.
 */
export function unwrapAngle(previous: number | null, next: number): number {
  if (previous === null) return normalizeDegrees(next);
  return previous + angleDelta(previous, next);
}

/**
 * Un paso de la animación del radar: se acerca a `target` en forma exponencial (constante de tiempo `tauMs`), igual
 * a cualquier frecuencia de pantalla. Cerca del objetivo se queda en él.
 */
export function easeAngle(current: number, target: number, dtMs: number, tauMs = 140): number {
  const diff = target - current;
  if (Math.abs(diff) < 0.05) return target;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  return current + diff * k;
}

/** Texto de una distancia: "40 cm", "3,4 m", "18 m", "1,2 km". */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "—";
  if (meters < 1) return `${Math.max(10, Math.round(meters * 100 / 10) * 10)} cm`;
  if (meters < 10) return `${(Math.round(meters * 10) / 10).toString().replace(".", ",")} m`;
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(Math.round(meters / 100) / 10).toString().replace(".", ",")} km`;
}

/** "ahora", "hace 40 s", "hace 3 min". */
export function formatAgo(atMs: number, nowMs: number): string {
  const seconds = Math.max(0, Math.round((nowMs - atMs) / 1000));
  if (seconds < 10) return "ahora";
  if (seconds < 60) return `hace ${seconds} s`;
  return `hace ${Math.round(seconds / 60)} min`;
}

/** Una lectura UWB más vieja que esto ya no se muestra (se vuelve al GPS). */
export const UWB_FRESH_MS = 2500;
/** A esta distancia por GPS ya conviene preparar UWB (el alcance real es de unos 10 a 30 m con línea de vista). */
export const UWB_HANDOFF_METERS = 60;

export type FinderMode = "uwb" | "gps" | "none";

export interface FinderReading {
  mode: FinderMode;
  /** Metros. null si no se sabe. */
  distance: number | null;
  /** Grados para rotar la flecha (0 = arriba). null si no hay dirección. */
  angle: number | null;
  /** Error estimado de la distancia en metros (GPS: `gpsUncertainty`). */
  uncertainty: number | null;
}

/**
 * Qué se muestra para un amigo: UWB si hay una lectura fresca (manda la distancia exacta y, si vino, la dirección
 * relativa al teléfono); si no, GPS (distancia entre lecturas y rumbo menos brújula). Con UWB sin dirección se
 * muestra solo la distancia ("frío o caliente").
 */
export function finderReading(input: {
  me: FinderFix | null;
  friend: FinderFix | null;
  heading: number | null;
  uwb: UwbReading | null;
  /** La flecha del nativo (giroscopio): manda sobre el ángulo de la última lectura, que no gira con el teléfono. */
  arrow?: UwbArrow | null;
  nowMs: number;
}): FinderReading {
  const { me, friend, heading, uwb, arrow, nowMs } = input;
  if (uwb && typeof uwb.distance === "number" && Number.isFinite(uwb.distance) && nowMs - uwb.at <= UWB_FRESH_MS) {
    const radians = typeof uwb.azimuth === "number" ? uwb.azimuth : typeof uwb.horizontalAngle === "number" ? uwb.horizontalAngle : null;
    const live = arrow && Number.isFinite(arrow.angle) && nowMs - arrow.at <= UWB_ARROW_FRESH_MS ? arrow.angle : null;
    return {
      mode: "uwb",
      distance: uwb.distance,
      angle:
        live !== null
          ? angleDelta(0, live)
          : radians === null || !Number.isFinite(radians)
            ? null
            : angleDelta(0, toDeg(radians)),
      uncertainty: 0.1,
    };
  }
  if (me && friend) {
    const distance = distanceMeters(me, friend);
    const uncertainty = gpsUncertainty(me, friend, nowMs);
    const directionOk = distance >= uncertainty * GPS_DIRECTION_FACTOR;
    return {
      mode: "gps",
      distance,
      angle: heading === null || !directionOk ? null : screenAngle(bearingDegrees(me, friend), heading),
      uncertainty,
    };
  }
  return { mode: "none", distance: null, angle: null, uncertainty: null };
}

/** "Frío o caliente": qué tan cerca está, para el color y el texto cuando no hay dirección. */
export function proximityLabel(distance: number | null): string {
  if (distance === null) return "Buscando señal…";
  if (distance < 1.5) return "¡Lo tenés al lado!";
  if (distance < 4) return "Muy cerca";
  if (distance < 12) return "Cerca";
  if (distance < 40) return "Te estás acercando";
  return "Lejos";
}

/** Si el GPS está demasiado cerca para saber para qué lado está el amigo (no se muestra flecha). */
export function gpsWithoutDirection(reading: FinderReading): boolean {
  return (
    reading.mode === "gps" &&
    reading.distance !== null &&
    reading.uncertainty !== null &&
    reading.distance < reading.uncertainty * GPS_DIRECTION_FACTOR
  );
}

/** Si la distancia por GPS no se puede distinguir del error de las lecturas. */
/**
 * Radio de precisión (el `accuracy` que informa el teléfono) por encima del cual una lectura de GPS todavía se está
 * afinando: al abrir, la primera ubicación rápida suele venir de Wi-Fi o antenas (30 a 100 m) y el GPS tarda unos
 * segundos en bajar a 5–15 m al aire libre.
 */
export const GPS_PRECISE_ACCURACY_M = 20;
/** Tope del cartel "Estamos calculando la ubicación": bajo techo puede no mejorar nunca y no hay que tapar todo. */
export const GPS_CALCULATING_MAX_MS = 40_000;

/**
 * "Estamos calculando la ubicación" (Mathi, dic 2026): todavía falta la lectura de alguno de los dos, o el GPS no da
 * dirección y alguna de las dos lecturas es imprecisa (no se sabe si están cerca o si es el error). Con las dos
 * lecturas precisas y sin dirección, están cerca de verdad y va el cartel de levantar el teléfono; lejos, la flecha
 * de GPS sirve aunque la lectura sea imprecisa.
 */
export function gpsCalculating(input: { reading: FinderReading; me: FinderFix | null; friend: FinderFix | null }): boolean {
  const { reading, me, friend } = input;
  if (reading.mode === "uwb") return false;
  if (!me || !friend) return true;
  if (!gpsWithoutDirection(reading)) return false;
  return Math.max(me.accuracy, friend.accuracy) > GPS_PRECISE_ACCURACY_M;
}

export function withinGpsError(reading: FinderReading): boolean {
  return reading.mode === "gps" && reading.distance !== null && reading.uncertainty !== null && reading.distance <= reading.uncertainty;
}

/** Texto para mover el teléfono cuando la cámara todavía no ubicó la dirección (`finderConvergence`). */
export function convergenceHint(reasons: string[]): string | null {
  if (reasons.includes("lighting")) return "Hay poca luz: apuntá la cámara a una zona más iluminada.";
  if (reasons.includes("horizontalSweep") || reasons.includes("movement")) return "Mové el teléfono despacio de lado a lado.";
  if (reasons.includes("verticalSweep")) return "Mové el teléfono despacio hacia arriba y hacia abajo.";
  return null;
}

/** Una distancia UWB con su hora, para ver si te acercás o te alejás. */
export interface DistanceSample {
  distance: number;
  at: number;
}

/** Cuántas lecturas se guardan por amigo (UWB manda unas 10 por segundo). */
export const TREND_SAMPLES = 40;
/** Ventana para comparar: lo último contra lo de hace unos segundos. */
const TREND_WINDOW_MS = 3000;
/** Menos que esto (metros) no es un cambio: el ruido de UWB es de unos 10 cm. */
const TREND_MIN_DELTA_M = 0.4;

/**
 * "Frío o caliente" cuando UWB da distancia pero no dirección (iPhone 14 o posteriores antes de que la cámara
 * ubique al otro, o con algo en el medio): compara la mediana del último segundo con la de 2 a 3 s antes.
 */
export function distanceTrend(samples: DistanceSample[], nowMs: number): "closer" | "farther" | "steady" | null {
  const recent = samples.filter((s) => nowMs - s.at <= 1000).map((s) => s.distance);
  const before = samples.filter((s) => nowMs - s.at > 2000 && nowMs - s.at <= TREND_WINDOW_MS).map((s) => s.distance);
  if (recent.length < 3 || before.length < 3) return null;
  const delta = median(recent) - median(before);
  if (delta <= -TREND_MIN_DELTA_M) return "closer";
  if (delta >= TREND_MIN_DELTA_M) return "farther";
  return "steady";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Lo que sabe la pantalla de la conexión UWB con un amigo, para el diagnóstico. */
export interface UwbDiagnostics {
  plugin: boolean;
  supported: boolean;
  direction: boolean;
  cameraAssistance: boolean;
  permissionDenied: boolean;
  friendLive: boolean;
  myTokenSent: boolean;
  friendToken: boolean;
  started: boolean;
  nativeState: string | null;
  lastReadingMs: number | null;
  hasDirection: boolean;
  convergence: string[] | null;
  error: string | null;
  /** La sesión con cámara falló varias veces y se sigue sin ella (distancia sin flecha). */
  cameraDisabled?: boolean;
  /** Permiso de cámara (iPhone 14 y posteriores, para la dirección). */
  cameraPermission?: "granted" | "denied" | "prompt" | "unknown" | null;
  /** Veces que la sesión se rearmó sola por correr sin lecturas. */
  resets?: number;
  /** Últimos eventos del plugin nativo, del más viejo al más nuevo ("suspended hace 4 s"). */
  history?: string[];
  /** iOS suspende la sesión apenas arranca (no es la señal ni la distancia; la causa exacta todavía no se sabe). */
  systemSuspended?: boolean;
  /** Cuánto hace que se espera a que iOS la retome sola (solo mientras se espera). */
  waitingForIosMs?: number;
  /**
   * Cuántas sesiones UWB tiene armadas root en este teléfono (una por amigo con la pantalla abierta). iOS puede suspender
   * sesiones si hay varias a la vez: con una sola, no es eso.
   */
  appSessions?: number;
  /**
   * Bluetooth de este iPhone ("on", "off", "prompt", "denied", "unknown"; null si todavía no se sabe). Apagado, iOS
   * suspende la sesión UWB apenas arranca, sin decir por qué: era la causa en el iPhone 15 (17/12).
   */
  bluetooth?: "on" | "off" | "prompt" | "denied" | "unknown" | null;
  /** Distancia extendida con este amigo (builds desde dic 2026; null si el build no la informa). */
  edm?: "unsupported" | "trying" | "works" | "paused" | "broken" | null;
  /** La flecha llega del nativo con el giroscopio (builds desde dic 2026) o es la última lectura tal cual. */
  gyroArrow?: boolean;
  /** De dónde sale el ángulo y si el nativo lo tuvo que invertir. */
  azimuthSource?: "direction" | "horizontalAngle" | null;
  azimuthFlipped?: boolean;
  /**
   * Bluetooth directo (builds desde dic 2026): "token" llegó su token por Bluetooth, "seen" está al alcance, "on"
   * buscando, "off" no arrancó (`nearbyReason` dice por qué).
   */
  nearby?: "token" | "seen" | "on" | "off";
  nearbyReason?: string | null;
  /** Cómo fue la conexión con este amigo, con los tiempos de cada paso (`formatConnectionLog`). */
  connection?: string | null;
  /** La sesión está armada por la conexión anticipada (cerca y con root abierto), sin haber abierto Localizar. */
  prewarmed?: boolean;
  /** Los últimos cortes de la señal con esta persona, el más nuevo primero (`formatUwbCut`). */
  cuts?: string[];
  /** La brújula: rumbo, cuánto hace que llegó y de dónde (`formatCompass`). */
  compass?: string;
}

/** Un token que llegó por Bluetooth vale esto sin renovarse (el nativo lo reenvía cada 15 s mientras están cerca). */
export const DIRECT_TOKEN_TTL_MS = 45_000;
/** Visto por Bluetooth hace menos que esto: tiene la pantalla abierta y está cerca. */
export const NEARBY_SEEN_TTL_MS = 40_000;

export interface TimedToken {
  token: string;
  /** Cuándo llegó ese valor por primera vez (backend) o la última vez (Bluetooth). */
  at: number;
}

/**
 * El token UWB que vale para un amigo: el del backend o el que llegó directo por Bluetooth, el más nuevo. Si el otro
 * rearmó su sesión, el token nuevo llega primero por un camino y el viejo puede seguir un rato por el otro.
 */
export function freshestToken(server: TimedToken | null, direct: TimedToken | null, nowMs: number): string | null {
  const directOk = direct && nowMs - direct.at <= DIRECT_TOKEN_TTL_MS ? direct : null;
  if (!server) return directOk?.token ?? null;
  if (!directOk) return server.token;
  return directOk.at >= server.at ? directOk.token : server.token;
}

export interface NearbyPayload {
  keys: { day: string; key: string }[];
  peers: { userId: string; keys: { day: string; key: string }[] }[];
  /** Cambia solo si cambian las claves o quiénes están: así no se vuelve a llamar al nativo en cada pedido. */
  signature: string;
}

/** Lo que necesita el Bluetooth directo, o null si el backend no mandó claves (o no compartís). */
export function nearbyPayload(state: {
  sharing: boolean;
  nearby?: { keys: { day: string; key: string }[] };
  members: { userId: string; nearbyKeys?: { day: string; key: string }[] }[];
} | null): NearbyPayload | null {
  if (!state?.sharing || !state.nearby?.keys?.length) return null;
  const keys = state.nearby.keys;
  const peers = state.members
    .filter((m) => m.nearbyKeys && m.nearbyKeys.length > 0)
    .map((m) => ({ userId: m.userId, keys: m.nearbyKeys ?? [] }));
  const signature = [
    keys.map((k) => `${k.day}:${k.key}`).join(","),
    ...peers.map((p) => `${p.userId}=${p.keys.map((k) => `${k.day}:${k.key}`).join(",")}`).sort(),
  ].join("|");
  return { keys, peers, signature };
}

/**
 * Si una sesión UWB que corre sin lecturas se rearma (sesión y token nuevos, el otro también tiene que rearmarla).
 * Solo si no dio ninguna lectura desde que arrancó (iOS no avisa si los tokens no coinciden): una que ya midió y perdió
 * la señal (se alejaron, gente en el medio) sigue corriendo e iOS la retoma sola. Antes se rearmaba a los 15 s de
 * cualquier corte, con token nuevo (segundos sin señal) y sin la cámara para siempre (sin flecha en iPhone 14+).
 * Tampoco si el GPS dice que están lejos para UWB: rearmarla no la acerca.
 */
export function shouldResetStalledUwb(input: {
  startedAt: number;
  lastReadingAt: number;
  nowMs: number;
  stallMs: number;
  /** Distancia por GPS menos su error (m), si se sabe. */
  gpsMinDistance: number | null;
  rangeM?: number;
  /**
   * Desde cuándo valen los tokens de este par (se armó la sesión o llegó un token nuevo del otro). Si midió alguna vez
   * desde entonces, los tokens andan: volver a correr la sesión (por ejemplo para sumar la cámara) no es motivo para
   * rearmarla con tokens nuevos, que obliga a repetir todo el intercambio.
   */
  pairBornAt?: number;
}): boolean {
  const { startedAt, lastReadingAt, nowMs, stallMs, gpsMinDistance, rangeM = 30, pairBornAt } = input;
  if (nowMs - startedAt < stallMs) return false;
  // 0: nunca midió.
  if (lastReadingAt > 0 && lastReadingAt >= startedAt) return false;
  if (lastReadingAt > 0 && pairBornAt !== undefined && lastReadingAt >= pairBornAt) return false;
  if (gpsMinDistance !== null && gpsMinDistance > rangeM) return false;
  return true;
}

/**
 * Con la cámara sumada a una sesión que ya medía, sin ninguna lectura en este tiempo: la cámara (ARKit) la frenó. Se
 * vuelve a correr la misma sesión sin cámara, con los mismos tokens, en vez de rearmar todo (eso eran 15 s más el
 * intercambio de tokens de nuevo).
 */
export const UWB_CAMERA_STALL_MS = 8_000;

export function cameraStalled(input: {
  camera: boolean;
  startedAt: number;
  lastReadingAt: number;
  pairBornAt: number | undefined;
  nowMs: number;
}): boolean {
  const { camera, startedAt, lastReadingAt, pairBornAt, nowMs } = input;
  if (!camera || pairBornAt === undefined || lastReadingAt <= 0) return false;
  // Los tokens anduvieron (midió con este par) pero no desde que se volvió a correr con la cámara.
  return lastReadingAt >= pairBornAt && lastReadingAt < startedAt && nowMs - startedAt >= UWB_CAMERA_STALL_MS;
}

/**
 * Cuántas sesiones UWB arma root a la vez. iOS tiene un tope que cambia según el modelo y en el iPhone 11 es 2 (más
 * allá, `activeSessionsLimitExceeded`; foros de Apple, thread 692392). Con más, la sesión hacia quien buscás puede no
 * arrancar.
 */
export const UWB_MAX_SESSIONS = 2;
/** Conexión anticipada: con quien tiene root abierto a esta distancia o menos (GPS menos su error) ya se arma UWB. */
export const UWB_PREWARM_NEAR_M = 60;
/** Y se mantiene hasta acá, para no armar y desarmar sesiones con alguien que anda justo en el borde. */
export const UWB_PREWARM_KEEP_M = 90;

export interface UwbPeerCandidate {
  userId: string;
  /** Pantalla abierta (o al alcance del Bluetooth, o teléfono bloqueado: ver `lockedOnly`). */
  live: boolean;
  lockedOnly?: boolean;
  /** Token que esta persona generó para vos (la sesión del otro lado ya existe). */
  uwbToken: string | null;
  /** Te está buscando (backends viejos no lo mandan: undefined). */
  searchingYou?: boolean;
  /** Distancia por GPS menos su error (m); null si alguno de los dos no tiene ubicación. */
  gpsMinDistance: number | null;
  /**
   * UWB ya midió con esta persona en esta visita: no se suelta por el ruido del GPS ni porque el backend tarde en
   * decir que tiene root abierto (ver `pickUwbPeers`). Lo decide el hook: se despega al salir de la pantalla, si iOS
   * invalida la sesión o si el otro la cerró y sigue sin root abierto un rato.
   */
  pinned?: boolean;
  /** Última distancia UWB (m) y hace cuánto llegó (ms), si midió alguna vez en esta visita. */
  uwbDistance?: number | null;
  uwbAgeMs?: number | null;
}

/** Una lectura UWB así de reciente prueba que tiene root abierto, aunque el backend todavía no lo diga. */
export const UWB_LIVE_MS = 60_000;

/**
 * Con quién arma sesiones UWB este teléfono, en orden y con tope (`UWB_MAX_SESSIONS`):
 * 1. A quien buscás (Localizar abierto).
 * 2. Quien te está buscando.
 * 3. Con quien UWB ya midió en esta visita (`pinned`): una vez conectado no se suelta (Mathi, 18/12: "Apple nunca se
 *    desconecta"). Antes se soltaba si el backend tardaba en decir que tenía root abierto o si el GPS lo ponía a más
 *    de 90 m, y al volver había que repetir todo el intercambio de tokens.
 * 4. Quien te mandó su token sin que el backend diga si te busca (backend viejo): puede que sí.
 * 5. Conexión anticipada: quien tiene root abierto y está cerca por GPS (o no se sabe): primero las que ya están
 *    armadas, después del más cerca al más lejos.
 *    Así, al abrir Localizar, UWB ya está midiendo y no hay que esperar el intercambio de tokens (Mathi, 18/12: "le
 *    cuesta tanto agarrar señal" en una casa, sin paredes). Nunca hacia un teléfono bloqueado (su batería).
 * Dentro de cada grupo, el más cercano antes; sin GPS, al final. Una lectura UWB de menos de `UWB_LIVE_MS` cuenta
 * como root abierto y su distancia manda sobre la del GPS (que bajo techo puede decir 80 m estando a 3).
 */
export function pickUwbPeers(input: {
  members: UwbPeerCandidate[];
  targetId: string | null;
  /** Los que ya tienen sesión armada (para la histéresis de la conexión anticipada). */
  current: ReadonlySet<string>;
  max?: number;
}): string[] {
  const { members, targetId, current, max = UWB_MAX_SESSIONS } = input;
  const recentUwb = (m: UwbPeerCandidate) =>
    typeof m.uwbAgeMs === "number" && m.uwbAgeMs <= UWB_LIVE_MS && typeof m.uwbDistance === "number" && Number.isFinite(m.uwbDistance);
  const nearness = (m: UwbPeerCandidate): number | null => (recentUwb(m) ? (m.uwbDistance as number) : m.gpsMinDistance);
  const byDistance = (a: UwbPeerCandidate, b: UwbPeerCandidate) =>
    (nearness(a) ?? Number.POSITIVE_INFINITY) - (nearness(b) ?? Number.POSITIVE_INFINITY);
  const armedFirst = (a: UwbPeerCandidate, b: UwbPeerCandidate) =>
    Number(current.has(b.userId)) - Number(current.has(a.userId)) || byDistance(a, b);
  const picked: string[] = [];
  const add = (list: UwbPeerCandidate[]) => {
    for (const m of list) if (picked.length < max && !picked.includes(m.userId)) picked.push(m.userId);
  };
  const live = members.filter((m) => m.live || recentUwb(m));
  add(live.filter((m) => m.userId === targetId));
  add(live.filter((m) => m.uwbToken && m.searchingYou === true).sort(byDistance));
  add(live.filter((m) => m.pinned).sort(armedFirst));
  add(live.filter((m) => m.uwbToken && m.searchingYou === undefined).sort(byDistance));
  // Las que ya están armadas van primero: con tres o más cerca, el ruido del GPS cambiaría el orden en cada pedido y
  // se armarían y desarmarían sesiones (cada vez con tokens nuevos) sin parar.
  add(
    live
      .filter((m) => !m.lockedOnly)
      .filter((m) => {
        const near = nearness(m);
        if (near === null) return true;
        return near <= (current.has(m.userId) ? UWB_PREWARM_KEEP_M : UWB_PREWARM_NEAR_M);
      })
      .sort(armedFirst),
  );
  return picked;
}

/**
 * Qué hacer con una sesión que iOS suspendió y no retomó sola (con la página visible y pasado `waitMs`): si ese par ya
 * midió, los tokens andan y alcanza con volver a correr la misma sesión con el mismo token, como dice Apple ("rerun").
 * Solo si nunca midió se rearma con sesión y tokens nuevos ("rearm"), que obliga al otro a repetir el intercambio.
 * Antes se rearmaba siempre, y un corte de unos segundos terminaba en volver a conectar de cero.
 */
export function suspendedRecovery(input: {
  suspendedForMs: number;
  waitMs: number;
  measured: boolean;
  visible: boolean;
  /** iOS la suspende apenas arranca (Bluetooth apagado y parecidos): se espera aparte (`waitingForIos`). */
  systemPaused: boolean;
}): "wait" | "rerun" | "rearm" {
  if (!input.visible || input.systemPaused || input.suspendedForMs < input.waitMs) return "wait";
  return input.measured ? "rerun" : "rearm";
}

/** Sin lecturas UWB durante esto, con un par que ya medía, cuenta como un corte (para el diagnóstico "Cortes"). */
export const UWB_CUT_MS = 2500;
/** Cuántos cortes se guardan por amigo. */
export const UWB_CUTS_KEPT = 8;

/** Un corte de la señal UWB con alguien con quien ya medía. */
export interface UwbCut {
  /** La última lectura antes del corte (epoch ms). */
  at: number;
  /** Cuánto duró (ms); null mientras sigue cortado. */
  durationMs: number | null;
  /** Lo que avisó iOS mientras tanto ("timeout", "suspended", "retomada por iOS"…). */
  ios: string[];
  /** Lo que hizo root con la sesión mientras tanto ("retomada", "rearmada", "sin cámara"…). */
  root: string[];
  /** La página estuvo oculta (app en segundo plano o pantalla bloqueada) en algún momento del corte. */
  hidden: boolean;
}

/** "hace 42 s · 4,2 s · iOS: suspended · página oculta · volvió sola". */
export function formatUwbCut(cut: UwbCut, nowMs: number): string {
  const seconds = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1).replace(".", ",")} s`;
  const ago = Math.max(0, Math.round((nowMs - cut.at) / 1000));
  const parts = [ago < 120 ? `hace ${ago} s` : `hace ${Math.round(ago / 60)} min`];
  parts.push(cut.durationMs === null ? `sigue cortado (${seconds(nowMs - cut.at)})` : seconds(cut.durationMs));
  const unique = (list: string[]) => list.filter((v, i) => list.indexOf(v) === i);
  parts.push(cut.ios.length ? `iOS: ${unique(cut.ios).join(", ")}` : "iOS no avisó");
  if (cut.root.length) parts.push(`root: ${unique(cut.root).join(", ")}`);
  if (cut.hidden) parts.push("página oculta");
  if (cut.durationMs !== null && !cut.root.length) parts.push("volvió sola");
  return parts.join(" · ");
}

/**
 * La brújula, para el diagnóstico: "212° · hace 0 s · del teléfono". Si no llega o quedó vieja, la O y el radar no giran
 * con el teléfono (Mathi, 22/12): así se ve si es eso.
 */
export function formatCompass(heading: number | null, ageMs: number | null, native: boolean): string {
  const source = native ? "del teléfono" : "del navegador";
  if (heading === null || ageMs === null) return `sin datos (${source})`;
  const ago = Math.max(0, Math.round(ageMs / 1000));
  return `${Math.round(heading) % 360}° · ${ago < 120 ? `hace ${ago} s` : `hace ${Math.round(ago / 60)} min`} · ${source}`;
}

/** Un paso de la conexión UWB con alguien, para el diagnóstico ("su token +3,8 s"). */
export interface ConnectionEvent {
  label: string;
  at: number;
}

/** "abriste Localizar → tu token +0,1 s → su token +3,8 s → distancia +5,2 s": tiempos desde el primer paso. */
export function formatConnectionLog(events: ConnectionEvent[]): string | null {
  if (!events.length) return null;
  const start = events[0].at;
  return events
    .map((e, i) => (i === 0 ? e.label : `${e.label} +${((e.at - start) / 1000).toFixed(1).replace(".", ",")} s`))
    .join(" → ");
}

/**
 * Para el historial del diagnóstico: en qué estado estaba el iPhone cuando iOS suspendió la sesión UWB (el plugin lo
 * manda desde dic 2026) y si la página estaba visible y con foco. Ejemplo: "página visible · con foco · app activa ·
 * temp. normal · 2 sesiones".
 */
export function describeSuspension(e: {
  appState?: string;
  thermal?: string;
  lowPower?: boolean;
  sessions?: number;
  /** Lo ve la página: si estaba visible y con foco (sin foco, hay algo del sistema encima de root). */
  pageVisible?: boolean;
  pageFocused?: boolean;
}): string | null {
  const parts: string[] = [];
  if (typeof e.pageVisible === "boolean") parts.push(e.pageVisible ? "página visible" : "página oculta");
  if (typeof e.pageFocused === "boolean") parts.push(e.pageFocused ? "con foco" : "sin foco");
  const app: Record<string, string> = { active: "app activa", inactive: "app inactiva", background: "app en segundo plano" };
  const temp: Record<string, string> = { nominal: "temp. normal", fair: "temp. algo alta", serious: "temp. alta", critical: "temp. crítica" };
  if (e.appState) parts.push(app[e.appState] ?? `app ${e.appState}`);
  if (e.thermal) parts.push(temp[e.thermal] ?? `temp. ${e.thermal}`);
  if (e.lowPower) parts.push("ahorro de batería");
  if (typeof e.sessions === "number") parts.push(`${e.sessions} ${e.sessions === 1 ? "sesión" : "sesiones"}`);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Error nativo en palabras. iOS a veces manda la clave sin traducir (NIERROR_SESSION_FAILED_DESCRIPTION): pasa con la
 * cámara (ARKit) en los iPhone 14 y posteriores, por ejemplo sin permiso de cámara o con la cámara ocupada.
 */
export function describeUwbError(error: string | null): string | null {
  if (!error) return null;
  if (/SESSION_FAILED/i.test(error)) return "la sesión UWB falló (en iPhone 14 o posterior suele ser la cámara)";
  if (/USER_DID_NOT_ALLOW/i.test(error)) return "falta el permiso de dispositivos cercanos";
  if (/RESOURCE_USAGE_TIMEOUT/i.test(error)) return "la sesión estuvo mucho tiempo sin usarse";
  if (/INVALID_CONFIGURATION/i.test(error)) return "configuración inválida";
  return error;
}

/** El primer paso que falla, en palabras, para saber dónde se corta la conexión UWB. */
export function uwbBlocker(d: UwbDiagnostics): string | null {
  if (!d.plugin) return "Esta versión de la app no tiene UWB (hace falta el build nuevo de iOS).";
  if (!d.supported) return "Este teléfono no tiene UWB (iPhone 11 o posterior).";
  if (d.permissionDenied) return "Falta el permiso de dispositivos cercanos (Ajustes → root).";
  if (d.bluetooth === "off") {
    return "El Bluetooth está apagado: prendelo en el Centro de control o en Ajustes → Bluetooth. Sin él, iOS apaga la ubicación exacta.";
  }
  if (!d.friendLive) return "Tu amigo no tiene esta pantalla abierta.";
  if (!d.myTokenSent) {
    return d.error ? `Se cortó: ${describeUwbError(d.error)}. Reintentando…` : "Preparando tu conexión…";
  }
  if (!d.friendToken) return "Esperando la conexión del otro teléfono (tiene que tener esta pantalla abierta y una versión con UWB).";
  if (!d.started) return "Conectando…";
  if (d.systemSuspended) {
    // 17/12: en el iPhone 15 era el Bluetooth apagado. Si se sabe que está prendido, se sugiere lo demás.
    const bluetooth =
      d.bluetooth === "on" ? "" : " Fijate que el Bluetooth esté prendido (Centro de control o Ajustes → Bluetooth): sin él, iOS la pausa.";
    if (d.waitingForIosMs !== undefined) {
      return `iOS pausó la ubicación exacta en este iPhone apenas arrancó.${bluetooth} Esperando a que la retome; mientras tanto te guiamos con el GPS.`;
    }
    return `iOS está pausando la ubicación exacta en este iPhone apenas arranca.${bluetooth} Si no, probá reiniciar el teléfono y sacar el modo avión y el de bajo consumo. Mientras tanto te guiamos con el GPS.`;
  }
  if (d.error) return `Se cortó: ${describeUwbError(d.error)}`;
  if (d.lastReadingMs === null || d.lastReadingMs > 3000) {
    return "Conectados, pero sin señal: fíjense que los dos tengan el Bluetooth prendido. UWB llega a unos 10 m y las paredes y la gente lo tapan: levanten los dos el teléfono por encima de las cabezas.";
  }
  if (!d.hasDirection) {
    if (d.cameraAssistance && !d.direction && (d.cameraPermission === "denied" || d.cameraPermission === "prompt")) {
      return "Distancia exacta. Para la flecha falta el permiso de cámara (Ajustes → root → Cámara).";
    }
    if (d.cameraDisabled) {
      return "Distancia exacta. La cámara falló, así que este iPhone sigue sin flecha: guiate por acercándote/alejándote.";
    }
    return d.cameraAssistance && !d.direction
      ? "Distancia exacta. Para la flecha, apuntá con la cámara hacia donde creés que está y mové el teléfono despacio."
      : "Distancia exacta, todavía sin dirección: sostené el teléfono vertical, con la pantalla hacia vos.";
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Radar y lista de la crew (rediseño de dic 2026, spec en `crew-finder/rediseno-gps/spec.md` de los archivos del
// proyecto). En la fiesta la crew suele estar a menos de 50 m, así que el centro del radar es una zona "cerca" de 10 m
// y el error del GPS se dibuja como un halo alrededor de cada persona.
// ---------------------------------------------------------------------------------------------------------------------

/** La zona "cerca" del centro del radar llega hasta acá (metros). */
export const RADAR_ZONE_METERS = 10;
/** Tope de la escala: más lejos, en el borde con su distancia. */
export const RADAR_MAX_METERS = 400;
/** Radio de la zona "cerca", en fracción del radio útil. */
export const RADAR_ZONE_FRACTION = 0.4;
/** Nadie se dibuja a menos de esto del centro (px): la foto (40 px) no tapa a "vos". */
export const RADAR_MIN_PX = 32;
/** Dos fotos a menos de esto (px) se agrupan en una con "+N". */
export const RADAR_CLUSTER_PX = 34;
/** Una ubicación más vieja que esto se marca con el relojito, aunque tenga root abierto (#198 manda hasta 9 min). */
export const STALE_LOCATION_MS = 60_000;

/**
 * Distancia al centro (px) de alguien a `meters`, con `R` el radio útil del radar. Hasta 10 m, lineal dentro de la
 * zona "cerca" (nunca a menos de 32 px); de 10 a 400 m, logarítmica entre el borde de la zona y el del radar.
 */
export function radarRadius(meters: number, R: number): number {
  const zone = R * RADAR_ZONE_FRACTION;
  const inner = Math.min(RADAR_MIN_PX, zone * 0.82);
  const d = Number.isFinite(meters) ? Math.max(0, meters) : RADAR_MAX_METERS;
  if (d <= RADAR_ZONE_METERS) return inner + (zone * 0.82 - inner) * (d / RADAR_ZONE_METERS);
  if (d >= RADAR_MAX_METERS) return R;
  return zone + ((R - zone) * Math.log(d / RADAR_ZONE_METERS)) / Math.log(RADAR_MAX_METERS / RADAR_ZONE_METERS);
}

/**
 * Lugares fijos de pantalla (grados, 0 = arriba, sin girar con la brújula) para quien no tiene ninguna dirección, ni
 * siquiera aproximada (UWB sin dirección y sin su ubicación por GPS). Evitan el eje de abajo, donde van las etiquetas
 * de los anillos. Antes también iba acá quien estaba dentro del error del GPS, y al girar el teléfono la persona
 * quedaba quieta en la pantalla (Mathi, 22/12: "hace perder muchísima confianza").
 */
export const RADAR_PARK_ANGLES = [90, 270, 35, 325, 145, 215];

export function parkSlot(index: number): number {
  const n = RADAR_PARK_ANGLES.length;
  return RADAR_PARK_ANGLES[((index % n) + n) % n];
}

/** Cuánto se mueve el rumbo aproximado (dentro del error del GPS) hacia cada lectura nueva. */
export const ROUGH_BEARING_GAIN = 0.35;

/**
 * Rumbo aproximado de alguien que está dentro del error del GPS: con cada lectura nueva se acerca de a poco (por el
 * lado más corto) en vez de saltar, porque dentro del error cada lectura apunta para cualquier lado. Va por rumbo (gira
 * con la brújula como el resto del mapa) y la pantalla marca el margen alrededor tuyo, para no parecer exacto.
 */
export function smoothBearing(
  prev: { raw: number; shown: number } | undefined,
  raw: number,
  gain = ROUGH_BEARING_GAIN,
): { raw: number; shown: number } {
  if (!prev) return { raw, shown: raw };
  if (prev.raw === raw) return prev;
  const delta = angleDelta(prev.shown, raw);
  return { raw, shown: (((prev.shown + delta * gain) % 360) + 360) % 360 };
}

/**
 * Diámetro (px) del halo del error del GPS: la foto (44 px) más lo que ocupa el error en la escala del radar, con tope
 * en el 55 % del radar. Con la escala logarítmica el error a 46 m medía 20 px y no se veía; así siempre se ve y crece
 * con el error.
 */
export function haloDiameter(meters: number, uncertainty: number, R: number, boxPx: number): number {
  const spread = radarRadius(meters + uncertainty, R) - radarRadius(Math.max(0.1, meters - uncertainty), R);
  return Math.round(44 + Math.max(0, Math.min(boxPx * 0.55, spread)));
}

export interface RadarPoint {
  id: string;
  x: number;
  y: number;
}

export interface RadarCluster {
  x: number;
  y: number;
  ids: string[];
}

/**
 * Agrupa los puntos que quedan encimados (a menos de `minPx` del primero de un grupo): se dibuja el primero con "+N"
 * y al tocarlo se abren en fila. Respeta el orden de entrada (el primero de cada grupo es el que manda).
 */
export function clusterPoints(points: RadarPoint[], minPx = RADAR_CLUSTER_PX): RadarCluster[] {
  const clusters: RadarCluster[] = [];
  for (const point of points) {
    const near = clusters.find((c) => Math.hypot(c.x - point.x, c.y - point.y) < minPx);
    if (near) near.ids.push(point.id);
    else clusters.push({ x: point.x, y: point.y, ids: [point.id] });
  }
  return clusters;
}

/**
 * Te está buscando: tiene Localizar abierto hacia vos. Los backends nuevos lo dicen (`searchingYou`); con uno viejo, la
 * pista es que tiene la pantalla abierta y te mandó su token UWB (sin contar a quien solo responde bloqueado).
 */
export function isSearchingYou(member: CrewFinderMember, uwbSupported: boolean): boolean {
  if (typeof member.searchingYou === "boolean") return member.searchingYou;
  return uwbSupported && member.live && !member.lockedOnly && !!member.uwbToken;
}

/** Cómo se ve cada persona en el radar y en la lista. */
export type FinderMemberKind = "searching" | "live" | "locked" | "stale" | "pending" | "auto" | "off";

export function finderMemberKind(member: CrewFinderMember, searchingYou: boolean): FinderMemberKind {
  if (searchingYou) return "searching";
  if (member.lockedOnly) return "locked";
  if (member.live) return "live";
  if (member.sharing) return member.location ? "stale" : "pending";
  if (member.autoShare) return "auto";
  return "off";
}

const KIND_RANK: Record<FinderMemberKind, number> = { searching: 0, live: 1, locked: 2, stale: 3, pending: 3, auto: 4, off: 5 };

/**
 * Orden de la lista: te está buscando → root abierto (el más cerca primero) → teléfono bloqueado → ubicación vieja →
 * comparte en las fiestas → no comparte. Dentro de cada grupo, por distancia (sin distancia al final) y por nombre.
 */
export function sortMembers<T>(items: T[], info: (item: T) => { kind: FinderMemberKind; distance: number | null; name: string }): T[] {
  const keyed = items.map((item) => ({ item, ...info(item) }));
  keyed.sort(
    (a, b) =>
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      (a.distance ?? Number.POSITIVE_INFINITY) - (b.distance ?? Number.POSITIVE_INFINITY) ||
      a.name.localeCompare(b.name, "es"),
  );
  return keyed.map((k) => k.item);
}

/** Edad de su ubicación (ms), o null si no tiene. */
export function locationAgeMs(member: CrewFinderMember, nowMs: number): number | null {
  if (!member.location) return null;
  const at = Date.parse(member.location.at);
  return Number.isFinite(at) ? Math.max(0, nowMs - at) : null;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** El estado de cada persona en palabras (lista y ficha), sin depender del color. */
export function memberStatusText(member: CrewFinderMember, reading: FinderReading, kind: FinderMemberKind, nowMs: number): string {
  const age = locationAgeMs(member, nowMs);
  switch (kind) {
    case "searching":
      return "Te está buscando ahora";
    case "locked":
      // Con el GPS bloqueado (iPhone, dic 2026) su ubicación sigue llegando cada ~30 s.
      if (age !== null && age <= STALE_LOCATION_MS) return "Teléfono bloqueado, sigue compartiendo";
      return "Teléfono bloqueado, responde de cerca";
    case "live":
      if (reading.mode === "uwb") return "Con root abierto, distancia exacta";
      if (!member.location) return "Con root abierto, buscando su GPS";
      if (age !== null && age > STALE_LOCATION_MS) return `Con root abierto, ubicación de ${formatAgo(nowMs - age, nowMs)}`;
      return "Con root abierto";
    case "stale":
      return age === null ? "Comparte, buscando su GPS" : `${capitalize(formatAgo(nowMs - age, nowMs))}, puede haberse movido`;
    case "pending":
      return "Comparte, buscando su GPS";
    case "auto":
      return "Aparece cuando abra root en la fiesta";
    default:
      return "No comparte su ubicación";
  }
}

export interface FinderDistanceText {
  /** "~46 m", "< 14 m" o "3,2 m". */
  text: string;
  /** Lo que dice el lector de pantalla: "a unos 46 m, margen de 18 m". */
  spoken: string;
  /** Distancia exacta (UWB). */
  exact: boolean;
  /** Dentro del error del GPS: no se sabe hacia dónde. */
  within: boolean;
}

/** La distancia como se escribe: exacta con UWB, "~" con GPS y "< N m" si está dentro del error. */
export function distanceText(reading: FinderReading): FinderDistanceText | null {
  if (reading.distance === null) return null;
  if (reading.mode === "uwb") {
    const text = formatDistance(reading.distance);
    return { text, spoken: `a ${text}, distancia exacta`, exact: true, within: false };
  }
  if (withinGpsError(reading)) {
    const text = formatDistance(reading.uncertainty ?? reading.distance);
    return { text: `< ${text}`, spoken: `a menos de ${text}, dirección incierta`, exact: false, within: true };
  }
  const text = formatDistance(reading.distance);
  const margin = reading.uncertainty !== null ? `, margen de ${formatDistance(reading.uncertainty)}` : "";
  return { text: `~${text}`, spoken: `a unos ${text}${margin}`, exact: false, within: false };
}

/** La línea de precisión de la ficha, debajo de la distancia grande. */
export function precisionText(reading: FinderReading): string | null {
  if (reading.distance === null) return null;
  if (reading.mode === "uwb") return "Distancia exacta";
  if (withinGpsError(reading)) return "Por GPS no se sabe hacia dónde: está muy cerca";
  return reading.uncertainty !== null ? `Por GPS, con un margen de ±${formatDistance(reading.uncertainty)}` : "Por GPS";
}

/** "Emil", "Emil y Sofi", "Emil, Sofi y Juan", "Emil, Sofi y 3 más". */
export function joinNames(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
  return `${names.slice(0, max - 1).join(", ")} y ${names.length - (max - 1)} más`;
}

/** Más cerca que esto, Mapas a pie ya no ayuda: se busca con Localizar. */
export const DIRECTIONS_MIN_M = 60;
/** Alcance de UWB con línea de vista (como `UWB_RANGE_M` de la guía): más lejos, Localizar todavía guía por GPS. */
export const LOCATE_UWB_RANGE_M = 30;
/** Sin tu ubicación no se sabe la distancia: Mapas sirve si la lectura del otro es al menos así de precisa. */
export const DIRECTIONS_MAX_ACCURACY_M = 50;

/** Un botón de la ficha: `ready` lo pinta de lima (los sensores ya alcanzan para que funcione bien). */
export interface PersonAction {
  ready: boolean;
  /** La línea chica debajo del nombre del botón: qué hace, o qué le falta. */
  sub: string;
}

export interface PersonActionsInput {
  member: CrewFinderMember;
  reading: FinderReading;
  nowMs: number;
  /** UWB de este teléfono: si lo tiene, si negaron el permiso y si iOS lo tiene en pausa (Bluetooth). */
  uwb: { supported: boolean; denied: boolean; paused: boolean };
}

/**
 * Los dos botones de la ficha (Mathi, 18/12): "Cómo llegar" siempre a la izquierda y "Localizar" siempre a la derecha,
 * cada uno en lima solo cuando ya puede funcionar bien.
 * - Cómo llegar (Mapas a pie): hay ubicación del otro, reciente (o tiene root abierto), están a más de 60 m y el GPS
 *   alcanza para saber hacia dónde (la distancia es al menos el doble del error; sin tu ubicación, la suya de ±50 m).
 * - Localizar (flecha exacta): ya hay lectura UWB, o este teléfono tiene UWB (con permiso y sin pausa), el otro
 *   responde (root abierto o bloqueado en la fiesta) y por GPS están a 30 m o menos (o dentro del error).
 * Los dos se pueden tocar igual: Localizar sin UWB guía con la flecha de GPS.
 */
export function personActions(input: PersonActionsInput): { directions: PersonAction; locate: PersonAction } {
  return { directions: directionsAction(input), locate: locateAction(input) };
}

function directionsAction({ member, reading, nowMs }: PersonActionsInput): PersonAction {
  const location = member.location;
  if (!location) {
    return { ready: false, sub: member.sharing || member.live ? "Todavía sin su ubicación" : "No comparte su ubicación" };
  }
  if (reading.mode === "uwb" || withinGpsError(reading) || (reading.distance !== null && reading.distance <= DIRECTIONS_MIN_M)) {
    return { ready: false, sub: "Está muy cerca para Mapas" };
  }
  const age = locationAgeMs(member, nowMs);
  const fresh = (member.live && !member.lockedOnly) || (age !== null && age <= STALE_LOCATION_MS);
  if (!fresh) {
    return { ready: false, sub: age !== null ? `Ubicación de ${formatAgo(nowMs - age, nowMs)}` : "Su ubicación puede ser vieja" };
  }
  const precise = reading.distance !== null ? !gpsWithoutDirection(reading) : location.accuracy <= DIRECTIONS_MAX_ACCURACY_M;
  if (!precise) return { ready: false, sub: "El GPS todavía no es preciso" };
  return { ready: true, sub: "Abre Mapas a pie" };
}

function locateAction({ member, reading, uwb }: PersonActionsInput): PersonAction {
  if (reading.mode === "uwb") return { ready: true, sub: "Conectado: flecha exacta" };
  if (!uwb.supported) return { ready: false, sub: "Este teléfono no tiene UWB: flecha por GPS" };
  if (uwb.denied) return { ready: false, sub: "Falta el permiso de dispositivos cercanos" };
  if (uwb.paused) return { ready: false, sub: "Revisá que los dos tengan el Bluetooth prendido" };
  if (!member.live) return { ready: false, sub: "Necesita root abierto en su teléfono" };
  const inRange = reading.distance !== null && (reading.distance <= LOCATE_UWB_RANGE_M || withinGpsError(reading));
  if (!inRange) return { ready: false, sub: `Flecha exacta a menos de ${LOCATE_UWB_RANGE_M} m` };
  return { ready: true, sub: member.lockedOnly ? "Responde aunque esté bloqueado" : "Está cerca: flecha exacta" };
}
