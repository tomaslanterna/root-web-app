import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// public/sw.js con la red, la caché y el reloj simulados. El problema que cubren: con red lenta el SW servía una copia
// vieja de la página (de otro deploy) y cancelaba la descarga, así que la copia nunca se actualizaba. Next recarga
// la página entera al cambiar de tab cuando el build abierto no coincide con el del servidor, y se repetía.

const source = fs.readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://www.estoesroot.com";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function setup({ now = Date.UTC(2026, 11, 8, 12) } = {}) {
  const handlers = {};
  const stores = new Map(); // nombre de caché → Map(pathname → Response)
  const timers = [];
  const network = []; // pedidos pendientes: { url, resolve, reject }
  let clock = now;

  const cacheApi = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    const keyOf = (req) => new URL(typeof req === "string" ? req : req.url, ORIGIN).pathname;
    return {
      match: async (req) => store.get(keyOf(req))?.clone(),
      put: async (req, res) => void store.set(keyOf(req), res),
      delete: async (req) => store.delete(keyOf(req)),
      keys: async () => [...store.keys()].map((path) => ({ url: ORIGIN + path })),
    };
  };
  const caches = {
    open: async (name) => cacheApi(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };

  const fetch = (request, init = {}) =>
    new Promise((resolve, reject) => {
      const entry = { url: typeof request === "string" ? request : request.url, resolve, reject };
      network.push(entry);
      init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });

  const context = {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type, fn) => (handlers[type] = fn),
      skipWaiting: () => undefined,
      clients: { claim: async () => undefined },
    },
    caches,
    fetch,
    Response,
    Headers,
    URL,
    AbortController,
    DOMException,
    Promise,
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [clock]));
      }
      static now() {
        return clock;
      }
    },
    setTimeout: (fn, ms) => {
      timers.push({ fn, at: clock + ms });
      return timers.length;
    },
    clearTimeout: (id) => {
      if (timers[id - 1]) timers[id - 1].fn = null;
    },
    console,
  };
  vm.runInNewContext(source, context);

  const flush = () => new Promise((r) => setImmediate(r));
  return {
    handlers,
    stores,
    network,
    cacheVersion: source.match(/CACHE_VERSION = "([^"]+)"/)?.[1],
    pagesCache: () => [...stores.keys()].find((n) => n.startsWith("root-pages-")),
    /** Avanza el reloj y dispara los timers vencidos. */
    advance: async (ms) => {
      clock += ms;
      for (const t of timers) if (t.fn && t.at <= clock) { const fn = t.fn; t.fn = null; fn(); }
      await flush();
    },
    flush,
    /** Guarda una copia de una página con la marca de cuándo se guardó. */
    seedPage: async (path, html, ageMs) => {
      const name = `root-pages-${source.match(/CACHE_VERSION = "([^"]+)"/)[1]}`;
      const headers = new Headers({ "content-type": "text/html", "x-sw-cached-at": String(clock - ageMs) });
      await cacheApi(name).put(path, new Response(html, { headers }));
    },
    /** Navegación a una página: devuelve la promesa de la respuesta y las tareas que siguen después (waitUntil). */
    navigate: (path) => {
      const waits = [];
      let responded;
      const event = {
        request: { url: ORIGIN + path, method: "GET", mode: "navigate", headers: new Headers() },
        respondWith: (p) => (responded = p),
        waitUntil: (p) => waits.push(p),
      };
      handlers.fetch(event);
      // Como el navegador: espera también las tareas que se suman con waitUntil mientras otras siguen pendientes.
      const settle = async () => {
        let seen = -1;
        while (seen !== waits.length) {
          seen = waits.length;
          await Promise.all(waits);
          await new Promise((r) => setImmediate(r));
        }
      };
      return { response: responded, settle };
    },
  };
}

/** Respuesta de red como la de una navegación real (type "basic"). */
function page(html) {
  const res = new Response(html, { headers: { "content-type": "text/html" } });
  Object.defineProperty(res, "type", { value: "basic" });
  return res;
}

