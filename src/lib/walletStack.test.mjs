import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const w = {};
const source = fs.readFileSync(new URL("./walletStack.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: w,
  Math,
});

test("dragPosition sigue al dedo 1:1 dentro de la lista y se resiste en las puntas", () => {
  assert.equal(w.dragPosition(1.37, 5), 1.37);
  const past = w.dragPosition(-2, 5);
  assert.ok(past < 0 && past > -0.6, `fuera del principio: ${past}`);
  const pastEnd = w.dragPosition(4 + 10, 5);
  assert.ok(pastEnd > 4 && pastEnd < 4.6, `fuera del final: ${pastEnd}`);
  // Cuanto más se tira, más avanza, pero cada vez menos.
  assert.ok(w.dragPosition(-1, 5) > w.dragPosition(-2, 5));
});

test("releaseTarget: redondea, proyecta la inercia y no se sale de la lista", () => {
  assert.equal(w.releaseTarget(1.3, 0, 5), 1);
  assert.equal(w.releaseTarget(1.6, 0, 5), 2);
  assert.equal(w.releaseTarget(1.1, 10, 5), 3);
  assert.equal(w.releaseTarget(1.1, -30, 5), 0);
  assert.equal(w.releaseTarget(3.9, 40, 5), 4);
  // Un gesto rápido y corto pasa al siguiente aunque no haya llegado a la mitad.
  assert.equal(w.releaseTarget(2.05, 3, 5), 3);
  assert.equal(w.releaseTarget(2.0, -3, 5), 1);
});

test("springStep llega al destino con poco rebote y no se rompe con frames largos", () => {
  let s = { position: 1.3, velocity: 6 };
  let max = s.position;
  let frames = 0;
  while (!w.springSettled(s, 2) && frames < 300) {
    s = w.springStep(s, 2, frames % 7 === 0 ? 0.05 : 1 / 60);
    max = Math.max(max, s.position);
    frames++;
  }
  assert.ok(frames < 120, `tardó ${frames} frames`);
  assert.ok(max < 2.15, `rebote de ${max - 2}`);
});

test("cardLayout: adelante arriba, la siguiente asoma 46px y la que pasó sube y se va", () => {
  assert.equal(w.cardLayout(0).y, 0);
  assert.equal(w.cardLayout(0).opacity, 1);
  assert.equal(w.cardLayout(1).y, 46);
  assert.ok(w.cardLayout(2).y > 46 && w.cardLayout(2).opacity < 1);
  assert.equal(w.cardLayout(1).content, 1);
  assert.equal(w.cardLayout(2).content, 0);
  assert.ok(w.cardLayout(-1).y < 0 && w.cardLayout(-1).opacity === 0);
  assert.ok(w.cardLayout(0.5).y === 23, "a mitad de camino, a mitad de altura");
  assert.ok(w.cardLayout(0).zIndex > w.cardLayout(1).zIndex);
});
