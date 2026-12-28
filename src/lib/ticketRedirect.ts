/**
 * Salida a la ticketera por root: `/r/<evento>` cuenta el clic y redirige al link de entradas. A dónde ir lo decide
 * siempre el servidor a partir de los datos del evento: la URL nunca viaja en el link, así `/r` no sirve para mandar
 * gente a otro sitio. Lo usan `src/app/r/[eventId]/route.ts` (servidor) y `openTicketera` (la app).
 *
 * - `?rp=<alias o id>`: RRPP al que se le cuenta el clic; si es oficial del evento y cargó su link, va a ese.
 * - `&to=evento`: va al link general aunque el RRPP tenga uno propio (el botón oficial del evento).
 */
export function ticketExitPath(eventId: string, { rp, eventLink = false }: { rp?: string; eventLink?: boolean } = {}): string {
  const query = new URLSearchParams();
  if (rp) {
    query.set("rp", rp);
    if (eventLink) query.set("to", "evento");
  }
  const search = query.toString();
  return `/r/${encodeURIComponent(eventId)}${search ? `?${search}` : ""}`;
}

/** No son clics de una persona: vistas previas de links (WhatsApp, iMessage), buscadores y precargas del navegador. */
export function isAutomatedVisit(headers: Headers): boolean {
  if (/prefetch|preview/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`)) return true;
  return /bot\b|crawl|spider|facebookexternalhit|facebot|whatsapp\/|skypeuripreview|headless/i.test(headers.get("user-agent") ?? "");
}

function webUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

interface EventLinks {
  ticketUrl?: string | null;
  rrpps?: { userId: string; username: string; ticketUrl?: string | null }[] | null;
}

/** El mismo criterio que el backend (`ticket_click_service.go`), con los datos del detalle del evento. */
export function pickTicketUrl(event: EventLinks, rp: string | null, eventLink: boolean): string | null {
  const alias = rp?.trim().replace(/^@/, "").toLowerCase();
  const rrpp = alias ? event.rrpps?.find((r) => r.userId.toLowerCase() === alias || r.username.toLowerCase() === alias) : undefined;
  const general = webUrl(event.ticketUrl);
  const own = webUrl(rrpp?.ticketUrl);
  return eventLink ? (general ?? own) : (own ?? general);
}

interface ResolveOptions {
  backend: string;
  eventId: string;
  rp: string | null;
  eventLink: boolean;
  fetcher?: typeof fetch;
}

/**
 * El link de la ticketera, contando el clic. Si no se pudo contar (backend sin ese endpoint, caído o lento), lo saca del
 * detalle del evento: contar nunca frena la compra. null si el evento no tiene link.
 */
export async function resolveTicketUrl({ backend, eventId, rp, eventLink, fetcher = fetch }: ResolveOptions): Promise<string | null> {
  const eventUrl = `${backend.replace(/\/$/, "")}/v1/events/${encodeURIComponent(eventId)}`;
  try {
    const response = await fetcher(`${eventUrl}/ticket-clicks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(rp ? { rp } : {}), ...(eventLink ? { eventLink } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const url = webUrl(((await response.json()) as { url?: unknown }).url);
      if (url) return url;
    }
  } catch {
    // Sigue con el detalle del evento.
  }
  try {
    const response = await fetcher(eventUrl, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return response.ok ? pickTicketUrl((await response.json()) as EventLinks, rp, eventLink) : null;
  } catch {
    return null;
  }
}
