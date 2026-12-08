/**
 * Contador de solicitudes de seguimiento pendientes (perfil privado).
 *
 * El backend lo manda como `pendingFollowRequests` en el resumen de `GET /v1/notifications`. Un backend
 * viejo no lo manda: entonces el valor es `null` y la fila de Ajustes no muestra contador.
 *
 * El valor vive en un store chico compartido por la cuenta: Ajustes lo lee, el centro de notificaciones lo
 * actualiza al cargar y aceptar/rechazar en /settings/follow-requests lo baja al instante.
 */

export type FollowRequestCount = number | null;

/** Lee `pendingFollowRequests` de la respuesta; `null` si falta o no es un entero válido. */
export function parsePendingFollowRequests(payload: unknown): FollowRequestCount {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>).pendingFollowRequests;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Texto del contador: nada con 0 o sin dato, "99+" desde 100. */
export function followRequestBadge(count: FollowRequestCount): string | null {
  if (count === null || count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

interface Snapshot {
  userId: string | null;
  count: FollowRequestCount;
}

let snapshot: Snapshot = { userId: null, count: null };
const listeners = new Set<() => void>();

function emit(next: Snapshot) {
  if (next.userId === snapshot.userId && next.count === snapshot.count) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function subscribeFollowRequestCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** El contador de esa cuenta (`null` si todavía no se sabe o es de otra sesión). */
export function getFollowRequestCount(userId: string | null | undefined): FollowRequestCount {
  return userId && snapshot.userId === userId ? snapshot.count : null;
}

/** Guarda el valor que mandó el servidor. Un `null` (backend viejo) no pisa un número ya conocido. */
export function setFollowRequestCount(userId: string, count: FollowRequestCount) {
  if (count === null && snapshot.userId === userId) return;
  emit({ userId, count });
}

/** Aceptar o rechazar una solicitud: baja el contador sin esperar al servidor. */
export function decrementFollowRequestCount(userId: string) {
  if (snapshot.userId !== userId || snapshot.count === null) return;
  emit({ userId, count: Math.max(0, snapshot.count - 1) });
}
