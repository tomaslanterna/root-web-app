/* root — service worker: la app abre aunque la conexión sea mala o no haya.
 *
 * Qué hace:
 *  - /_next/static/*  (JS/CSS con hash)  → cache-first, nunca cambian.
 *  - Páginas (navegaciones)               → red primero. Si tarda más de NETWORK_TIMEOUT_MS se muestra la copia
 *                                           guardada solo si es reciente (SLOW_NETWORK_MAX_AGE_MS) y la descarga
 *                                           sigue para actualizarla; si es más vieja se espera la red. Sin red, la
 *                                           última copia de hasta PAGE_MAX_AGE_MS.
 *  - Imágenes, fuentes, íconos            → stale-while-revalidate.
 *  - API del backend, RSC, video, Range   → no se tocan (datos y sesión siempre frescos).
 *
 * La sesión vive en localStorage, así que el HTML es igual para todos los usuarios y es seguro guardarlo.
 * Para invalidar todo después de un cambio grande: subir CACHE_VERSION.
 *
 * Por qué la copia de una página no puede ser vieja: trae el build con el que se guardó. Al cambiar de tab, Next pide la
 * pantalla nueva al servidor y, si el build del servidor no coincide con el abierto, recarga la página entera. Vercel
 * sigue atendiendo builds anteriores (Skew Protection) solo por un tiempo (12 h por defecto en Pro); pasado eso, cada
 * cambio de tab con una copia vieja era una recarga, y como la descarga se cancelaba la copia nunca se actualizaba.
 */
const CACHE_VERSION = "v2";
const STATIC_CACHE = `root-static-${CACHE_VERSION}`;
const PAGES_CACHE = `root-pages-${CACHE_VERSION}`;
const ASSETS_CACHE = `root-assets-${CACHE_VERSION}`;
const KNOWN_CACHES = [STATIC_CACHE, PAGES_CACHE, ASSETS_CACHE];

/** Sin red: copias de hasta 7 días (mejor una versión vieja que la pantalla de "sin conexión"). */
const PAGE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Red lenta: solo copias que Vercel todavía puede atender con su build (ventana de Skew Protection). */
const SLOW_NETWORK_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const NETWORK_TIMEOUT_MS = 3500;
const MAX_STATIC_ENTRIES = 400;
const MAX_ASSET_ENTRIES = 200;
const MAX_PAGE_ENTRIES = 40;
const CACHED_AT = "x-sw-cached-at";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("root-") && !KNOWN_CACHES.includes(n)).map((n) => caches.delete(n)));
      await pruneExpiredPages();
      await self.clients.claim();
    })(),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

/** Copia la respuesta marcándole cuándo se guardó (para poder vencerla). */
async function stamp(response) {
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT, String(Date.now()));
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers });
}

function isFresh(response, maxAgeMs) {
  const at = Number(response.headers.get(CACHED_AT));
  return Number.isFinite(at) && at > 0 && Date.now() - at < maxAgeMs;
}

/** Borra las copias de páginas que ya no se van a servir nunca. */
async function pruneExpiredPages() {
  const cache = await caches.open(PAGES_CACHE);
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (!response || !isFresh(response, PAGE_MAX_AGE_MS)) await cache.delete(request);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    void trim(STATIC_CACHE, MAX_STATIC_ENTRIES);
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS_CACHE);
  const hit = await cache.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        await cache.put(request, response.clone());
        void trim(ASSETS_CACHE, MAX_ASSET_ENTRIES);
      }
      return response;
    })
    .catch(() => undefined);
  if (hit) return hit;
  return (await refresh) || Response.error();
}

async function pageFromCache(request, maxAgeMs) {
  const cache = await caches.open(PAGES_CACHE);
  const url = new URL(request.url);
  const hit = (await cache.match(url.pathname)) || (url.pathname === "/" ? await cache.match("/events") : undefined);
  return hit && isFresh(hit, maxAgeMs) ? hit : undefined;
}

async function savePage(key, response) {
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(key, await stamp(response));
  await trim(PAGES_CACHE, MAX_PAGE_ENTRIES);
}

const TIMED_OUT = Symbol("timeout");

async function networkFirstPage(event) {
  const { request } = event;
  const key = new URL(request.url).pathname;
  // La descarga nunca se cancela: si se muestra una copia, sigue en segundo plano y la actualiza para la próxima.
  const network = fetch(request).then((response) => {
    // Las redirecciones no se guardan (el navegador rechaza servirlas como respuesta de una navegación).
    if (response.ok && response.type === "basic" && !response.redirected) {
      event.waitUntil(savePage(key, response.clone()).catch(() => undefined));
    }
    return response;
  });
  event.waitUntil(network.then(() => undefined, () => undefined));

  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), NETWORK_TIMEOUT_MS);
  });
  try {
    const first = await Promise.race([network, slow]);
    if (first !== TIMED_OUT) return first;
    // Red lenta: una copia reciente abre al instante; una vieja traería otro build (y recargas), así que se espera.
    const recent = await pageFromCache(request, SLOW_NETWORK_MAX_AGE_MS);
    return recent || (await network);
  } catch {
    // Sin red: la última copia, aunque sea de otro build.
    const cached = await pageFromCache(request, PAGE_MAX_AGE_MS);
    return cached || Response.error(); // sin copia: la app nativa muestra su pantalla de "sin conexión"
  } finally {
    clearTimeout(timer);
  }
}

const ASSET_PATH = /^\/(brand|images)\/|^\/_next\/image|\.(?:png|jpe?g|webp|avif|gif|svg|ico|woff2?)$/i;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  // Salida a la ticketera: cuenta un clic y redirige afuera, nunca una copia.
  if (url.pathname.startsWith("/r/")) return;
  // Navegación cliente de Next (RSC): siempre a la red.
  if (url.searchParams.has("_rsc") || request.headers.has("rsc")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(event));
  } else if (ASSET_PATH.test(url.pathname + url.search) && !url.pathname.endsWith(".mp4")) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
