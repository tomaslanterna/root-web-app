import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// El problema que cubren: Next 16.2 convierte un pedido RSC fallido (error de red, 5xx, otro deploy) en una carga de
// documento completo al cambiar de tab, y con el splash de arranque se veía como un reinicio de la app.

function load(file) {
  const exported = {};
  const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
    Array, Number, JSON, Object, Set, URL, TypeError, Error, Promise,
  });
  return exported;
}

const ORIGIN = "https://www.estoesroot.com";
const RSC = { headers: { rsc: "1", "next-router-state-tree": "%5B%5D", "x-deployment-id": "dpl_A" } };
const PREFETCH = { headers: { rsc: "1", "next-router-prefetch": "1" } };

const response = (status = 200, headers = { "content-type": "text/x-component" }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers(headers),
});

function setup(script) {
  const { createGuardedFetch, RSC_RETRY_DELAYS_MS } = load("./rscFetchGuard.ts");
  const calls = [];
  const waits = [];
  const notes = [];
  const steps = [...script];
  const fetch = async (input, init) => {
    calls.push({ input, init });
    const step = steps.shift();
    if (step instanceof Error) throw step;
    return step;
  };
  const guarded = createGuardedFetch({
    fetch,
    origin: ORIGIN,
    note: (note) => notes.push(note),
    wait: async (ms) => void waits.push(ms),
    now: () => 1000,
  });
  return { guarded, calls, waits, notes, RSC_RETRY_DELAYS_MS };
}

test("un error de red en la navegación se reintenta y la tab abre sin recargar", async () => {
  const ok = response();
  const { guarded, calls, waits, notes } = setup([new TypeError("Load failed"), ok]);
  const res = await guarded(`${ORIGIN}/match?_rsc=abc`, RSC);
  assert.equal(res, ok);
  assert.equal(calls.length, 2);
  assert.deepEqual(waits, [300]);
  assert.deepEqual(notes, []);
});

test("si la red sigue caída tras los reintentos, falla como antes y queda anotado el motivo", async () => {
  const { guarded, calls, waits, notes } = setup([new TypeError("Load failed"), new TypeError("Load failed"), new TypeError("Load failed")]);
  await assert.rejects(guarded(`${ORIGIN}/profile/ana?_rsc=abc`, RSC), /Load failed/);
  assert.equal(calls.length, 3);
  assert.deepEqual(waits, [300, 1000]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].path, "/profile/ana");
  assert.match(notes[0].reason, /^red: Load failed/);
});

test("502/503/504 de Vercel se reintentan; un 404 no", async () => {
  const ok = response();
  const a = setup([response(503), response(502), ok]);
  assert.equal(await a.guarded(`${ORIGIN}/communities?_rsc=x`, RSC), ok);
  assert.equal(a.calls.length, 3);

  const notFound = response(404, { "content-type": "text/html" });
  const b = setup([notFound]);
  assert.equal(await b.guarded(`${ORIGIN}/communities/nada?_rsc=x`, RSC), notFound);
  assert.equal(b.calls.length, 1);
  assert.equal(b.notes[0].reason, "status 404");
});

test("una cancelación (AbortError) no se reintenta", async () => {
  const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
  const { guarded, calls, notes } = setup([abort]);
  await assert.rejects(guarded(`${ORIGIN}/match?_rsc=x`, RSC), /aborted/);
  assert.equal(calls.length, 1);
  assert.deepEqual(notes, []);
});

test("con la señal ya cancelada no se reintenta", async () => {
  const { guarded, calls } = setup([new TypeError("Load failed")]);
  await assert.rejects(guarded(`${ORIGIN}/match?_rsc=x`, { ...RSC, signal: { aborted: true } }));
  assert.equal(calls.length, 1);
});

test("otros pedidos pasan sin tocar: API, otro origen, sin header rsc", async () => {
  const err = new TypeError("Failed to fetch");
  for (const [url, init] of [
    [`${ORIGIN}/events`, undefined],
    ["https://api.estoesroot.com/v1/events", RSC],
    [`${ORIGIN}/match`, { headers: { accept: "text/html" } }],
  ]) {
    const { guarded, calls, waits } = setup([err]);
    await assert.rejects(guarded(url, init));
    assert.equal(calls.length, 1);
    assert.deepEqual(waits, []);
  }
});

