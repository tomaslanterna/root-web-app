/**
 * Lo que el home ya sabe de un evento, para que el detalle abra al instante.
 *
 * El listado (`GET /v1/events`) trae casi todo lo que muestra el detalle: al tocar una tarjeta se guarda ese evento
 * como vista previa y se pide el detalle completo en ese mismo momento, sin esperar a que llegue la pantalla nueva.
 * El detalle arranca con la vista previa y se completa con la respuesta (artistas, afters, crews temporales, RRPPs).
 */

export interface EventRef {
  id: string;
  slug?: string | null;
}

/** Una vista previa sirve un rato: después el detalle vuelve a esperar al backend (cupos, "van", entradas). */
export const PREVIEW_MAX_AGE_MS = 10 * 60_000;
/** Un pedido hecho al tocar la tarjeta se usa solo si el detalle lo toma enseguida. */
export const REQUEST_MAX_AGE_MS = 20_000;

interface Entry<T> {
  value: T;
  at: number;
}

const previews = new Map<string, Entry<unknown>>();
const requests = new Map<string, Entry<Promise<unknown>>>();

function keysFor(event: EventRef): string[] {
  const keys = [event.id.toLowerCase()];
  if (event.slug) keys.push(event.slug.toLowerCase());
  return keys;
}

function fresh<T>(map: Map<string, Entry<T>>, idOrSlug: string, maxAge: number, now: number): Entry<T> | null {
  const entry = map.get(idOrSlug.toLowerCase());
  if (!entry) return null;
  if (now - entry.at > maxAge) {
    map.delete(idOrSlug.toLowerCase());
    return null;
  }
  return entry;
}

export function rememberEventPreview<E extends EventRef>(event: E, now = Date.now()): void {
  if (!event?.id) return;
  for (const key of keysFor(event)) previews.set(key, { value: event, at: now });
}

/** El evento del listado para lo que viene en la URL (UUID o slug), si se tocó hace poco. */
export function eventPreview<E>(idOrSlug: string, now = Date.now()): E | null {
  return (fresh(previews, idOrSlug, PREVIEW_MAX_AGE_MS, now)?.value as E | undefined) ?? null;
}

/** true si ya hay un pedido del detalle en curso (o recién terminado) para ese evento. */
export function hasEventRequest(idOrSlug: string, now = Date.now()): boolean {
  return fresh(requests, idOrSlug, REQUEST_MAX_AGE_MS, now) != null;
}

export function holdEventRequest<T>(event: EventRef, request: Promise<T>, now = Date.now()): void {
  const entry = { value: request as Promise<unknown>, at: now };
  const keys = keysFor(event);
  for (const key of keys) requests.set(key, entry);
  // Si falla, que el detalle lo vuelva a pedir por su cuenta.
  request.catch(() => {
    for (const key of keys) if (requests.get(key) === entry) requests.delete(key);
  });
}

/** El pedido hecho al tocar la tarjeta, una sola vez: el siguiente que entre al evento pide uno nuevo. */
export function takeEventRequest<T>(idOrSlug: string, now = Date.now()): Promise<T> | null {
  const entry = fresh(requests, idOrSlug, REQUEST_MAX_AGE_MS, now);
  if (!entry) return null;
  for (const [key, value] of requests) if (value === entry) requests.delete(key);
  return entry.value as Promise<T>;
}
