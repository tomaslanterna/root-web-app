import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScreenData, readScreenData, writeScreenData } from "./screenData.ts";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, fail) => ((resolve = ok), (reject = fail)));
  return { promise, resolve, reject };
};

test("dos pantallas que piden lo mismo a la vez comparten el pedido y queda guardado", async () => {
  const request = deferred();
  let calls = 0;
  const fetcher = () => (calls++, request.promise);
  const first = loadScreenData("a", fetcher);
  const second = loadScreenData("a", fetcher);
  request.resolve([1]);
  assert.equal(await first, await second);
  assert.equal(calls, 1);
  assert.deepEqual(readScreenData("a"), [1]);
});

test("force no reusa el pedido en camino y el viejo no pisa al nuevo", async () => {
  const old = deferred();
  const first = loadScreenData("b", () => old.promise);
  await loadScreenData("b", async () => "nuevo", true);
  old.resolve("viejo");
  assert.equal(await first, "viejo");
  assert.equal(readScreenData("b"), "nuevo");
});

test("un error no borra lo que había y se puede volver a pedir", async () => {
  writeScreenData("c", "antes");
  await assert.rejects(loadScreenData("c", () => Promise.reject(new Error("sin red"))));
  assert.equal(readScreenData("c"), "antes");
  assert.equal(await loadScreenData("c", async () => "después"), "después");
});

test("no crece sin límite: se van las más viejas", () => {
  for (let i = 0; i < 80; i++) writeScreenData(`lleno:${i}`, i);
  assert.equal(readScreenData("lleno:0"), undefined);
  assert.equal(readScreenData("lleno:79"), 79);
});
