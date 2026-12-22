import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./locateMotion.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
});
const m = exported;
// Lo que sale del vm tiene otro Object.prototype: se pasa a objetos de acá para comparar.
const plain = (value) => JSON.parse(JSON.stringify(value));
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

/** Corre `steps` cuadros de 16 ms. */
const run = (fn, start, steps, dt = 16) => {
  let value = start;
  for (let i = 0; i < steps; i++) value = fn(value, dt);
  return value;
};

test("cada estado tiene su aspecto y la señal débil es la nube más abierta", () => {
  assert.deepEqual(plain(m.moodLook("weak")), { scatter: 1.7, amp: 7, flicker: 1, breath: 0.012, alpha: 1 });
  assert.equal(m.moodLook("ranging").scatter, 0.75);
  assert.equal(m.moodLook("dim").alpha, 0.35);
  for (const mood of ["connecting", "ranging", "dim", "steady"]) {
    assert.ok(m.moodLook(mood).scatter < m.moodLook("weak").scatter, mood);
  }
});

test("al perder la señal la nube se abre de a poco, no de un cuadro al otro", () => {
  const tight = m.moodLook("ranging");
  const weak = m.moodLook("weak");
  const first = m.stepLook(tight, weak, 16, false);
  assert.ok(first.scatter > tight.scatter && first.scatter < tight.scatter + 0.05, `primer cuadro: ${first.scatter}`);
  // A los 700 ms (una constante de tiempo) va por ~63 %, y al segundo y medio ya casi llegó.
  const at700 = run((look, dt) => m.stepLook(look, weak, dt, false), tight, 44, 16);
  const done = (at700.scatter - tight.scatter) / (weak.scatter - tight.scatter);
  assert.ok(done > 0.55 && done < 0.72, `a los 700 ms: ${done}`);
  const at1500 = run((look, dt) => m.stepLook(look, weak, dt, false), tight, 94, 16);
  assert.ok(weak.scatter - at1500.scatter < 0.12 * (weak.scatter - tight.scatter));
});

test("al volver la señal se junta más rápido de lo que se abrió", () => {
  const tight = m.moodLook("ranging");
  const weak = m.moodLook("weak");
  const opening = m.stepLook(tight, weak, 200, false);
  const closing = m.stepLook(weak, tight, 200, false);
  const openedPart = (opening.scatter - tight.scatter) / (weak.scatter - tight.scatter);
  const closedPart = (weak.scatter - closing.scatter) / (weak.scatter - tight.scatter);
  assert.ok(closedPart > openedPart, `${closedPart} > ${openedPart}`);
  // El titileo marcado también entra y sale de a poco.
  assert.ok(opening.flicker > 0 && opening.flicker < 1);
  assert.ok(closing.flicker > 0 && closing.flicker < 1);
});

test("con reducir movimiento el cambio es directo", () => {
  assert.deepEqual(plain(m.stepLook(m.moodLook("ranging"), m.moodLook("weak"), 16, true)), plain(m.moodLook("weak")));
});

test("looseness: 0 concentrada, 1 abierta, en el medio al pasar de una a otra", () => {
  assert.equal(m.looseness(m.moodLook("ranging").scatter), 0);
  assert.equal(m.looseness(m.moodLook("weak").scatter), 1);
  close(m.looseness((0.75 + 1.7) / 2), 0.5);
  assert.equal(m.looseness(0.2), 0);
  assert.equal(m.looseness(3), 1);
});

test("la O gira con el teléfono en todos los estados y por el camino corto al cruzar el norte", () => {
  let rot = m.initialRotation(350);
  close(rot.target, (-350 * Math.PI) / 180);
  rot = m.stepRotation(rot, 10, 16, false);
  // De 350° a 10° son 20°, no 340°.
  close(rot.target - (-350 * Math.PI) / 180, (-20 * Math.PI) / 180, 1e-9);
  // Sin brújula gira sola, despacio.
  const before = rot.target;
  rot = m.stepRotation(rot, null, 1000, false);
  close(rot.target - before, m.SPIN_RAD_PER_S);
});

test("abierta gira más lento que concentrada", () => {
  let rot = m.initialRotation(0);
  rot = run((r, dt) => m.stepRotation(r, 90, dt, false), rot, 10, 16); // 160 ms después de girar 90°
  const target = rot.target;
  const fastDone = (rot.fast - 0) / target;
  const slowDone = (rot.slow - 0) / target;
  assert.ok(fastDone > 0.55, `concentrada: ${fastDone}`);
  assert.ok(slowDone < 0.25, `abierta: ${slowDone}`);
  // Abierta, cada uno se queda atrás según su `lag`.
  // Concentrada, casi con la O, con un poco de arrastre para que se note que gira.
  close(m.particleRotation(rot, 0, 1), rot.fast + (rot.slow - rot.fast) * m.TIGHT_DRAG, 1e-9);
  close(m.particleRotation(rot, 1, 1), rot.slow);
  const half = m.particleRotation(rot, 1, 0.6);
  assert.ok(half > Math.min(rot.fast, rot.slow) && half < Math.max(rot.fast, rot.slow));
  // Quietos, todos llegan al mismo lugar.
  rot = run((r, dt) => m.stepRotation(r, 90, dt, false), rot, 400, 16);
  close(rot.fast, target, 1e-6);
  close(rot.slow, target, 1e-3);
});

test("con reducir movimiento el giro sigue al teléfono sin demora y sin girar solo", () => {
  let rot = m.initialRotation(0);
  rot = m.stepRotation(rot, 45, 16, true);
  close(rot.fast, rot.target);
  close(rot.slow, rot.target);
  const still = m.stepRotation(m.initialRotation(null), null, 1000, true);
  assert.equal(still.target, 0);
});

test("blendLook: la O sostenida se abre de a poco hacia recuperando la señal", () => {
  const from = m.moodLook("ranging");
  const to = m.moodLook("reconnecting");
  assert.deepEqual(m.blendLook(from, to, 0), from);
  assert.deepEqual(m.blendLook(from, to, 1), to);
  close(m.blendLook(from, to, 0.5).scatter, (from.scatter + to.scatter) / 2);
  assert.deepEqual(m.blendLook(from, to, 2), to);
  // Se abre: más que concentrada, sin llegar al desorden de la señal débil.
  const half = m.looseness(m.blendLook(from, to, 0.5).scatter);
  assert.ok(half > 0 && half < 1, `${half}`);
});
