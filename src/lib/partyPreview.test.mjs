import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const store = new Map();
const window = {
  localStorage: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
  },
};
function load(file) {
  const exports = {};
  const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports,
    window,
    require: (id) => load(`./${id.replace("@/lib/", "")}.ts`),
  });
  return exports;
}
const p = load("./partyPreview.ts");

const at = (local) => Date.parse(`${local}-03:00`);
/** Una fiesta de 23:00 a 06:00 (la hora de la DB es la local aunque diga Z). */
const party = { id: "ev", title: "Danzeria", date: "2026-12-29T23:00:00Z", endDate: "2026-12-30T06:00:00Z" };
const during = at("2026-12-30T02:00:00");
const MIN = 60_000;
const saved = { userId: "A", event: party, steps: 1240, confirmedAt: during - 2 * MIN };

test("lo guardado se muestra durante la fiesta, con los pasos que tenía el backend", () => {
  const preview = p.usablePreview(saved, { userId: "A", now: during });
  assert.equal(preview.event.id, "ev");
  assert.equal(preview.steps, 1240);
  assert.equal(preview.confirmedAt, during - 2 * MIN);
});

test("\"En vivo\" sin verificar solo hasta 15 min después de que el backend te confirmó", () => {
  const ago = (ms) => p.usablePreview({ ...saved, confirmedAt: during - ms }, { userId: "A", now: during });
  assert.equal(p.confirmedRecently(ago(2 * MIN), during), true);
  assert.equal(p.confirmedRecently(ago(15 * MIN), during), true);
  assert.equal(p.confirmedRecently(ago(15 * MIN + 1), during), false);
  assert.equal(p.confirmedRecently(ago(60 * MIN), during), false);
  // Con la app abierta y sin red también vence.
  assert.equal(p.confirmedRecently(ago(2 * MIN), during + 14 * MIN), false);
  // Se cambió la hora del teléfono: una confirmación "del futuro" no vale.
  assert.equal(p.confirmedRecently(ago(-30 * MIN), during), false);
  assert.equal(p.confirmedRecently({ ...saved, confirmedAt: null }, during), false);
  assert.equal(p.confirmedRecently(null, during), false);
});

test("al verificar los pasos no bajan en la misma fiesta, y nunca se mezclan con los de otra", () => {
  assert.equal(p.stepsNotBelow(1200, saved, "ev"), 1240);
  assert.equal(p.stepsNotBelow(1300, saved, "ev"), 1300);
  assert.equal(p.stepsNotBelow(0, saved, "otra"), 0);
  assert.equal(p.stepsNotBelow(5, null, "ev"), 5);
  assert.equal(p.stepsNotBelow(5, { ...saved, steps: null }, "ev"), 5);
});

test("nunca lo de otra cuenta", () => {
  assert.equal(p.usablePreview(saved, { userId: "B", now: during }), null);
  assert.equal(p.usablePreview({ ...saved, userId: "" }, { userId: "", now: during }), null);
});

test("nunca una fiesta terminada: ni por su hora de fin ni, sin ella, a las 7 h del inicio", () => {
  assert.ok(p.usablePreview(saved, { userId: "A", now: at("2026-12-30T05:59:00") }));
  assert.equal(p.usablePreview(saved, { userId: "A", now: at("2026-12-30T06:01:00") }), null);
  const open = { ...saved, event: { ...party, date: "2026-12-29T22:00:00Z", endDate: null } };
  assert.ok(p.usablePreview(open, { userId: "A", now: at("2026-12-30T04:59:00") }));
  assert.equal(p.usablePreview(open, { userId: "A", now: at("2026-12-30T05:01:00") }), null);
});

test("sin haber estado ahí no hay pasos, y lo roto se ignora", () => {
  assert.equal(p.usablePreview({ ...saved, confirmedAt: null }, { userId: "A", now: during }).steps, null);
  assert.equal(p.usablePreview({ ...saved, confirmedAt: "ayer" }, { userId: "A", now: during }).confirmedAt, null);
  assert.equal(p.usablePreview({ ...saved, steps: "x" }, { userId: "A", now: during }).steps, 0);
  for (const broken of [null, "x", {}, { userId: "A" }, { userId: "A", event: { id: "ev" } }, { ...saved, event: { ...party, date: "nada" } }]) {
    assert.equal(p.usablePreview(broken, { userId: "A", now: during }), null);
  }
});

test("se guarda, se lee y se borra en el teléfono", () => {
  p.savePartyPreview(saved);
  assert.equal(p.loadPartyPreview("A", during).steps, 1240);
  assert.equal(p.loadPartyPreview("B", during), null);
  p.savePartyPreview(null);
  assert.equal(p.loadPartyPreview("A", during), null);
  store.set("root.dance.party", "{roto");
  assert.equal(p.loadPartyPreview("A", during), null);
});

test("del listado sale la primera fiesta de hoy con voy, como en el backend", () => {
  const going = (id, date, endDate) => ({ ...party, id, date, endDate, userRsvp: "going" });
  const late = going("tarde", "2026-12-29T23:30:00Z", "2026-12-30T07:00:00Z");
  const first = going("ev", party.date, party.endDate);
  const now = at("2026-12-29T18:00:00");
  assert.equal(p.goingEventToday([late, first], now).id, "ev");
  assert.equal(p.goingEventToday([late, first], during).id, "ev");
  // Ya terminó la primera: queda la otra.
  assert.equal(p.goingEventToday([late, first], at("2026-12-30T06:30:00")).id, "tarde");
  assert.equal(p.goingEventToday([late, first], at("2026-12-30T08:00:00")), null);
  // Sin "voy" no se muestra nada.
  assert.equal(p.goingEventToday([{ ...first, userRsvp: null }, { ...late, userRsvp: "not_going" }], now), null);
  assert.equal(p.goingEventToday([], now), null);
});

test("una fiesta después de medianoche entra recién 4 h antes; la de mañana, no", () => {
  const event = { ...party, date: "2026-12-30T01:00:00Z", endDate: "2026-12-30T07:00:00Z", userRsvp: "going" };
  assert.equal(p.goingEventToday([event], at("2026-12-29T20:59:00")), null);
  assert.equal(p.goingEventToday([event], at("2026-12-29T21:01:00")).id, "ev");
});
