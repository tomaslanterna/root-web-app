import type { AppNotification } from "@/types/notifications";

/**
 * Notificaciones de chat agrupadas por conversación, como Instagram/WhatsApp: una sola fila por chat,
 * en el lugar del mensaje más nuevo, con cuántos mensajes sin leer junta.
 *
 * El backend ya manda una fila por chat (migración 00008, `data.count`). Esto cubre al backend viejo
 * (una fila por mensaje) y las filas de antes de la migración: así 500 mensajes de una crew nunca
 * tapan el resto.
 */
export interface NotificationGroup {
  /** La notificación más nueva del grupo: es la que se muestra. */
  item: AppNotification;
  /** Ids de todas las filas que junta (para marcarlas leídas juntas con un backend viejo). */
  ids: string[];
  /** Mensajes sin leer del grupo (0 si está leído). */
  unread: number;
  /** Sin leer: si alguna fila del grupo lo está. */
  isUnread: boolean;
}

function chatKey(item: AppNotification): string | null {
  if (item.type !== "chat.message") return null;
  const chatId = item.data?.chat_id;
  return typeof chatId === "string" && chatId ? `chat:${chatId}` : null;
}

function backendCount(item: AppNotification): number {
  const count = Number.parseInt(item.data?.count ?? "", 10);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

/** Agrupa manteniendo el orden: cada grupo queda donde está su notificación más nueva (la lista viene de más nueva a más vieja). */
export function groupNotifications(items: AppNotification[]): NotificationGroup[] {
  const groups: NotificationGroup[] = [];
  const byKey = new Map<string, NotificationGroup>();
  for (const item of items) {
    const key = chatKey(item);
    const unread = item.readAt ? 0 : backendCount(item);
    const existing = key ? byKey.get(key) : undefined;
    if (existing) {
      existing.ids.push(item.id);
      existing.unread += unread;
      existing.isUnread = existing.isUnread || !item.readAt;
      continue;
    }
    const group: NotificationGroup = { item, ids: [item.id], unread, isUnread: !item.readAt };
    groups.push(group);
    if (key) byKey.set(key, group);
  }
  return groups;
}

/** Texto del contador de un chat agrupado ("3 mensajes nuevos"); null si no hace falta. */
export function groupCountLabel(group: NotificationGroup): string | null {
  if (group.item.type !== "chat.message" || group.unread < 2) return null;
  return `${group.unread > 99 ? "99+" : group.unread} mensajes nuevos`;
}
