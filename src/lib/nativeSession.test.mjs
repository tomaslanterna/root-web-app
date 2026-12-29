import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const compile = (file) =>
  ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

const AT = Date.parse("2026-12-29T03:00:00Z");
/** El módulo con un RootSession simulado; `clock.now` es la hora del teléfono. */
function setup({ plugin = true } = {}) {
  const clock = { now: AT };
  const state = { record: {}, listeners: new Set(), removed: 0 };
  const RootSession = {
    getLastLiveStatus: async () => state.record,
    addListener: async (_event, listener) => {
      state.listeners.add(listener);
      return { remove: async () => { state.listeners.delete(listener); state.removed += 1; } };
    },
  };
  const context = { Date: { now: () => clock.now }, window: {} };
  const pure = {};
  vm.runInNewContext(compile("./nativeLiveStatus.ts"), { ...context, exports: pure });
  const session = {};
  vm.runInNewContext(compile("./nativeSession.ts"), {
    ...context,
    exports: session,
    require: (id) =>
      id === "@capacitor/core"
        ? { Capacitor: { isNativePlatform: () => plugin, isPluginAvailable: () => plugin }, registerPlugin: () => RootSession }
        : pure,
  });
  /** El nativo guarda su respuesta y avisa, como RootNativeSession.swift. */
  const answers = (over = {}) => {
    const fix = { lat: -34.9, lng: -56.1, accuracy: 20, at: clock.now };
    state.record = { status: { isLive: true, isAtVenue: true, event: { id: "ev" } }, at: clock.now, userId: "u1", fix, ...over };
    for (const listener of [...state.listeners]) listener(state.record);
  };
  return { session, clock, state, answers };
}
/** La respuesta que ya llegó, o "nada" si sigue esperando. */
const settled = (promise) => Promise.race([promise, new Promise((r) => setTimeout(() => r("nada"), 5))]);

test("la respuesta del nativo que llega mientras se espera el GPS se usa, y una sola vez", async () => {
  const { session, answers, state } = setup();
  const waiting = session.listenNativeLiveStatus("u1");
  assert.equal(await session.takeNativeLiveStatus("u1"), null);
  answers();
  assert.equal((await settled(waiting.answer)).status.isAtVenue, true);
  waiting.stop();
  assert.equal(await session.takeNativeLiveStatus("u1"), null, "ya se usó");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(state.listeners.size, 0);
});

test("si dos chequeos esperan a la vez, la usa uno solo", async () => {
  const { session, answers } = setup();
  const [a, b] = [session.listenNativeLiveStatus("u1"), session.listenNativeLiveStatus("u1")];
  answers();
  assert.notEqual(await settled(a.answer), "nada");
  assert.equal(await settled(b.answer), "nada");
});

test("una respuesta tardía del nativo no pisa a una más nueva de la página", async () => {
  const { session, clock, answers } = setup();
  const waiting = session.listenNativeLiveStatus("u1");
  waiting.stop(); // el GPS de la página llegó antes
  answers();
  assert.equal(await settled(waiting.answer), "nada");
  clock.now += 1000;
  session.noteOwnLiveStatus(clock.now);
  assert.equal(await session.takeNativeLiveStatus("u1"), null, "la guardada es anterior a la de la página");
  clock.now += 1000;
  answers();
  assert.notEqual(await session.takeNativeLiveStatus("u1"), null, "una posterior sí");
});

test("no se usa la de otra cuenta ni la que preguntó sin ubicación", async () => {
  const { session, answers } = setup();
  const waiting = session.listenNativeLiveStatus("u1");
  answers({ userId: "u2" });
  answers({ status: { isLive: true, isAtVenue: false, event: { id: "ev" } }, fix: undefined });
  assert.equal(await settled(waiting.answer), "nada");
  waiting.stop();
});

test("en la web o en un build sin el plugin no pasa nada", async () => {
  const { session, state } = setup({ plugin: false });
  const waiting = session.listenNativeLiveStatus("u1");
  assert.equal(await settled(waiting.answer), "nada");
  waiting.stop();
  assert.equal(state.listeners.size, 0);
  assert.equal(await session.takeNativeLiveStatus("u1"), null);
});
