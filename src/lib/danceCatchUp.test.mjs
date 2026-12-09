import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./danceCatchUp.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
  Date,
});
const c = exported;

// Fiesta del 6/12/2026: empieza 16:00 (UY); la persona llega a las 20:51:57.
const eventStart = Date.parse("2026-12-06T16:00:00-03:00");
const arrivedAt = "2026-12-06T23:51:57Z";
const arrival = Date.parse(arrivedAt);
const min = 60_000;

test("los pasos cuentan desde la llegada, no desde el inicio de la fiesta", () => {
  assert.equal(c.countingStartMs(eventStart, arrivedAt), arrival);
  // Llegó antes de que empiece (o el backend la confirmó antes): desde el inicio.
  assert.equal(c.countingStartMs(eventStart, "2026-12-06T18:30:00Z"), eventStart);
  // Backend viejo o todavía no llegó: desde el inicio, como antes.
  for (const missing of [undefined, null, "", "no es una fecha", 42]) {
    assert.equal(c.countingStartMs(eventStart, missing), eventStart);
  }
  assert.equal(c.countingStartMs(Number.NaN, arrivedAt), arrival);
});

test("la primera vez que te ve afuera fija la salida y pide ponerse al día", () => {
  const now = arrival + 166 * min; // 23:37, cuando iOS ya había cerrado la app
  const plan = c.planCatchUp({ eventId: "party", countingStartMs: arrival, now, departure: null });
  assert.deepEqual({ ...plan.departure }, { eventId: "party", leftAt: now, synced: false });
  assert.equal(plan.shouldQuery, true);
});

test("las siguientes respetan la salida guardada: la vuelta a casa no sigue sumando", () => {
  const leftAt = arrival + 166 * min;
  const pending = { eventId: "party", leftAt, synced: false };
  const retry = c.planCatchUp({ eventId: "party", countingStartMs: arrival, now: leftAt + 90 * min, departure: pending });
  assert.equal(retry.departure.leftAt, leftAt);
  assert.equal(retry.shouldQuery, true); // el intento anterior falló: se reintenta hasta la misma hora

  const done = c.planCatchUp({
    eventId: "party",
    countingStartMs: arrival,
    now: leftAt + 90 * min,
    departure: { ...pending, synced: true },
  });
  assert.equal(done.shouldQuery, false);
});

test("una salida de otra fiesta no se usa", () => {
  const now = arrival + 30 * min;
  const plan = c.planCatchUp({
    eventId: "party",
    countingStartMs: arrival,
    now,
    departure: { eventId: "otra", leftAt: arrival - 60 * min, synced: true },
  });
  assert.deepEqual({ ...plan.departure }, { eventId: "party", leftAt: now, synced: false });
  assert.equal(plan.shouldQuery, true);
});

test("sin tiempo entre la llegada y la salida no hay nada que leer", () => {
  const plan = c.planCatchUp({ eventId: "party", countingStartMs: arrival, now: arrival, departure: null });
  assert.equal(plan.shouldQuery, false);
});

test("la puesta al día manda solo lo que le falta al backend", () => {
  assert.equal(c.catchUpDelta(18_000, 10_715), 7_285);
  assert.equal(c.catchUpDelta(10_000, 10_715), 0); // el backend ya tiene más (tope, otro sensor)
  assert.equal(c.catchUpDelta(10_715.6, 10_715), 1);
  assert.equal(c.catchUpDelta(Number.NaN, 10), 0);
  assert.equal(c.catchUpDelta(500, undefined), 500);
});
