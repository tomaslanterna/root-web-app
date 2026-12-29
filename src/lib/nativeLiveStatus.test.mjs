import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./nativeLiveStatus.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
  Date,
});
const n = exported;
// Los objetos vienen de otro contexto de vm (otros prototipos): se comparan como JSON.
const plain = (value) => JSON.parse(JSON.stringify(value));

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const now = Date.parse("2026-12-14T10:00:00Z");
const status = { isLive: true, isAtVenue: true, event: { id: "ev" } };
const fix = { lat: -34.9, lng: -56.1, accuracy: 20, at: now - 5000 };

test("la página usa el live-status del nativo si es reciente, de esta cuenta y no se usó", () => {
  const record = { status, at: now - 10_000, userId: "u1", fix };
  assert.deepEqual(plain(n.pickNativeLiveStatus(record, { userId: "u1", now })), { status, fix, at: now - 10_000 });
  assert.equal(n.pickNativeLiveStatus(record, { userId: "u2", now }), null, "otra cuenta");
  assert.equal(n.pickNativeLiveStatus({ ...record, at: now - 2 * MIN }, { userId: "u1", now }), null, "vieja");
  assert.equal(n.pickNativeLiveStatus({ ...record, at: now + 5000 }, { userId: "u1", now }), null, "del futuro");
  assert.equal(n.pickNativeLiveStatus(record, { userId: "u1", now, usedAt: now - 10_000 }), null, "ya usada");
  assert.equal(n.pickNativeLiveStatus({}, { userId: "u1", now }), null, "sin respuesta");
  assert.equal(n.pickNativeLiveStatus(null, { userId: "u1", now }), null);
  // Sin GPS válido igual sirve el estado.
  assert.equal(n.pickNativeLiveStatus({ ...record, fix: { lat: "x" } }, { userId: "u1", now }).fix, null);
});

test("mientras la página espera su GPS, la respuesta del nativo la reemplaza solo si alcanza", () => {
  assert.equal(n.settlesPageCheck({ status, fix }, now), true);
  // Te da en el lugar: vale aunque la lectura no sea la mejor.
  assert.equal(n.settlesPageCheck({ status, fix: { ...fix, accuracy: 400, at: now - 110_000 } }, now), true);
  const away = { ...status, isAtVenue: false };
  assert.equal(n.settlesPageCheck({ status: away, fix }, now), true, "afuera, con una lectura buena de ahora");
  assert.equal(n.settlesPageCheck({ status: { isLive: false }, fix }, now), true, "sin fiesta");
  // Sin GPS a los 6 s el nativo pregunta sin ubicación: "no estás" no significa nada y la página sigue con su lectura.
  assert.equal(n.settlesPageCheck({ status: away, fix: null }, now), false);
  assert.equal(n.settlesPageCheck({ status: away, fix: { ...fix, accuracy: 900 } }, now), false, "imprecisa");
  assert.equal(n.settlesPageCheck({ status: away, fix: { ...fix, at: now - 110_000 } }, now), false, "vieja");
});

test("el hint recuerda la fiesta y la primera vez que la app te vio afuera", () => {
  const endMs = now + 3 * HOUR;
  let hint = n.updateCatchUpHint(null, { userId: "u1", eventId: "ev", endMs, atVenue: true, left: false, now });
  assert.deepEqual(plain(hint), { userId: "u1", eventId: "ev", endMs, leftAt: null, lastAttemptAt: null, done: [] });
  hint = n.updateCatchUpHint(hint, { userId: "u1", eventId: "ev", endMs, atVenue: false, left: true, now: now + HOUR });
  assert.equal(hint.leftAt, now + HOUR);
  hint = n.updateCatchUpHint(hint, { userId: "u1", eventId: "ev", endMs, atVenue: false, left: true, now: now + 2 * HOUR });
  assert.equal(hint.leftAt, now + HOUR, "se queda la primera salida");
  hint = n.updateCatchUpHint(hint, { userId: "u1", eventId: "ev", endMs, atVenue: true, left: false, now: now + 2 * HOUR });
  assert.equal(hint.leftAt, null, "volviste a entrar");
  hint = n.updateCatchUpHint(hint, { userId: "u1", eventId: "ev", endMs, atVenue: false, left: false, now: now + 2 * HOUR });
  assert.equal(hint.leftAt, null, "sin GPS no se anota la salida");
  hint = n.updateCatchUpHint({ ...hint, leftAt: now }, { userId: "u1", eventId: "ev", endMs, atVenue: false, left: false, now: now + 2 * HOUR });
  assert.equal(hint.leftAt, now, "sin GPS tampoco se borra una salida ya vista");
  const other = n.updateCatchUpHint({ ...hint, done: ["ev"] }, { userId: "u1", eventId: "ev2", endMs, atVenue: true, left: false, now });
  assert.deepEqual(plain(other.done), [], "otra fiesta arranca de cero");
});

