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

export interface LatLng {
  lat: number;
  lng: number;
}

export interface FinderFix extends LatLng {
  accuracy: number;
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
  /** Epoch ms de la lectura. */
  at: number;
}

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
  /** Error estimado de la distancia en metros (GPS: suma de las dos precisiones). */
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
  nowMs: number;
}): FinderReading {
  const { me, friend, heading, uwb, nowMs } = input;
  if (uwb && typeof uwb.distance === "number" && Number.isFinite(uwb.distance) && nowMs - uwb.at <= UWB_FRESH_MS) {
    const radians = typeof uwb.azimuth === "number" ? uwb.azimuth : typeof uwb.horizontalAngle === "number" ? uwb.horizontalAngle : null;
    return {
      mode: "uwb",
      distance: uwb.distance,
      angle: radians === null || !Number.isFinite(radians) ? null : angleDelta(0, toDeg(radians)),
      uncertainty: 0.1,
    };
  }
  if (me && friend) {
    return {
      mode: "gps",
      distance: distanceMeters(me, friend),
      angle: heading === null ? null : screenAngle(bearingDegrees(me, friend), heading),
      uncertainty: me.accuracy + friend.accuracy,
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

/** Si la distancia por GPS no se puede distinguir del error de las lecturas. */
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
