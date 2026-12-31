/**
 * Lógica pura del live-status nativo y de la puesta al día después de la fiesta (sin Capacitor ni localStorage, para
 * poder testearla con node --test). El puente con el nativo está en src/lib/nativeSession.ts.
 *
 * - **live-status nativo.** Al abrir la app, el código nativo pide `GET /v1/app/bootstrap` (live-status + fiestas con
 *   "voy" de las próximas 24 h + puestas al día pendientes) por su cuenta, sin esperar a la página (con mala señal la
 *   página puede no cargar). Si su respuesta es reciente y de la misma cuenta, la página usa su live-status y su lista
 *   de puestas al día en vez de repetir los pedidos.
 * - **Puesta al día después de la fiesta.** `GET /v1/dance/catch-up` lista las fiestas terminadas hace menos de 30 días
 *   en las que estuviste; la app lee Salud y el podómetro desde el inicio de la fiesta (`countFrom`) hasta el fin (o
 *   hasta que la app te vio afuera) y manda el TOTAL con `POST /v1/dance/catch-up`. El backend guarda el mayor entre lo
 *   que tenía y ese total, así que reintentar no duplica. Una sola lectura no alcanza (el reloj sincroniza con Salud
 *   horas después, y la hora de fin se puede corregir): se repite en cada apertura durante 48 h y después una vez por
 *   día hasta los 30 días. Sale recién cuando el backend ya no acepta deltas del conteo en vivo (fin + 2 h,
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
/** Hasta cuándo después del fin (ports.DanceCatchUpMaxAge; Salud guarda más, CMPedometer solo 7 días). */
export const CATCH_UP_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Entre una lectura y otra de la misma fiesta, durante CATCH_UP_EAGER_MS después del fin o si la anterior falló. */
export const CATCH_UP_RETRY_MS = 10 * 60 * 1000;
export const CATCH_UP_EAGER_MS = 48 * 60 * 60 * 1000;
/** Pasado ese tiempo, una lectura por día. */
export const CATCH_UP_DAILY_MS = 24 * 60 * 60 * 1000;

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

/** Lo que se sabe de cada fiesta con puesta al día. */
export interface CatchUpParty {
  endMs: number;
  /** Ver CatchUpHint.leftAt: acá queda al pasar a otra fiesta. */
  leftAt?: number | null;
  /** El último horario del backend que se intentó leer: si cambia (se corrigió el fin), se lee de nuevo en el momento. */
  window?: string;
  /** Si ese horario ya se pudo leer y mandar alguna vez. */
  read?: boolean;
  /** Desde cuándo toca volver a leerla. */
  nextAt?: number;
}

/** Recuerda que hubo una fiesta con llegada: hasta 30 días después del fin vale la pena preguntar por la puesta al día. */
export interface CatchUpHint {
  userId: string;
  eventId: string;
  endMs: number;
  /** La primera vez que la app te vio afuera después de haber llegado: hasta ahí se cuentan los pasos. */
  leftAt?: number | null;
  lastAttemptAt?: number | null;
  /** Ya no se usa: antes una fiesta leída una vez no se leía más. Queda porque una copia vieja de la web lo espera. */
  done: string[];
  parties?: Record<string, CatchUpParty>;
}

export function newCatchUpHint(userId: string, eventId: string, endMs: number): CatchUpHint {
  return { userId, eventId, endMs, leftAt: null, lastAttemptAt: null, done: [], parties: {} };
}

/**
 * El hint actualizado con un live-status que trae tu llegada a `eventId`. `left`: una ubicación fresca te pone claramente
 * afuera (hasLeftVenue). Ni adentro ni afuera (sin GPS): la salida queda como estaba. Al pasar a otra fiesta se conserva
 * la salida de la anterior: si no, al releerla sumaría la vuelta a casa.
 */
export function updateCatchUpHint(
  hint: CatchUpHint | null,
  input: { userId: string; eventId: string; endMs: number; atVenue: boolean; left: boolean; now: number },
): CatchUpHint {
  const mine = hint && hint.userId === input.userId ? hint : null;
  let base: CatchUpHint;
  if (mine && mine.eventId === input.eventId) {
    base = { ...mine };
  } else {
    base = newCatchUpHint(input.userId, input.eventId, input.endMs);
    if (mine) {
      base.parties = { ...mine.parties, [mine.eventId]: { ...mine.parties?.[mine.eventId], endMs: mine.endMs, leftAt: mine.leftAt } };
      base.leftAt = mine.parties?.[input.eventId]?.leftAt ?? null;
    }
  }
  base.endMs = input.endMs;
  if (input.atVenue) base.leftAt = null;
  else if (input.left && base.leftAt == null) base.leftAt = input.now;
  return base;
}