test("la puesta al día se pide cuando cerró el sync en vivo (fin + 2 h + 5 min), hasta 7 días, como mucho cada 10 min", () => {
  const hint = { userId: "u1", eventId: "ev", endMs: now - 3 * HOUR, leftAt: null, lastAttemptAt: null, done: [] };
  assert.equal(n.shouldCheckCatchUp(hint, { userId: "u1", now }), true);
  assert.equal(n.shouldCheckCatchUp({ ...hint, endMs: now - 10 * MIN }, { userId: "u1", now }), false, "recién terminó");
  // Hasta fin + 2 h el backend todavía suma deltas del conteo en vivo: un total antes de eso se contaría dos veces.
  assert.equal(n.shouldCheckCatchUp({ ...hint, endMs: now - 2 * HOUR }, { userId: "u1", now }), false, "sync en vivo abierto");
  assert.equal(n.shouldCheckCatchUp({ ...hint, endMs: now - 2 * HOUR - 6 * MIN }, { userId: "u1", now }), true, "sync cerrado");
  assert.equal(n.shouldCheckCatchUp({ ...hint, endMs: now - 8 * 24 * HOUR }, { userId: "u1", now }), false, "vencida");
  assert.equal(n.shouldCheckCatchUp({ ...hint, lastAttemptAt: now - 5 * MIN }, { userId: "u1", now }), false, "recién se intentó");
  assert.equal(n.shouldCheckCatchUp(hint, { userId: "u2", now }), false, "otra cuenta");
  assert.equal(n.isCatchUpHintExpired({ ...hint, endMs: now - 8 * 24 * HOUR }, { userId: "u1", now }), true);
  assert.equal(n.isCatchUpHintExpired(hint, { userId: "u1", now }), false);
});

test("qué rangos del sensor se leen", () => {
  const countFrom = "2026-12-14T01:00:00Z";
  const endsAt = "2026-12-14T07:00:00Z";
  const hint = { userId: "u1", eventId: "ev", endMs: Date.parse(endsAt), leftAt: null, lastAttemptAt: null, done: [] };
  const items = [
    { eventId: "ev", countFrom, endsAt, steps: 1200 },
    { eventId: "done", countFrom, endsAt, steps: 0 },
    { eventId: "recent", countFrom, endsAt: new Date(now - 10 * MIN).toISOString(), steps: 0 },
    { eventId: "sync-abierto", countFrom, endsAt: new Date(now - 2 * HOUR).toISOString(), steps: 0 },
    { eventId: "bad", countFrom: "x", endsAt, steps: 0 },
  ];
  const plan = n.planPostEventCatchUp(items, { ...hint, done: ["done"] }, now);
  assert.deepEqual(plain(plan), [{ eventId: "ev", fromMs: Date.parse(countFrom), toMs: Date.parse(endsAt), serverSteps: 1200 }]);
  // Si la app te vio afuera antes del fin, se cuenta hasta ahí (la vuelta a casa no suma).
  const left = Date.parse("2026-12-14T05:30:00Z");
  assert.equal(n.planPostEventCatchUp(items.slice(0, 1), { ...hint, leftAt: left }, now)[0].toMs, left);
  // Una salida anterior a que empezaran a contar se ignora.
  assert.equal(n.planPostEventCatchUp(items.slice(0, 1), { ...hint, leftAt: Date.parse("2026-12-14T00:30:00Z") }, now)[0].toMs, Date.parse(endsAt));
});

test("la llegada que vio el nativo arranca la puesta al día si es de esta cuenta", () => {
  const record = { arrival: { userId: "u1", eventId: "ev", endMs: now - HOUR } };
  assert.deepEqual(plain(n.nativeArrival(record, "u1")), { eventId: "ev", endMs: now - HOUR });
  assert.equal(n.nativeArrival(record, "u2"), null);
  assert.equal(n.nativeArrival({ arrival: { userId: "u1", eventId: "ev" } }, "u1"), null);
  assert.equal(n.nativeArrival(null, "u1"), null);
});

test("la página usa la lista de puestas al día del bootstrap nativo solo si es reciente y de esta cuenta", () => {
  const item = { eventId: "ev", title: "Fiesta", countFrom: "2026-12-13T02:00:00Z", endsAt: "2026-12-13T08:00:00Z", steps: 100 };
  const record = { status, at: now - 10_000, userId: "u1", catchUp: [item, { eventId: "roto" }] };
  assert.deepEqual(plain(n.nativeCatchUps(record, { userId: "u1", now })), [item], "descarta las inválidas");
  assert.equal(n.nativeCatchUps(record, { userId: "u2", now }), null, "otra cuenta");
  assert.equal(n.nativeCatchUps({ ...record, at: now - 2 * MIN }, { userId: "u1", now }), null, "vieja");
  assert.equal(n.nativeCatchUps({ status, at: now, userId: "u1" }, { userId: "u1", now }), null, "backend sin bootstrap");
  assert.deepEqual(plain(n.nativeCatchUps({ ...record, catchUp: [] }, { userId: "u1", now })), [], "lista vacía = nada pendiente");
});
