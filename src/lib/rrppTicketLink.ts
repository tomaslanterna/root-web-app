import type { RrppAssignedEvent, RrppEventTicketLinks } from "@/types/rrpp";

/**
 * Link de entradas propio de un RRPP para un evento (Ajustes → "Mis links de entradas"). Valida lo mismo que el
 * backend (`domain.NormalizeRRPPTicketURL`): si cambia uno, cambiar el otro. El backend igual decide y devuelve el
 * link normalizado.
 */

export const RRPP_TICKET_URL_MAX_LENGTH = 2048;

export type RrppTicketLinkCheck = { ok: true; url: string } | { ok: false; message: string };

const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// Espacios (también los de Unicode que el backend rechaza) y caracteres de control.
const FORBIDDEN_CHARS = /[\u0000-\u0020\u007f\u0085\u00a0\u2028\u2029]/;

export function checkRrppTicketLink(raw: string | null | undefined): RrppTicketLinkCheck {
  const value = (raw ?? "").trim();
  if (!value) return { ok: false, message: "Pegá el link de tus entradas" };
  if (value.length > RRPP_TICKET_URL_MAX_LENGTH) return { ok: false, message: "El link es demasiado largo" };
  if (FORBIDDEN_CHARS.test(value)) return { ok: false, message: "El link no puede tener espacios" };
  if (!value.toLowerCase().startsWith("https://")) {
    return { ok: false, message: "El link tiene que empezar con https://" };
  }
  // La autoridad (lo que va entre "//" y la primera "/", "?" o "#") se mira a mano: URL acepta cosas que el backend no.
  const authority = value.slice("https://".length).split(/[/?#]/, 1)[0];
  if (authority.includes("@")) return { ok: false, message: "El link no puede llevar usuario ni contraseña" };
  const host = authority.replace(/:\d*$/, "").toLowerCase();
  if (!HOST_PATTERN.test(host)) return { ok: false, message: "El link no es válido" };
  try {
    new URL(value);
  } catch {
    return { ok: false, message: "El link no es válido" };
  }
  return { ok: true, url: value };
}

/** Lo que dice la fila de un evento: si usa el link propio, el del evento o ninguno. */
export function rrppTicketLinkSummary(own: string | null | undefined, eventUrl: string | null | undefined): string {
  if (own?.trim()) return "Usa tu link";
  if (eventUrl?.trim()) return "Usa el link general del evento";
  return "Sin link: no se muestra “Ir a la ticketera”";
}

/** Dominio para mostrar ("redtickets.uy"), sin "www.". */
export function linkHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Clave de un link (evento + RRPP) para "guardando" y errores. "me" es el propio RRPP. */
export function ticketLinkKey(eventId: string, userId: string): string {
  return `${eventId}:${userId}`;
}

/** Mis eventos como RRPP, en la misma forma que el listado de ADMIN: un solo RRPP por evento, "me". */
export function mineAsEventLinks(events: RrppAssignedEvent[]): RrppEventTicketLinks[] {
  return events.map(({ ticketUrl, ...event }) => ({
    ...event,
    rrpps: [{ userId: "me", name: "", username: "", ticketUrl: ticketUrl ?? null }],
  }));
}

/** Cambia el link de un RRPP en un evento, sin tocar el resto (misma referencia si no hay cambios). */
export function withTicketLink(
  events: RrppEventTicketLinks[],
  eventId: string,
  userId: string,
  ticketUrl: string | null,
): RrppEventTicketLinks[] {
  let changed = false;
  const next = events.map((event) => {
    if (event.eventId !== eventId) return event;
    const rrpps = event.rrpps.map((rrpp) => {
      if (rrpp.userId !== userId || (rrpp.ticketUrl ?? null) === ticketUrl) return rrpp;
      changed = true;
      return { ...rrpp, ticketUrl };
    });
    return changed ? { ...event, rrpps } : event;
  });
  return changed ? next : events;
}

/** Cuántos RRPP ya cargaron su link en el evento ("2 de 3 con link"). */
export function ticketLinksCount(event: RrppEventTicketLinks): { withLink: number; total: number } {
  return { withLink: event.rrpps.filter((rrpp) => rrpp.ticketUrl?.trim()).length, total: event.rrpps.length };
}
