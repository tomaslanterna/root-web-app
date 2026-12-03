import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./backoff.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
});
const { fullJitterDelay, randomDelay, WS_RECONNECT_BACKOFF } = exported;
const fixed = (value) => () => value;

test("full jitter: la ventana se duplica por intento y se corta en 30 s", () => {
  // Con random → casi 1 se ve el techo de la ventana de cada intento.
  const top = fixed(0.999999);
  assert.equal(fullJitterDelay(0, WS_RECONNECT_BACKOFF, top), 999);
  assert.equal(fullJitterDelay(1, WS_RECONNECT_BACKOFF, top), 1999);
  assert.equal(fullJitterDelay(3, WS_RECONNECT_BACKOFF, top), 7999);
  assert.equal(fullJitterDelay(5, WS_RECONNECT_BACKOFF, top), 29_999);
  assert.equal(fullJitterDelay(50, WS_RECONNECT_BACKOFF, top), 29_999);
});

test("full jitter: nunca baja de 500 ms aunque el azar dé 0", () => {
  for (const attempt of [0, 1, 4, 10]) {
    assert.equal(fullJitterDelay(attempt, WS_RECONNECT_BACKOFF, fixed(0)), 500);
  }
});

test("full jitter: reparte de verdad en toda la ventana (no un pico al final)", () => {
  const delays = Array.from({ length: 2000 }, () => fullJitterDelay(5));
  assert.ok(delays.every((delay) => delay >= 500 && delay < 30_000));
  const firstHalf = delays.filter((delay) => delay < 15_000).length;
  // Uniforme: cerca de la mitad cae en la primera mitad de la ventana.
  assert.ok(firstHalf > 800 && firstHalf < 1200, `firstHalf=${firstHalf}`);
});

test("full jitter: intentos raros (negativos, NaN) usan la ventana inicial", () => {
  const top = fixed(0.999999);
  assert.equal(fullJitterDelay(-3, WS_RECONNECT_BACKOFF, top), 999);
  assert.equal(fullJitterDelay(Number.NaN, WS_RECONNECT_BACKOFF, top), 999);
});

test("randomDelay queda dentro del rango pedido", () => {
  assert.equal(randomDelay(3000, fixed(0)), 0);
  assert.equal(randomDelay(3000, fixed(0.999999)), 2999);
  assert.equal(randomDelay(20_000, fixed(0.5)), 10_000);
  assert.equal(randomDelay(2000, fixed(0), 500), 500);
  assert.equal(randomDelay(0, fixed(0.7)), 0);
});
