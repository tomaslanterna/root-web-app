/**
 * Desde cuándo cuentan tus pasos en una fiesta y cómo ponerse al día cuando volvés a abrir la app ya afuera.
 *
 * - Los pasos cuentan desde que llegaste: la primera vez que el backend te confirmó en la geocerca (`arrivedAt` de
 *   live-status), no desde el inicio de la fiesta. Así no suman los pasos de tu casa o del camino. El backend aplica
 *   el mismo punto de partida a su tope por minuto (SaveDanceSession). Sin `arrivedAt` (backend viejo) se cuenta desde
 *   el inicio, como antes.
 * - Con el teléfono bloqueado iOS frena la app (sin ubicación en segundo plano, por diseño) y a veces la cierra; el
 *   sensor (CMPedometer / HealthKit / Health Connect) igual sigue contando. Si al volver a abrirla ya estás afuera,
 *   se hace UNA puesta al día: los pasos del sensor desde tu llegada hasta la primera vez que la app te vio afuera
 *   (`leftAt`), menos los que ya tiene el backend. Antes eso solo pasaba si la app volvía en caliente; en un arranque
 *   en frío afuera se perdía todo desde el último sync (caso del 6/12: 10.715 pasos congelados a las 21:27).
 */

export interface DanceDeparture {
  eventId: string;
  /** ms epoch: la primera vez que la app te vio afuera después de haber llegado. Hasta acá se cuentan pasos. */
  leftAt: number;
  /** true cuando la puesta al día ya se mandó (o no había nada que mandar): no se repite. */
  synced: boolean;
}

/** `arrivedAt` de live-status (RFC 3339 con zona) a ms epoch; null si no vino o no se entiende. */
export function parseArrival(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : ms;
}

/** Desde cuándo contar pasos: tu llegada, o el inicio de la fiesta si llegaste antes o no se sabe cuándo llegaste. */
export function countingStartMs(eventStartMs: number, arrivedAt: unknown): number {
  const arrival = parseArrival(arrivedAt);
  if (arrival == null) return eventStartMs;
  if (Number.isNaN(eventStartMs)) return arrival;
  return Math.max(eventStartMs, arrival);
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
