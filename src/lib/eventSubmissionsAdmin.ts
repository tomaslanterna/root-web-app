/**
 * Revisión de los eventos que manda la gente (`/settings/event-submissions`). Solo ADMIN: el backend responde 403 al
 * resto. Lógica pura, sin imports: tests en `eventSubmissionsAdmin.test.mjs`.
 */

/** Igual que `SubmissionReasonMax` del backend. El motivo lo ve quien mandó el evento. */
export const REJECT_REASON_MAX = 280;

export function canReviewEventSubmissions(user: { role?: string | null } | null | undefined): boolean {
  return (user?.role ?? "").trim().toUpperCase() === "ADMIN";
}

export function isValidRejectReason(reason: string): boolean {
  const length = Array.from(reason.trim()).length;
  return length >= 1 && length <= REJECT_REASON_MAX;
}

/** La fecha del evento ya pasó: publicarlo no lo mostraría en Eventos. */
export function submissionIsPast(startsAt: string, now = Date.now()): boolean {
  const time = Date.parse(startsAt);
  return !Number.isNaN(time) && time < now;
}

/**
 * Link para escribirle a quien lo mandó. El contacto es texto libre ("Mail, WhatsApp o Instagram"): si no se reconoce
 * con seguridad devuelve null y se muestra solo el texto.
 */
export function contactHref(contact: string): string | null {
  const text = contact.trim();
  if (/^[^\s@<>?&]+@[^\s@<>?&]+\.[^\s@<>?&]+$/.test(text)) return `mailto:${text}`;
  const handle = /^@([A-Za-z0-9._]{1,30})$/.exec(text);
  if (handle) return `https://www.instagram.com/${handle[1]}/`;
  if (/^\+?[\d\s().-]+$/.test(text)) {
    const digits = text.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15) return `tel:${text.startsWith("+") ? "+" : ""}${digits}`;
  }
  return null;
}
