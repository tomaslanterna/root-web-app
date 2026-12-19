/**
 * Panel de reclamos de transferencias (W6, `/settings/transfer-disputes`). Solo ADMIN: el backend responde 403 al
 * resto (`RequireAdmin`). Lógica pura, sin imports: tests en `transferDisputesAdmin.test.mjs`.
 */

/** Igual que `TransferDisputeMaxNoteChars` del backend. El motivo es obligatorio: queda registrado y lo ven las partes. */
export const RESOLUTION_NOTE_MAX = 1000;

export type DisputeResolution = "refund" | "release";

/** Lo ve solo `users.role = ADMIN`, y nadie si las transferencias están apagadas (`NEXT_PUBLIC_TRANSFERS_ENABLED`). */
export function canReviewTransferDisputes(user: { role?: string | null } | null | undefined, mode: "off" | "admin" | "all"): boolean {
  return mode !== "off" && (user?.role ?? "").trim().toUpperCase() === "ADMIN";
}

export function isValidResolutionNote(note: string): boolean {
  const length = note.trim().length;
  return length >= 1 && length <= RESOLUTION_NOTE_MAX;
}

interface DisputeLike {
  createdAt: string;
  sellerReply?: string | null;
  sellerReplyDueAt?: string | null;
  resolution?: string | null;
  resolvedAt?: string | null;
}

/** Si quien vendió ya respondió, todavía puede o ya se le pasó el plazo (48 h). */
export type ReplyState = "replied" | "waiting" | "expired";

export function replyState(dispute: DisputeLike, now = Date.now()): ReplyState {
  if (dispute.sellerReply) return "replied";
  const due = Date.parse(dispute.sellerReplyDueAt ?? "");
  return Number.isNaN(due) || now < due ? "waiting" : "expired";
}

/**
 * Orden de la lista. Abiertos: primero los que ya se pueden resolver (respondió o venció el plazo), y entre ellos los
 * más viejos. Resueltos: los más recientes primero.
 */
export function sortDisputeCases<T extends { dispute: DisputeLike }>(cases: T[], now = Date.now()): T[] {
  const time = (iso: string | null | undefined) => {
    const t = Date.parse(iso ?? "");
    return Number.isNaN(t) ? 0 : t;
  };
  return [...cases].sort((a, b) => {
    const resolvedA = Boolean(a.dispute.resolution);
    const resolvedB = Boolean(b.dispute.resolution);
    if (resolvedA && resolvedB) return time(b.dispute.resolvedAt) - time(a.dispute.resolvedAt);
    if (resolvedA !== resolvedB) return resolvedA ? 1 : -1;
    const readyA = replyState(a.dispute, now) !== "waiting" ? 0 : 1;
    const readyB = replyState(b.dispute, now) !== "waiting" ? 0 : 1;
    if (readyA !== readyB) return readyA - readyB;
    return time(a.dispute.createdAt) - time(b.dispute.createdAt);
  });
}

export function resolutionLabel(resolution: string | null | undefined): string {
  if (resolution === "refund") return "Pago devuelto a quien compró";
  if (resolution === "release") return "Cerrado a favor de quien vendió";
  return "Abierto";
}

/** Qué pasa con cada decisión, para la confirmación. */
export function resolutionEffect(resolution: DisputeResolution): string {
  return resolution === "refund"
    ? "Mercado Pago le devuelve el total a quien compró, desde la cuenta de quien vendió. No se puede deshacer."
    : "La transfer queda completada y quien vendió se queda con la plata. No se puede deshacer.";
}

/** "a1b2c3d4": los primeros 8 caracteres de un id, para reconocer el caso sin mostrar el id entero. */
export function shortId(id: string | null | undefined): string {
  return (id ?? "").replace(/-/g, "").slice(0, 8);
}