test("red lenta con copia reciente: muestra la copia y la descarga sigue y la actualiza", async () => {
  const sw = setup();
  await sw.seedPage("/events", "copia-de-hace-1h", 1 * HOUR);
  const nav = sw.navigate("/events");
  await sw.flush();
  await sw.advance(3500);
  assert.equal(await (await nav.response).text(), "copia-de-hace-1h");
  // La red contesta tarde: la copia se tiene que actualizar para la próxima apertura (antes se cancelaba).
  assert.equal(sw.network.length, 1);
  sw.network[0].resolve(page("pagina-nueva"));
  await nav.settle();
  const saved = await (await caches(sw)).match("/events");
  assert.equal(await saved.text(), "pagina-nueva");
});

test("red lenta con copia de otro ciclo de deploys (más de 12 h): espera la red en vez de abrir un build viejo", async () => {
  const sw = setup();
  await sw.seedPage("/events", "build-de-hace-2-dias", 2 * DAY);
  const nav = sw.navigate("/events");
  await sw.flush();
  await sw.advance(3500);
  let settled = false;
  void nav.response.then(() => (settled = true));
  await sw.flush();
  assert.equal(settled, false, "no tiene que contestar con la copia vieja");
  sw.network[0].resolve(page("build-actual"));
  assert.equal(await (await nav.response).text(), "build-actual");
});

test("red lenta sin copia: espera la red en vez de fallar a los 3,5 s", async () => {
  const sw = setup();
  const nav = sw.navigate("/communities");
  await sw.flush();
  await sw.advance(3500);
  sw.network[0].resolve(page("comunidades"));
  const res = await nav.response;
  assert.equal(res.type === "error", false);
  assert.equal(await res.text(), "comunidades");
});

test("sin red: abre la última copia de hasta 7 días, y más vieja no", async () => {
  const sw = setup();
  await sw.seedPage("/events", "copia-de-hace-3-dias", 3 * DAY);
  const nav = sw.navigate("/events");
  await sw.flush();
  sw.network[0].reject(new TypeError("Failed to fetch"));
  assert.equal(await (await nav.response).text(), "copia-de-hace-3-dias");

  await sw.seedPage("/match", "copia-de-hace-9-dias", 9 * DAY);
  const nav2 = sw.navigate("/match");
  await sw.flush();
  sw.network[0 + 1].reject(new TypeError("Failed to fetch"));
  assert.equal((await nav2.response).type, "error");
});

test("red rápida: devuelve la red y guarda la copia", async () => {
  const sw = setup();
  const nav = sw.navigate("/events");
  await sw.flush();
  sw.network[0].resolve(page("fresca"));
  assert.equal(await (await nav.response).text(), "fresca");
  await nav.settle();
  const saved = await (await caches(sw)).match("/events");
  assert.equal(await saved.text(), "fresca");
});

test("al activarse borra las cachés de la versión anterior y las copias vencidas", async () => {
  const sw = setup();
  assert.notEqual(sw.cacheVersion, "v1", "subir CACHE_VERSION descarta en los teléfonos las copias de builds viejos");
  sw.stores.set("root-pages-v1", new Map([["/events", new Response("viejo")]]));
  await sw.seedPage("/events/reverb", "de-hace-9-dias", 9 * DAY);
  await sw.seedPage("/events", "de-hace-1h", 1 * HOUR);
  const waits = [];
  sw.handlers.activate({ waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.equal(sw.stores.has("root-pages-v1"), false);
  const pages = sw.stores.get(sw.pagesCache());
  assert.deepEqual([...pages.keys()], ["/events"]);
});

async function caches(sw) {
  return {
    match: async (path) => sw.stores.get(sw.pagesCache())?.get(path),
  };
}

test("Vercel Web Analytics (/_vercel/insights/*) no pasa por el service worker", () => {
  const sw = setup();
  for (const request of [
    { url: ORIGIN + "/_vercel/insights/script.js", method: "GET", mode: "no-cors", headers: new Headers() },
    { url: ORIGIN + "/_vercel/insights/view", method: "POST", mode: "cors", headers: new Headers() },
  ]) {
    let responded = false;
    sw.handlers.fetch({ request, respondWith: () => (responded = true), waitUntil: () => {} });
    assert.equal(responded, false, `${request.method} ${request.url} lo tiene que atender la red, sin caché`);
  }
});
