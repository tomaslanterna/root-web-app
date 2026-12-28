/**
 * "Compartir en las fiestas" (Buscar a la crew). Quien lo activa en una crew comparte su ubicación con ella cada vez
 * que abre la app durante una fiesta con "voy" (desde 2 h antes del inicio hasta 1 h después del fin; eso lo decide el
 * backend), sin entrar a "Buscar a la crew". Solo con la app abierta y el permiso "Cuando se usa la app" ya dado:
 * nunca se pide el permiso acá ni se usa la ubicación en segundo plano.
 *
 * Este teléfono recuerda en qué crews lo activaste (por cuenta), para que quien no lo usa no mande nada.
 */

export const AUTO_SHARE_KEY = "root.crewFinder.autoShare";
/** Cuentas que, en este teléfono, dieron el sí para todas sus crews (`PUT /v1/finder/auto-share`). */
export const AUTO_SHARE_ALL_KEY = "root.crewFinder.autoShareAll";
/** Crews donde cada cuenta aceptó "Compartir mi ubicación y buscar" en este teléfono. Reemplaza a `root.crewFinder.consent`. */
export const FINDER_CONSENT_KEY = "root.crewFinder.consentByUser";
/** Con una fiesta en la ventana (el backend la guardó en alguna crew): cada 2 min con la app abierta. */
export const AUTO_SHARE_ACTIVE_MS = 2 * 60_000;
/** Sin fiesta en la ventana: se vuelve a probar a los 10 min (o al volver a abrir la app). */
export const AUTO_SHARE_IDLE_MS = 10 * 60_000;
/** Al volver a primer plano no se manda si el último envío fue hace menos que esto. */
export const AUTO_SHARE_MIN_GAP_MS = 45_000;
/** Una lectura con más error que esto no sirve para encontrar a nadie (el backend la ignora igual). */
export const AUTO_SHARE_MAX_ACCURACY_M = 250;

type Store = Record<string, string[]>;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readStore(storage: StorageLike | null, key: string = AUTO_SHARE_KEY): Store {
  if (!storage) return {};
  try {
    const parsed = JSON.parse(storage.getItem(key) || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [user, crews] of Object.entries(parsed)) {
      if (Array.isArray(crews)) out[user] = crews.filter((c): c is string => typeof c === "string").slice(0, 50);
    }
    return out;
  } catch {
    return {};
  }
}

/** Crews donde userId activó "compartir en las fiestas" en este teléfono. */
export function autoShareCrews(storage: StorageLike | null, userId: string | null | undefined): string[] {
  if (!userId) return [];
  return readStore(storage)[userId] ?? [];
}

/** Anota (o saca) la crew. Devuelve la lista nueva. */
export function rememberAutoShare(
  storage: StorageLike | null,
  userId: string | null | undefined,
  crewId: string,
  enabled: boolean,
): string[] {
  return rememberCrew(storage, AUTO_SHARE_KEY, userId, crewId, enabled);
}

/** Anota (o saca) que userId aceptó compartir su ubicación con esa crew en este teléfono. */
export function rememberFinderConsent(
  storage: StorageLike | null,
  userId: string | null | undefined,
  crewId: string,
  accepted: boolean,
): void {
  rememberCrew(storage, FINDER_CONSENT_KEY, userId, crewId, accepted);
}

/**
 * Si al abrir "Buscar a la crew" se comparte sin volver a preguntar: solo si esa cuenta lo aceptó para esa crew, o si
 * el backend dice que tiene "Compartir en las fiestas" ahí. Antes la marca era una sola para todo el teléfono, así que
 * empezaba a mandar la ubicación de otra cuenta, o a una crew donde te sumó alguien que no seguís.
 */
export function sharesOnOpen(
  storage: StorageLike | null,
  userId: string | null | undefined,
  crewId: string,
  autoShare: boolean | undefined,
): boolean {
  if (!userId) return false;
  return autoShare === true || (readStore(storage, FINDER_CONSENT_KEY)[userId] ?? []).includes(crewId);
}

function rememberCrew(
  storage: StorageLike | null,
  key: string,
  userId: string | null | undefined,
  crewId: string,
  enabled: boolean,
): string[] {
  if (!userId || !storage) return [];
  const store = readStore(storage, key);
  const current = new Set(store[userId] ?? []);
  if (enabled) current.add(crewId);
  else current.delete(crewId);
  if (current.size) store[userId] = Array.from(current);
  else delete store[userId];
  try {
    storage.setItem(key, JSON.stringify(store));
  } catch {
    // modo privado
  }
  return store[userId] ?? [];
}

function readAllStore(storage: StorageLike | null): string[] {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(AUTO_SHARE_ALL_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((u): u is string => typeof u === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}

/** Si userId dio el sí para todas sus crews en este teléfono. */
export function autoShareAll(storage: StorageLike | null, userId: string | null | undefined): boolean {
  return !!userId && readAllStore(storage).includes(userId);
}

/** Anota (o saca) el sí para todas las crews de userId. */
export function rememberAutoShareAll(storage: StorageLike | null, userId: string | null | undefined, enabled: boolean): void {
  if (!userId || !storage) return;
  const users = new Set(readAllStore(storage));
  if (enabled) users.add(userId);
  else users.delete(userId);
  try {
    storage.setItem(AUTO_SHARE_ALL_KEY, JSON.stringify(Array.from(users)));
  } catch {
    // modo privado
  }
}

/** Si este teléfono tiene que mandar la ubicación en las fiestas: sí para todas, o alguna crew activada. */
export function shouldAutoShare(storage: StorageLike | null, userId: string | null | undefined): boolean {
  return autoShareAll(storage, userId) || autoShareCrews(storage, userId).length > 0;
}

/** Cuándo volver a mandar: más seguido si hay fiesta, poco si no; tras un error, como sin fiesta. */
export function nextAutoShareDelay(result: { crews: number } | "error" | "no-fix"): number {
  if (result === "error" || result === "no-fix") return AUTO_SHARE_IDLE_MS;
  return result.crews > 0 ? AUTO_SHARE_ACTIVE_MS : AUTO_SHARE_IDLE_MS;
}

/** Al volver a primer plano: se manda salvo que el último envío sea muy reciente. */
export function shouldSendOnResume(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= AUTO_SHARE_MIN_GAP_MS;
}