function isCatchUpOpen(endMs: number, now: number): boolean {
  return now > endMs + CATCH_UP_DELAY_MS && now <= endMs + CATCH_UP_MAX_AGE_MS;
}

/** true si toca preguntar al backend por la puesta al día (sin la lista del nativo, que ya viene con el bootstrap). */
export function shouldCheckCatchUp(hint: CatchUpHint | null, input: { userId: string; now: number }): boolean {
  if (!hint || hint.userId !== input.userId || !Number.isFinite(hint.endMs)) return false;
  if (hint.lastAttemptAt != null && input.now - hint.lastAttemptAt < CATCH_UP_RETRY_MS) return false;
  const parties = { ...hint.parties, [hint.eventId]: { ...hint.parties?.[hint.eventId], endMs: hint.endMs } };
  return Object.values(parties).some((party) => isCatchUpOpen(party.endMs, input.now) && input.now >= (party.nextAt ?? 0));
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
  /** Fin de la fiesta (`toMs` puede ser antes, si la app te vio afuera). */
  endMs: number;
  window: string;
  /** Este horario todavía no se pudo leer y mandar: se manda aunque no supere lo guardado, para saber qué leyó el teléfono. */
  first: boolean;
  /** Primer intento con este horario: se manda aunque dé 0 o no se pueda leer, para saber que esa persona ya abrió la app. */
  changed: boolean;
}

/**
 * Qué rangos leer: las fiestas ya cerradas al sync en vivo (CATCH_UP_DELAY_MS) a las que les toca una lectura. Con `all`
 * (el botón "Volver a leer"), todas las que se pueden, sin esperar.
 */
export function planPostEventCatchUp(items: PendingCatchUp[], hint: CatchUpHint | null, now: number, all = false): CatchUpQuery[] {
  const plan: CatchUpQuery[] = [];
  for (const item of items) {
    if (!isPendingCatchUp(item)) continue;
    const fromMs = Date.parse(item.countFrom);
    const endMs = Date.parse(item.endsAt);
    if (Number.isNaN(fromMs) || Number.isNaN(endMs) || !isCatchUpOpen(endMs, now)) continue;
    const party = hint?.parties?.[item.eventId];
    const window = `${fromMs}-${endMs}`;
    const changed = party?.window !== window;
    if (!all && !changed && now < (party?.nextAt ?? 0)) continue;
    const first = changed || !party?.read;
    const leftAt = item.eventId === hint?.eventId ? hint.leftAt : party?.leftAt;
    const toMs = leftAt != null && leftAt > fromMs ? Math.min(endMs, leftAt) : endMs;
    if (toMs <= fromMs) continue;
    plan.push({ eventId: item.eventId, fromMs, toMs, endMs, window, first, changed, serverSteps: Math.max(0, Math.round(item.steps)) });
  }
  return plan;
}

/** Anota la lectura y cuándo toca la próxima. `failed`: no se pudo leer o mandar, se reintenta pronto. */
export function markCatchUpRead(hint: CatchUpHint, query: CatchUpQuery, input: { now: number; failed: boolean }): CatchUpHint {
  const { now, failed } = input;
  const wait = failed || now - query.endMs < CATCH_UP_EAGER_MS ? CATCH_UP_RETRY_MS : CATCH_UP_DAILY_MS;
  const parties: Record<string, CatchUpParty> = {};
  for (const [id, party] of Object.entries(hint.parties ?? {})) {
    if (now <= party.endMs + CATCH_UP_MAX_AGE_MS) parties[id] = party;
  }
  const previous = parties[query.eventId];
  parties[query.eventId] = {
    ...previous,
    endMs: query.endMs,
    window: query.window,
    read: !failed || (previous?.window === query.window && previous.read === true),
    nextAt: now + wait,
  };
  return { ...hint, parties };
}
