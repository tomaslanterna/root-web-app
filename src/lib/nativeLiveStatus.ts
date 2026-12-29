/**
 * Lógica pura del live-status nativo y de la puesta al día después de la fiesta (sin Capacitor ni localStorage, para
 * poder testearla con node --test). El puente con el nativo está en src/lib/nativeSession.ts.
 *
 * - **live-status nativo.** Al abrir la app, el código nativo pide `GET /v1/app/bootstrap` (live-status + fiestas con
 *   "voy" de las próximas 24 h + puestas al día pendientes) por su cuenta, sin esperar a la página (con mala señal la
 *   página puede no cargar). Si su respuesta es reciente y de la misma cuenta, la página usa su live-status y su lista
 *   de puestas al día en vez de repetir los pedidos.
 * - **Puesta al día después de la fiesta.** `GET /v1/dance/catch-up` lista las fiestas terminadas hace menos de 7 días
 *   en las que estuviste; la app lee el sensor desde que cuentan tus pasos hasta el fin (o hasta que la app te vio
 *   afuera) y manda el TOTAL con `POST /v1/dance/catch-up`. El backend guarda el mayor entre lo que tenía y ese total,
 *   así que reintentar no duplica. Sale recién cuando el backend ya no acepta deltas del conteo en vivo (fin + 2 h,
 *   ports.DanceSyncGraceAfterEnd) más 5 min de margen: un delta que llegara después del total se sumaría encima y
 *   quedaría contado dos veces. Así las dos ventanas no se pisan: hasta fin + 2 h solo deltas, después solo totales.
 */

/** Cuánto vale la respuesta del nativo para la página (el nativo no repite el pedido antes de 45 s). */
export const NATIVE_LIVE_STATUS_MAX_AGE_MS = 60 * 1000;
/**
 * Margen después del fin de la fiesta antes de la puesta al día: el cierre del sync en vivo (fin + 2 h,
 * ports.DanceSyncGraceAfterEnd) más 5 min. El backend tampoco acepta una puesta al día antes de fin + 2 h.
 */
export const CATCH_UP_DELAY_MS = (2 * 60 + 5) * 60 * 1000;
/** Hasta cuándo después del fin (ports.DanceCatchUpMaxAge; CMPedometer guarda 7 días). */
export const CATCH_UP_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** No se vuelve a preguntar al backend antes de esto si la última vez no quedó todo mandado. */
export const CATCH_UP_RETRY_MS = 10 * 60 * 1000;

export interface NativeFix {
  lat: number;
  lng: number;
  accuracy: number;
  at: number;
}

/** Lo que guarda el nativo después de su live-status (RootSession.getLastLiveStatus). */
export interface NativeLiveStatusRecord<S = unknown> {
  status?: S;
  /** ms epoch en que llegó la respuesta. */
  at?: number;
  userId?: string;
  fix?: NativeFix;
  /** La última fiesta con llegada registrada por el nativo (también la que subió sin conexión). */
  arrival?: { userId?: string; eventId?: string; endMs?: number };
  /** Las puestas al día pendientes que trajo el bootstrap (no viene con un backend sin bootstrap). */
  catchUp?: unknown;
}

function isPendingCatchUp(value: unknown): value is PendingCatchUp {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.eventId === "string" && typeof v.countFrom === "string" && typeof v.endsAt === "string"
    && typeof v.steps === "number" && Number.isFinite(v.steps);
}

/**
 * Las puestas al día pendientes que trajo el bootstrap del nativo, si la respuesta es de esta cuenta y reciente (así
 * la página no pide `GET /v1/dance/catch-up`). null si no sirve: la página la pide como siempre.
 */
export function nativeCatchUps(
  record: NativeLiveStatusRecord | null | undefined,
  input: { userId: string; now: number; maxAgeMs?: number },
): PendingCatchUp[] | null {
  if (!record || !Array.isArray(record.catchUp) || record.userId !== input.userId) return null;
  if (typeof record.at !== "number" || !Number.isFinite(record.at)) return null;
  const age = input.now - record.at;
  if (age < 0 || age > (input.maxAgeMs ?? NATIVE_LIVE_STATUS_MAX_AGE_MS)) return null;
  return record.catchUp.filter(isPendingCatchUp);
}

/** La llegada que vio el nativo, si es de esta cuenta: sirve para arrancar el hint de la puesta al día. */
export function nativeArrival(
  record: NativeLiveStatusRecord | null | undefined,
  userId: string,
): { eventId: string; endMs: number } | null {
  const a = record?.arrival;
  if (!a || a.userId !== userId || typeof a.eventId !== "string" || typeof a.endMs !== "number" || !Number.isFinite(a.endMs)) {
    return null;
  }
  return { eventId: a.eventId, endMs: a.endMs };
}

function isFix(value: unknown): value is NativeFix {
  if (!value || typeof value !== "object") return false;
  const f = value as Record<string, unknown>;
  return [f.lat, f.lng, f.accuracy, f.at].every((n) => typeof n === "number" && Number.isFinite(n));
}

/**
 * La respuesta del nativo si sirve para la página: de esta cuenta, reciente y que no se haya usado ya (`usedAt` es el
 * `at` de la última que se usó). Si no, null y la página pide live-status como siempre.
 */