test("una precarga fallida se reintenta pero no se anota (no recarga nada)", async () => {
  const { guarded, calls, notes } = setup([new TypeError("x"), new TypeError("x"), new TypeError("x")]);
  await assert.rejects(guarded(`${ORIGIN}/match?_rsc=x`, PREFETCH));
  assert.equal(calls.length, 3);
  assert.deepEqual(notes, []);
});

test("anota cuando la respuesta no es RSC o es de otro deploy (Next va a recargar)", async () => {
  const html = setup([response(200, { "content-type": "text/html; charset=utf-8" })]);
  await html.guarded(`${ORIGIN}/match?_rsc=x`, RSC);
  assert.match(html.notes[0].reason, /^content-type text\/html/);

  const skew = setup([response(200, { "content-type": "text/x-component", "x-nextjs-deployment-id": "dpl_B" })]);
  await skew.guarded(`${ORIGIN}/match?_rsc=x`, RSC);
  assert.equal(skew.notes[0].reason, "deploy dpl_B (abierto dpl_A)");

  const same = setup([response(200, { "content-type": "text/x-component", "x-nextjs-deployment-id": "dpl_A" })]);
  await same.guarded(`${ORIGIN}/match?_rsc=x`, RSC);
  assert.deepEqual(same.notes, []);
});

test("headers como Headers, objeto o lista", () => {
  const { isRscRequest } = load("./rscFetchGuard.ts");
  assert.equal(isRscRequest(`${ORIGIN}/a`, { headers: new Headers({ RSC: "1" }) }, ORIGIN), true);
  assert.equal(isRscRequest("/a", { headers: { RSC: "1" } }, ORIGIN), true);
  assert.equal(isRscRequest("/a", { headers: [["rsc", "1"]] }, ORIGIN), true);
  assert.equal(isRscRequest("/a", { headers: { rsc: "0" } }, ORIGIN), false);
  assert.equal(isRscRequest("/a", undefined, ORIGIN), false);
});

test("la anotación solo vale para la recarga que viene enseguida", () => {
  const { recentHardNavNote, HARD_NAV_REASON_MAX_AGE_MS } = load("./rscFetchGuard.ts");
  const note = JSON.stringify({ at: 1000, path: "/match", reason: "status 503" });
  assert.equal(recentHardNavNote(note, 2000).reason, "status 503");
  assert.equal(recentHardNavNote(note, 1000 + HARD_NAV_REASON_MAX_AGE_MS), null);
  assert.equal(recentHardNavNote("no es json", 2000), null);
  assert.equal(recentHardNavNote(null, 2000), null);
});

test("splash: la primera carga de la sesión lo muestra y la marca; las siguientes no", () => {
  const { hasBootMark, setBootMark, BOOTED_INLINE_SCRIPT, BOOTED_KEY } = load("./bootSplash.ts");
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) };
  // Mirar no marca: una recarga antes de que el splash termine lo vuelve a mostrar.
  assert.equal(hasBootMark(storage), false);
  assert.equal(hasBootMark(storage), false);
  setBootMark(storage);
  assert.equal(hasBootMark(storage), true);
  assert.equal(hasBootMark(undefined), false);
  setBootMark(undefined);
  const broken = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
  assert.equal(hasBootMark(broken), false);
  setBootMark(broken);

  // El script en línea marca <html> solo si la sesión ya arrancó, y nunca rompe la página.
  const run = (sessionStorage) => {
    const attrs = new Map();
    vm.runInNewContext(BOOTED_INLINE_SCRIPT, { sessionStorage, document: { documentElement: { setAttribute: (k, v) => attrs.set(k, v) } } });
    return attrs.has("data-booted");
  };
  assert.equal(run({ getItem: () => null }), false);
  assert.equal(run({ getItem: (k) => (k === BOOTED_KEY ? "1" : null) }), true);
  assert.equal(run(undefined), false);
});
