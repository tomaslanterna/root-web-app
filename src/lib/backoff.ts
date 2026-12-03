/**
 * Esperas aleatorias para no golpear al backend todos juntos (una sola instancia).
 * Si miles de teléfonos reconectan o refrescan en el mismo segundo (reinicio del servidor, inicio de una fiesta),
 * repartirlos en una ventana aleatoria evita el pico.
 */

export interface BackoffOptions {
  /** Espera de la primera reintentada antes del azar (se duplica en cada intento). */
  baseMs: number;
  /** Tope de la ventana. */
  maxMs: number;
  /** Piso: nunca reintentar antes de esto. */
  minMs: number;
}

/** Reconexión del WebSocket: ventana de 1 s que se duplica hasta 30 s, nunca menos de 500 ms. */
export const WS_RECONNECT_BACKOFF: BackoffOptions = { baseMs: 1000, maxMs: 30_000, minMs: 500 };

/**
 * "Full jitter": un valor uniforme entre 0 y min(maxMs, baseMs·2^attempt), con piso minMs.
 * A diferencia de sumar un poquito de azar a la espera exponencial, reparte de verdad a los clientes en toda la ventana.
 */
export function fullJitterDelay(
  attempt: number,
  options: BackoffOptions = WS_RECONNECT_BACKOFF,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(0, Math.min(Math.floor(attempt) || 0, 30));
  const ceiling = Math.min(options.maxMs, options.baseMs * 2 ** exponent);
  return Math.max(options.minMs, Math.floor(random() * ceiling));
}

/** Espera aleatoria uniforme en [minMs, maxMs). */
export function randomDelay(maxMs: number, random: () => number = Math.random, minMs = 0): number {
  return minMs + Math.floor(random() * Math.max(0, maxMs - minMs));
}
