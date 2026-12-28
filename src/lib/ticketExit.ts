import { track } from "@vercel/analytics";
import { isActiveReferral, readStoredReferral } from "@/lib/rrppReferral";
import { ticketExitPath } from "@/lib/ticketRedirect";

/** Quién mandó a la persona a la ticketera: el botón oficial del evento o un RRPP. */
export type TicketExitOrigin = "ticketera" | `rrpp:${string}`;

interface TicketExit {
  /** El link que se muestra como disponible. Se abre por `/r/<evento>`, que lo vuelve a leer del evento. */
  url: string;
  eventId: string;
  origin: TicketExitOrigin;
  /** Nombre del lote, solo si el evento tiene uno solo: los lotes no se eligen en Root. */
  tier?: string;
}

/**
 * Única salida a la ticketera desde el detalle del evento. Abre `/r/<evento>` (en la app nativa, en el navegador del
 * sistema), que guarda el clic en el backend y redirige al link de entradas.
 *
 * Desde un RRPP va con su id. Desde el botón oficial va al link general, y si la persona entró por el link de un RRPP
 * (`?rp=`, 7 días) el clic se le cuenta a ese RRPP. No guarda quién es la persona. Además sigue saliendo el evento
 * `ticket_exit` de Vercel Web Analytics.
 */
export function openTicketera({ eventId, origin, tier }: TicketExit): void {
  try {
    track("ticket_exit", { event: eventId, origin, ...(tier ? { tier } : {}) });
  } catch {
    // Sin analytics igual se abre la ticketera.
  }
  const referral = readStoredReferral();
  const path = origin.startsWith("rrpp:")
    ? ticketExitPath(eventId, { rp: origin.slice("rrpp:".length) })
    : ticketExitPath(eventId, { rp: isActiveReferral(referral, Date.now()) ? referral.rp : undefined, eventLink: true });
  window.open(path, "_blank", "noopener,noreferrer");
}
