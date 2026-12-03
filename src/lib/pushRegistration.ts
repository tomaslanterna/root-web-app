/**
 * Cuándo volver a avisarle al backend del registro push. Antes, cada arranque en frío y cada `online` hacían
 * GET /v1/push/status + PUT /v1/push/devices/:id aunque nada hubiera cambiado: en un pico eran miles de requests inútiles.
 * Ahora se recuerda (en localStorage) lo último que se registró bien y se repite solo si cambió o pasó un día.
 */
export const PUSH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Último PUT exitoso: qué token quedó registrado, para qué cuenta e instalación, y cuándo. */
export interface PushRegistrationRecord {
  userId: string;
  installationId: string;
  token: string;
  at: number;
}

/** Último GET /v1/push/status con `enabled: true`. Un "no configurado" no se guarda, para no frenar un día la activación. */
export interface PushStatusRecord {
  userId: string;
  at: number;
}

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNonEmptyString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isFresh = (at: number, now: number) => at <= now && now - at < PUSH_CACHE_TTL_MS;

function parse(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parsePushRegistration(raw: string | null): PushRegistrationRecord | null {
  const value = parse(raw);
  if (!value) return null;
  const { userId, installationId, token, at } = value;
  if (!isNonEmptyString(userId) || !isNonEmptyString(installationId) || !isNonEmptyString(token) || !isFiniteNumber(at)) return null;
  return { userId, installationId, token, at };
}

export function parsePushStatus(raw: string | null): PushStatusRecord | null {
  const value = parse(raw);
  if (!value) return null;
  const { userId, at } = value;
  if (!isNonEmptyString(userId) || !isFiniteNumber(at)) return null;
  return { userId, at };
}

/** Hay que hacer el PUT si no hay registro, si cambió el token, la cuenta o la instalación, o si ya pasó un día. */
export function shouldRegisterPushDevice(
  record: PushRegistrationRecord | null,
  next: { userId: string; installationId: string; token: string },
  now: number,
): boolean {
  if (!record) return true;
  if (record.userId !== next.userId || record.installationId !== next.installationId || record.token !== next.token) return true;
  return !isFresh(record.at, now);
}

/** El último "push configurado" de esta cuenta sigue valiendo (menos de un día). */
export function isPushStatusFresh(record: PushStatusRecord | null, userId: string, now: number): boolean {
  return Boolean(record && record.userId === userId && isFresh(record.at, now));
}
