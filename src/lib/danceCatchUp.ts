/**
 * Desde cuándo cuentan tus pasos en una fiesta y cómo ponerse al día cuando volvés a abrir la app ya afuera.
 *
 * - **Desde tu llegada, no desde el inicio de la fiesta.** live-status manda:
 *   - `arrivedAt`: la primera vez que el backend te confirmó en la geocerca;
 *   - `countFrom`: desde cuándo acepta tus pasos (60 min antes de `arrivedAt`, nunca antes del inicio).
 *   La ventana de 60 min cubre a quien llega con la app cerrada (iOS la frena con el teléfono bloqueado) y la abre
 *   recién adentro: sin ella se perdía todo lo que bailó hasta abrirla.
 * - **iOS afina la llegada** con el historial de movimiento: el fin del último tramo en vehículo (Uber, auto, ómnibus)
 *   dentro de esa ventana (src/lib/arrivalEstimate.ts). Sin tramo en vehículo (llegó caminando) o en Android y web, se
 *   usa la ventana entera. El resultado queda guardado por fiesta, así la app y la Live Activity cuentan siempre desde
 *   el mismo punto aunque iOS cierre la app.
 * - Sin `arrivedAt` (backend viejo) se cuenta desde el inicio, como antes.
 * - **Puesta al día al reabrir afuera.** Con el teléfono bloqueado iOS frena la app y a veces la cierra; el sensor
 *   (CMPedometer / HealthKit / Health Connect) igual sigue contando. Si al volver a abrirla ya estás afuera, se hace
 *   UNA puesta al día: los pasos del sensor desde que cuentan hasta la primera vez que la app te vio afuera
 *   (`leftAt`), menos los que ya tiene el backend. Antes, en un arranque en frío afuera se perdía todo desde el último
 *   sync (caso del 6/12: 10.715 pasos congelados a las 21:27).
 */

/** Cuánto antes de la llegada pueden contar los pasos si el backend no manda `countFrom` (ports.DanceArrivalLookback). */
export const ARRIVAL_LOOKBACK_MS = 60 * 60 * 1000;

/** Margen hacia atrás al leer el historial de movimiento: un viaje que empezó antes de la ventana también cuenta. */
export const VEHICLE_QUERY_MARGIN_MS = 30 * 60 * 1000;

export interface DanceDeparture {
  eventId: string;
  /** ms epoch: la primera vez que la app te vio afuera después de haber llegado. Hasta acá se cuentan pasos. */
  leftAt: number;
  /** true cuando la puesta al día ya se mandó (o no había nada que mandar): no se repite. */
  synced: boolean;
}

/** Una hora de live-status (RFC 3339 con zona) a ms epoch; null si no vino o no se entiende. */
export function parseArrival(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : ms;
}

/** Entre qué horas puede estar tu llegada: `fromMs` (lo más temprano que acepta el backend) y `arrivedAtMs`. */
export interface CountingWindow {
  fromMs: number;
  /** null si todavía no llegaste o el backend no lo manda: se cuenta desde `fromMs` (el inicio de la fiesta). */
  arrivedAtMs: number | null;
}

/** La ventana de tu llegada según live-status. Sin `countFrom` (backend de la primera versión): llegada − 60 min. */
export function countingWindow(eventStartMs: number, arrivedAt: unknown, countFrom: unknown): CountingWindow {
  const arrival = parseArrival(arrivedAt);
  if (arrival == null) return { fromMs: eventStartMs, arrivedAtMs: null };
  const serverFrom = parseArrival(countFrom);
  let from = serverFrom ?? arrival - ARRIVAL_LOOKBACK_MS;
  if (serverFrom == null && !Number.isNaN(eventStartMs)) from = Math.max(eventStartMs, from);
  return { fromMs: Math.min(from, arrival), arrivedAtMs: arrival };
}

/**
 * Desde cuándo contar: el fin del último tramo en vehículo, si cayó dentro de la ventana (si fue antes, el principio
 * de la ventana; si seguías en el vehículo al llegar, la llegada). Sin dato del historial, el principio de la ventana.
 */
export function pickCountingStart(window: CountingWindow, vehicleEndMs: number | null | undefined): number {
  if (window.arrivedAtMs == null) return window.fromMs;
  if (vehicleEndMs == null || !Number.isFinite(vehicleEndMs)) return window.fromMs;
  return Math.min(window.arrivedAtMs, Math.max(window.fromMs, vehicleEndMs));
}

/** Estimación guardada por fiesta: se reusa mientras la llegada sea la misma, así no cambia entre aperturas. */
export interface StoredArrivalEstimate {
  eventId: string;
  arrivedAtMs: number;
  countingStartMs: number;
}

/** La estimación guardada, si es de esta fiesta y esta llegada y cae dentro de la ventana; si no, null. */
export function reuseEstimate(stored: StoredArrivalEstimate | null, eventId: string, window: CountingWindow): number | null {
  if (!stored || window.arrivedAtMs == null) return null;
  if (stored.eventId !== eventId || stored.arrivedAtMs !== window.arrivedAtMs) return null;
  if (stored.countingStartMs < window.fromMs || stored.countingStartMs > window.arrivedAtMs) return null;
  return stored.countingStartMs;
}

/**
 * Qué hacer al ver afuera a alguien que ya había llegado. La primera vez fija `leftAt` (ahora); las siguientes lo
 * respetan, así los pasos de la vuelta a casa no se siguen sumando mientras la app está abierta. `shouldQuery` dice si
 * hay que leer el sensor y mandar la diferencia.
 */
export function planCatchUp(input: {
  eventId: string;
  countingStartMs: number;
  now: number;
  departure: DanceDeparture | null;
}): { departure: DanceDeparture; shouldQuery: boolean } {
  const { eventId, countingStartMs: start, now, departure } = input;
  const current: DanceDeparture =
    departure && departure.eventId === eventId ? departure : { eventId, leftAt: now, synced: false };
  return { departure: current, shouldQuery: !current.synced && current.leftAt > start };
}

/** Pasos a mandar en la puesta al día: lo que contó el sensor menos lo que ya tiene el backend (nunca negativo). */
export function catchUpDelta(sensorTotal: number, serverSteps: number): number {
  const total = Math.round(Number(sensorTotal) || 0);
  const saved = Math.round(Number(serverSteps) || 0);
  return Math.max(0, total - saved);
}
