/**
 * Por qué existe: en esta versión de Next (16.2), si el pedido de la pantalla nueva (RSC) falla al navegar, el router
 * no muestra un error: hace una navegación de documento completo (`location.assign`). Eso pasa con:
 *  - un error de red (`fetch` rechaza): típico en iOS al volver a la app después de un rato en segundo plano, cuando la
 *    primera conexión que se reusa ya está muerta ("The network connection was lost" / "Load failed");
 *  - una respuesta que no es 200 o que no es RSC (un 502/503/504 de Vercel, por ejemplo);
 *  - un deploy distinto al abierto (fuera de la ventana de Skew Protection de Vercel).
 * La recarga completa vuelve a mostrar el splash de arranque, así que se ve como si la app se reiniciara.
 *
 * Acá se envuelve `window.fetch` solo para esos pedidos (header `rsc: 1`, mismo origen) y se reintenta lo que es
 * pasajero: errores de red y 502/503/504, con dos esperas cortas. No toca la API del backend (axios usa XHR y otro
 * origen), ni las cancelaciones (AbortError) que hace el router con las precargas.
 * Si igual termina en recarga, deja anotado por qué en sessionStorage para verlo en la consola tras recargar.
 */

/** Esperas antes de cada reintento. Cortas: la persona acaba de tocar una tab. */
export const RSC_RETRY_DELAYS_MS = [300, 1000];
/** Respuestas de Vercel que suelen ser pasajeras. */
const TRANSIENT_STATUS = new Set([502, 503, 504]);
export const HARD_NAV_REASON_KEY = "root_rsc_hard_nav";
/** Una anotación vale para la recarga que viene enseguida, no para otra más tarde. */
export const HARD_NAV_REASON_MAX_AGE_MS = 15_000;

type HeadersLike = Headers | Record<string, string> | [string, string][] | undefined;

function readHeader(headers: HeadersLike, name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === "function") return (headers as Headers).get(name);
  const lower = name.toLowerCase();
  const entries = Array.isArray(headers) ? headers : Object.entries(headers);
  for (const [key, value] of entries) if (key.toLowerCase() === lower) return value;
  return null;
}

/** ¿Es un pedido de navegación del router de Next (RSC) al mismo origen? */
export function isRscRequest(url: string, init: { headers?: HeadersLike } | undefined, origin: string): boolean {
  if (readHeader(init?.headers, "rsc") !== "1") return false;
  try {
    return new URL(url, origin).origin === origin;
  } catch {
    return false;
  }
}

/** Un error de red (no una cancelación) se puede reintentar. */
export function isRetryableError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name !== "AbortError" && error instanceof TypeError;
}

export function isRetryableStatus(status: number): boolean {
  return TRANSIENT_STATUS.has(status);
}

/**
 * Por qué Next va a hacer una recarga completa con esta respuesta, o null si la va a usar. Lo mismo que mira
 * `fetchServerResponse`: status, content-type y deploy.
 */
export function hardNavigationReason(
  response: { ok: boolean; status: number; headers: { get(name: string): string | null } },
  deploymentId: string | null,
): string | null {
  if (!response.ok) return `status ${response.status}`;
  const type = response.headers.get("content-type") || "";
  if (!type.startsWith("text/x-component")) return `content-type ${type || "vacío"}`;
  const served = response.headers.get("x-nextjs-deployment-id");
  if (deploymentId && served && served !== deploymentId) return `deploy ${served} (abierto ${deploymentId})`;
  return null;
}

export interface HardNavNote {
  at: number;
  path: string;
  reason: string;
}

/** La anotación de la recarga que acaba de pasar, si es reciente. */
export function recentHardNavNote(raw: string | null, now: number): HardNavNote | null {
  if (!raw) return null;
  try {
    const note = JSON.parse(raw) as HardNavNote;
    return typeof note?.at === "number" && now - note.at >= 0 && now - note.at < HARD_NAV_REASON_MAX_AGE_MS ? note : null;
  } catch {
    return null;
  }
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface GuardEnv {
  fetch: Fetch;
  origin: string;
  note: (note: HardNavNote) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

/** Devuelve un `fetch` que reintenta los pedidos RSC pasajeros y deja todo lo demás igual. */
export function createGuardedFetch(env: GuardEnv): Fetch {
  return async function guardedFetch(input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!isRscRequest(url, init as { headers?: HeadersLike } | undefined, env.origin)) return env.fetch(input, init);

    const path = new URL(url, env.origin).pathname;
    const headers = (init as { headers?: HeadersLike } | undefined)?.headers;
    // Una precarga que falla no recarga nada (el router la ignora): solo se anotan las navegaciones.
    // El deploy abierto: Next lo manda en cada pedido RSC (con Skew Protection activa).
    const deploymentId = readHeader(headers, "x-deployment-id");
    const isPrefetch = readHeader(headers, "next-router-prefetch") !== null || readHeader(headers, "next-router-segment-prefetch") !== null;
    const remember = (reason: string) => {
      if (isPrefetch) return;
      try {
        env.note({ at: env.now(), path, reason });
      } catch {
        // sin sessionStorage: solo se pierde el diagnóstico
      }
    };

    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < RSC_RETRY_DELAYS_MS.length && !init?.signal?.aborted;
      let response: Response;
      try {
        response = await env.fetch(input, init);
      } catch (error) {
        if (canRetry && isRetryableError(error)) {
          await env.wait(RSC_RETRY_DELAYS_MS[attempt]);
          continue;
        }
        if (isRetryableError(error)) remember(`red: ${(error as Error).message}`);
        throw error;
      }
      if (canRetry && isRetryableStatus(response.status)) {
        await env.wait(RSC_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      const reason = hardNavigationReason(response, deploymentId);
      if (reason) remember(reason);
      return response;
    }
  };
}

let installed = false;

/** Envuelve `window.fetch` una sola vez y avisa en consola si la carga actual vino de una recarga forzada. */
export function installRscFetchGuard(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;

  try {
    const note = recentHardNavNote(sessionStorage.getItem(HARD_NAV_REASON_KEY), Date.now());
    sessionStorage.removeItem(HARD_NAV_REASON_KEY);
    if (note) console.warn(`[root] Recarga completa al abrir ${note.path}: ${note.reason}`);
  } catch {
    // sin sessionStorage
  }

  const original = window.fetch.bind(window);
  window.fetch = createGuardedFetch({
    fetch: original,
    origin: window.location.origin,
    note: (note) => sessionStorage.setItem(HARD_NAV_REASON_KEY, JSON.stringify(note)),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  });
}
