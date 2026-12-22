import { track } from "@vercel/analytics";

/** Quién mandó a la persona a la ticketera: el botón oficial del evento o un RRPP. */
export type TicketExitOrigin = "ticketera" | `rrpp:${string}`;

interface TicketExit {
  url: string;
  eventId: string;
  origin: TicketExitOrigin;
  /** Nombre del lote, solo si el evento tiene uno solo: los lotes no se eligen en Root. */
  tier?: string;
}

/**
 * Única salida a la ticketera desde el detalle del evento: registra de dónde salió y abre el link (en la app nativa,
 * el navegador del sistema). El registro nunca frena la compra.
 *
 * Va como evento `ticket_exit` de Vercel Web Analytics, que ya usa la app. No guarda quién es la persona.
 * TODO(backend): para cobrarles o mostrarles sus clics a los RRPP hace falta guardarlo en la base
 * (`POST /v1/events/{id}/ticket-exits`); cuando exista, mandarlo también desde acá.
 */
export function openTicketera({ url, eventId, origin, tier }: TicketExit): void {
  try {
    track("ticket_exit", { event: eventId, origin, ...(tier ? { tier } : {}) });
  } catch {
    // Sin analytics igual se abre la ticketera.
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