export function pickNativeLiveStatus<S>(
  record: NativeLiveStatusRecord<S> | null | undefined,
  input: { userId: string; now: number; usedAt?: number | null; maxAgeMs?: number },
): { status: S; fix: NativeFix | null; at: number } | null {
  if (!record || record.status == null || typeof record.at !== "number" || !Number.isFinite(record.at)) return null;
  if (record.userId !== input.userId) return null;
  if (input.usedAt != null && record.at <= input.usedAt) return null;
  const age = input.now - record.at;
  if (age < 0 || age > (input.maxAgeMs ?? NATIVE_LIVE_STATUS_MAX_AGE_MS)) return null;
  return { status: record.status, fix: isFix(record.fix) ? record.fix : null, at: record.at };
}

/** Precisión máxima (m) de una lectura del nativo para creerle un "no estás ahí" (RootNativeLiveStatus.maxAccuracyMeters). */
const NATIVE_FIX_MAX_ACCURACY_M = 250;

/**
 * La respuesta del nativo que llega mientras la página espera su GPS: ¿alcanza para no pedir otro live-status? Si te da
 * en el lugar, sí. Un "no estás" vale solo con una ubicación de ahora y precisa: sin GPS a los 6 s el nativo pregunta sin
 * ubicación (o con una de hasta 2 min), y cortar ahí la lectura de la página (hasta 10 s) dejaría sin registrar la llegada.
 */
export function settlesPageCheck(answer: { status: { isAtVenue?: boolean }; fix: NativeFix | null }, now: number): boolean {
  if (answer.status.isAtVenue === true) return true;
  return answer.fix != null && answer.fix.accuracy <= NATIVE_FIX_MAX_ACCURACY_M && now - answer.fix.at <= NATIVE_LIVE_STATUS_MAX_AGE_MS;
}

/** Recuerda que hubo una fiesta con llegada: hasta 7 días después del fin vale la pena preguntar por la puesta al día. */
export interface CatchUpHint {
  userId: string;
  eventId: string;
  endMs: number;
  /** La primera vez que la app te vio afuera después de haber llegado: hasta ahí se cuentan los pasos. */
  leftAt?: number | null;
  lastAttemptAt?: number | null;
  /** Fiestas ya puestas al día (o que no tenían nada que mandar). */
  done: string[];
}

/**
 * El hint actualizado con un live-status que trae tu llegada a `eventId`. `left`: una ubicación fresca te pone claramente
 * afuera (hasLeftVenue). Ni adentro ni afuera (sin GPS): la salida queda como estaba.
 */
export function updateCatchUpHint(
  hint: CatchUpHint | null,
  input: { userId: string; eventId: string; endMs: number; atVenue: boolean; left: boolean; now: number },
): CatchUpHint {
  const same = hint && hint.eventId === input.eventId && hint.userId === input.userId;
  const base: CatchUpHint = same
    ? { ...hint }
    : { userId: input.userId, eventId: input.eventId, endMs: input.endMs, leftAt: null, lastAttemptAt: null, done: [] };
  base.endMs = input.endMs;
  if (input.atVenue) base.leftAt = null;
  else if (input.left && base.leftAt == null) base.leftAt = input.now;
  return base;
}

/** true si toca preguntar al backend por la puesta al día. */
export function shouldCheckCatchUp(hint: CatchUpHint | null, input: { userId: string; now: number }): boolean {
  if (!hint || hint.userId !== input.userId || !Number.isFinite(hint.endMs)) return false;
  if (input.now <= hint.endMs + CATCH_UP_DELAY_MS) return false;
  if (input.now > hint.endMs + CATCH_UP_MAX_AGE_MS) return false;
  if (hint.lastAttemptAt != null && input.now - hint.lastAttemptAt < CATCH_UP_RETRY_MS) return false;
  return true;
}

/** true si el hint ya no sirve (vencido o de otra cuenta) y se puede borrar. */
export function isCatchUpHintExpired(hint: CatchUpHint | null, input: { userId: string; now: number }): boolean {
  return !hint || hint.userId !== input.userId || input.now > hint.endMs + CATCH_UP_MAX_AGE_MS;
}

/** Una fiesta de `GET /v1/dance/catch-up`. */
export interface PendingCatchUp {
  eventId: string;
  title?: string;
  countFrom: string;
  endsAt: string;
  steps: number;
}

export interface CatchUpQuery {
  eventId: string;
  fromMs: number;
  toMs: number;
  serverSteps: number;
}

/** Qué rangos del sensor leer: las fiestas cerradas al sync en vivo (CATCH_UP_DELAY_MS) que todavía no se pusieron al día. */
export function planPostEventCatchUp(items: PendingCatchUp[], hint: CatchUpHint, now: number): CatchUpQuery[] {
  const plan: CatchUpQuery[] = [];
  for (const item of items) {
    if (!item || typeof item.eventId !== "string" || hint.done.includes(item.eventId)) continue;
    const fromMs = Date.parse(item.countFrom);
    let toMs = Date.parse(item.endsAt);
    if (Number.isNaN(fromMs) || Number.isNaN(toMs)) continue;
    if (now <= toMs + CATCH_UP_DELAY_MS || now > toMs + CATCH_UP_MAX_AGE_MS) continue;
    if (item.eventId === hint.eventId && hint.leftAt != null && hint.leftAt > fromMs) toMs = Math.min(toMs, hint.leftAt);
    if (toMs <= fromMs) continue;
    plan.push({ eventId: item.eventId, fromMs, toMs, serverSteps: Math.max(0, Math.round(Number(item.steps) || 0)) });
  }
  return plan;
}
