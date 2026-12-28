/**
 * Eventos ya buscados para las tarjetas del chat, en memoria: un mismo evento se pide una sola vez aunque esté en
 * varios mensajes o el chat se vuelva a dibujar. Un evento que no existe también se recuerda (`null`); un error de red
 * no, así se prueba de nuevo la próxima vez. Las claves llevan el id de la cuenta. Tests en `chatEventCache.test.mjs`.
 */
export const CHAT_EVENT_MAX_AGE_MS = 10 * 60_000;
const MAX_ENTRIES = 200;

const entries = new Map<string, { value: unknown; at: number }>();
const pending = new Map<string, Promise<unknown>>();

/** El evento, `null` si no existe, o `undefined` si todavía no se buscó (o ya pasó un rato). */
export function readChatEvent<T>(key: string, now = Date.now()): T | null | undefined {
  const entry = entries.get(key);
  return entry && now - entry.at <= CHAT_EVENT_MAX_AGE_MS ? (entry.value as T | null) : undefined;
}

export function loadChatEvent<T>(key: string, fetcher: () => Promise<T>, isNotFound: (error: unknown) => boolean): Promise<T | null> {
  const known = readChatEvent<T>(key);
  if (known !== undefined) return Promise.resolve(known);
  const current = pending.get(key) as Promise<T | null> | undefined;
  if (current) return current;
  const request = fetcher()
    .catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    })
    .then((value) => {
      entries.delete(key);
      entries.set(key, { value, at: Date.now() });
      if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
      return value;
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
