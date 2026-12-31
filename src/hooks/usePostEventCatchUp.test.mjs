import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const compile = (path) =>
  ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const planning = {};
vm.runInNewContext(compile("../lib/nativeLiveStatus.ts"), { exports: planning, Math, Number, Date });

const HOUR = 60 * 60 * 1000;
const FROM = Date.parse("2026-12-30T01:00:00Z"); // 29/12 22:00 de Montevideo
const END = Date.parse("2026-12-30T09:00:00Z"); // 30/12 06:00

/** El hook con el teléfono y el backend simulados: `phone` son los pasos que se leen, `server` los guardados. */
function setup({ server = 12586, reading, native = null, endsAt = END, hint = null }) {
  const state = { hint, server, reads: [], sent: [], revision: 0, reading, submitError: null, asked: [], endsAt };
  const items = () => [{ eventId: "solomun", countFrom: new Date(FROM).toISOString(), endsAt: new Date(state.endsAt).toISOString(), steps: state.server }];
  const modules = {
    react: { useCallback: (fn) => fn, useEffect: (fn) => { fn(); }, useRef: (current) => ({ current }), useState: (value) => [value, (update) => { state.revision = update(state.revision); }] },
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true } },
    "@/hooks/useMutation": { useMutation: (fn) => ({ mutate: fn }) },
    "@/hooks/usePedometer": { readPartySteps: async (from, to) => { state.reads.push([from, to]); return state.reading; } },
    "@/lib/appVisibility": { isDocumentHidden: () => true, watchAppVisibility: (fn) => { state.open = async () => { fn(true); for (let i = 0; i < 60; i++) await Promise.resolve(); }; } },
    "@/lib/nativePermissions": { isPermissionsPromptPending: async () => false, platform: () => "ios", requestAppPermission: async (kind) => { state.asked.push(kind); } },
    "@/lib/nativeLiveStatus": planning,
    "@/lib/nativeSession": {
      loadCatchUpHint: () => state.hint, saveCatchUpHint: (value) => { state.hint = value; },
      readNativeArrival: async () => null, readNativeCatchUps: async () => (native ? items() : null),
    },
    "@/lib/venuePresence": { claimDanceMemory: () => {} },
    "@/services/presence": {
      fetchPendingCatchUps: async () => items(),
      sendDanceCatchUp: async (input) => {
        if (state.submitError) throw state.submitError;
        state.sent.push(input);
        state.server = Math.max(state.server, input.totalSteps);
        return { steps: state.server };
      },
    },
  };
  class FakeDate extends Date { static now() { return state.now; } }
  const exported = {};
  vm.runInNewContext(compile("./usePostEventCatchUp.ts"), { exports: exported, require: (name) => modules[name], Math, Date: FakeDate, console: { warn() {} } });
  const hook = exported.usePostEventCatchUp("u1");
  state.reread = hook.rereadSteps;
  state.openStats = () => hook.catchUpPending(items());
  return state;
}

test("caso Solomun: lee todo el horario de la fiesta y sube lo que falta", async () => {
  const s = setup({ native: true, reading: { sensorSteps: 15000, healthSteps: 19000 } });
  s.now = END + 10 * HOUR;
  await s.open();
  assert.deepEqual(s.reads, [[FROM, END]]);
  assert.equal(s.server, 19000);
  assert.equal(s.revision, 1, "la pantalla se entera");
  assert.deepEqual({ ...s.sent[0] }, {
    eventId: "solomun", totalSteps: 19000, from: "2026-12-30T01:00:00.000Z", to: "2026-12-30T09:00:00.000Z",
    healthSteps: 19000, sensorSteps: 15000, platform: "ios",
  });
  assert.deepEqual(s.asked, [], "sola no pide permisos");
});

