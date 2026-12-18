/**
 * Link de la ticketera al que lleva "Ir a la ticketera" en la hoja de un RRPP del evento.
 *
 * Hoy el backend no guarda un link propio por RRPP (`event_rrpps` solo tiene evento, usuario y posición), así que se usa
 * el de entradas del evento (`ticketUrl`). Si algún día `rrpps[].ticketUrl` llega con el link con el código del RRPP,
 * ese manda. Solo http(s): cualquier otra cosa no se abre.
 */
export function rrppTicketUrl(
  rrppUrl: string | null | undefined,
  eventUrl: string | null | undefined,
): { url: string; own: boolean } | null {
  const own = httpUrl(rrppUrl);
  if (own) return { url: own, own: true };
  const event = httpUrl(eventUrl);
  return event ? { url: event, own: false } : null;
}

function httpUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? trimmed : null;
  } catch {
    return null;
  }
}
