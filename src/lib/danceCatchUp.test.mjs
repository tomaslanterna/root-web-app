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

test("la ventana de la llegada: hasta 60 min antes de la confirmación, nunca antes del inicio", () => {
  // Backend nuevo: manda countFrom (la llegada − 60 min, o el inicio de una sesión que ya existía).
  assert.deepEqual(
    { ...c.countingWindow(eventStart, arrivedAt, "2026-12-06T22:51:57Z") },
    { fromMs: arrival - 60 * min, arrivedAtMs: arrival },
  );
  // Backend de la primera versión (sin countFrom): la app calcula la misma ventana.
  assert.deepEqual({ ...c.countingWindow(eventStart, arrivedAt, undefined) }, { fromMs: arrival - 60 * min, arrivedAtMs: arrival });
  // Llegó a los 20 min de empezar: la ventana no arranca antes del inicio.
  const early = eventStart + 20 * min;
  assert.equal(c.countingWindow(eventStart, new Date(early).toISOString(), null).fromMs, eventStart);
  // Backend viejo o todavía no llegó: desde el inicio, como antes.
  for (const missing of [undefined, null, "", "no es una fecha", 42]) {
    assert.deepEqual({ ...c.countingWindow(eventStart, missing, missing) }, { fromMs: eventStart, arrivedAtMs: null });
  }
});

test("iOS cuenta desde que te bajaste del vehículo, siempre dentro de la ventana", () => {
  const window = { fromMs: arrival - 60 * min, arrivedAtMs: arrival };
  // Se bajó del Uber 25 min antes de abrir la app: cuenta desde ahí.
  assert.equal(c.pickCountingStart(window, arrival - 25 * min), arrival - 25 * min);
  // El viaje terminó antes de la ventana: la ventana entera (tope de 60 min).
  assert.equal(c.pickCountingStart(window, arrival - 3 * 60 * min), window.fromMs);
  // Seguía en el vehículo al abrir la app: desde la llegada.
  assert.equal(c.pickCountingStart(window, arrival + 5 * min), arrival);
  // Sin vehículo (llegó caminando), Android o web: la ventana entera.
  for (const none of [null, undefined, Number.NaN]) assert.equal(c.pickCountingStart(window, none), window.fromMs);
  // Sin llegada: desde el inicio.
  assert.equal(c.pickCountingStart({ fromMs: eventStart, arrivedAtMs: null }, arrival), eventStart);
});

test("la estimación guardada se reusa solo para la misma fiesta y la misma llegada", () => {
  const window = { fromMs: arrival - 60 * min, arrivedAtMs: arrival };
  const stored = { eventId: "party", arrivedAtMs: arrival, countingStartMs: arrival - 25 * min };
  assert.equal(c.reuseEstimate(stored, "party", window), arrival - 25 * min);
  assert.equal(c.reuseEstimate(stored, "otra", window), null);
  assert.equal(c.reuseEstimate({ ...stored, arrivedAtMs: arrival - min }, "party", window), null);
  assert.equal(c.reuseEstimate({ ...stored, countingStartMs: arrival - 90 * min }, "party", window), null);
  assert.equal(c.reuseEstimate(null, "party", window), null);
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

test("los pasos pendientes salen de un solo contador: un envío exitoso no se repite al cortar el conteo", () => {
  // Antes useDanceSync mandaba max(pendingStepsRef, stepsRef). stepsRef era una copia de `steps` que se actualizaba
  // recién en el render siguiente: en la puesta al día en caliente, el `stopDanceSession` del finally todavía veía los
  // pasos ya enviados y los volvía a mandar (el backend suma deltas: quedaban contados dos veces).
  const hook = fs.readFileSync(new URL("../hooks/useDanceSync.ts", import.meta.url), "utf8");
  assert.doesNotMatch(hook, /stepsRef\b/, "useDanceSync no tiene que leer una copia diferida de los pasos");
  assert.match(hook, /const remaining = pendingStepsRef\.current;/);
});