test("una lectura en 0 no cierra la fiesta: el reloj sincroniza horas después y se vuelve a leer", async () => {
  const s = setup({ native: true, reading: { sensorSteps: 0, healthSteps: 0 } });
  s.now = END + 3 * HOUR;
  await s.open();
  assert.equal(s.sent.length, 1, "queda registrado que abrió la app");
  assert.equal(s.sent[0].totalSteps, 0);
  assert.equal(s.server, 12586);
  s.reading = { sensorSteps: null, healthSteps: 19000 };
  s.now += 5 * 60 * 1000;
  await s.open();
  assert.equal(s.reads.length, 1, "no antes de 10 min");
  s.now += 6 * 60 * 1000;
  await s.open();
  assert.equal(s.server, 19000);
});

test("a quien ya la tenía marcada como leída se la vuelve a leer", async () => {
  const hint = { userId: "u1", eventId: "solomun", endMs: END, leftAt: null, lastAttemptAt: null, done: ["solomun"] };
  const s = setup({ hint, reading: { sensorSteps: 0, healthSteps: 19000 } });
  s.now = END + 24 * HOUR;
  await s.open();
  assert.equal(s.server, 19000);
});

test("si el teléfono tiene menos, root queda igual; la primera lectura se informa y las demás no", async () => {
  const s = setup({ native: true, reading: { sensorSteps: 9000, healthSteps: 11000 } });
  s.now = END + 3 * HOUR;
  await s.open();
  s.now += HOUR;
  await s.open();
  assert.equal(s.reads.length, 2);
  assert.equal(s.sent.length, 1);
  assert.equal(s.server, 12586);
  assert.equal(s.revision, 0);
});

test("si falla el envío se reintenta a los 10 min, aunque ya hayan pasado las 48 h", async () => {
  const s = setup({ native: true, reading: { sensorSteps: null, healthSteps: 19000 } });
  s.now = END + 5 * 24 * HOUR;
  s.submitError = new Error("sin red");
  await s.open();
  s.submitError = null;
  s.now += 11 * 60 * 1000;
  await s.open();
  assert.equal(s.server, 19000);
});

test("sin poder leer Salud se registra una sola vez, sin inventar un 0, y se sigue intentando", async () => {
  const s = setup({ native: true, reading: { sensorSteps: null, healthSteps: null } });
  s.now = END + 3 * HOUR;
  await s.open();
  s.now += 11 * 60 * 1000;
  await s.open();
  assert.equal(s.reads.length, 2);
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].healthSteps, undefined);
  s.reading = { sensorSteps: null, healthSteps: 19000 };
  s.now += 11 * 60 * 1000;
  await s.open();
  assert.equal(s.server, 19000);
});

test("entrar a Dance Stats lee sola, aunque el teléfono no recuerde la fiesta, y no se repite", async () => {
  const s = setup({ reading: { sensorSteps: 0, healthSteps: 19000 } });
  s.now = END + 24 * HOUR;
  await s.open();
  assert.equal(s.reads.length, 0, "sin recuerdo de la fiesta no se pregunta al abrir");
  assert.equal((await s.openStats()).outcome, "updated");
  assert.equal(s.server, 19000);
  await s.openStats();
  assert.equal(s.reads.length, 1);
  assert.deepEqual(s.asked, [], "sola no pide permisos");
});

test("el botón lee en el momento, pide Salud y dice qué pasó", async () => {
  const s = setup({ native: true, reading: { sensorSteps: 0, healthSteps: 12000 } });
  s.now = END + 3 * HOUR;
  await s.open();
  assert.equal((await s.reread()).outcome, "same");
  assert.deepEqual(s.asked, ["health"]);
  s.reading = { sensorSteps: 0, healthSteps: 19000 };
  assert.deepEqual({ ...(await s.reread()) }, { outcome: "updated", gained: 19000 - 12586 });
  s.reading = { sensorSteps: 0, healthSteps: 0 };
  assert.equal((await s.reread()).outcome, "empty");
  s.reading = { sensorSteps: null, healthSteps: null };
  assert.equal((await s.reread()).outcome, "failed");
});
