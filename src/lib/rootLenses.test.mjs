import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DIM_OPACITY,
  LENSES_EXIT_MS,
  LENSES_MIN_MS,
  LENS_CENTER_Y,
  exitFrame,
  lensesPath,
  pullFrame,
  refreshFrame,
  stillFrame,
} from "./rootLenses.ts";

const points = (d) => d.slice(1, -1).split("L").map((p) => p.split(",").map(Number));
const box = (d) => {
  const xs = points(d).map(([x]) => x);
  const ys = points(d).map(([, y]) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

test("mientras se tira la raya se pinta de izquierda a derecha", () => {
  const empty = pullFrame(0);
  const half = pullFrame(0.5);
  const full = pullFrame(1.4);
  assert.equal(empty.shapeOpacity, 0, "sin nada pintado no se ve la punta");
  assert.equal(half.shapeOpacity, 1);
  assert.equal(half.dimOpacity, DIM_OPACITY);
  assert.match(half.shapeD, /^M-379,-9L-21,-9A21,21 0 0 1 -21,33/, "pintada hasta la mitad (x = 0)");
  assert.equal(full.dimOpacity, 0);
  assert.deepEqual(box(full.shapeD), { left: -400, right: 400, top: LENS_CENTER_Y - 21, bottom: LENS_CENTER_Y + 21 });
  for (const f of [empty, half, full]) assert.ok(f.shineOpacity === 0 && f.marks.every((m) => m === 0));
});

test("al soltar arranca en la raya y termina en los lentes del logo, sin pasarse", () => {
  assert.equal(refreshFrame(0).shapeD, pullFrame(1).shapeD);
  const lenses = refreshFrame(0.46).shapeD;
  assert.equal(lenses, lensesPath(1));
  assert.deepEqual(box(lenses), { left: -282.2, right: 281.3, top: -87.7, bottom: 114.8 });
  // El puente queda abierto por abajo: entre los lentes el borde de abajo está más arriba que en los lentes.
  const bridge = points(lenses).filter(([x]) => Math.abs(x) < 10);
  assert.ok(bridge.length >= 2 && bridge.every(([, y]) => y < -60));
  // Sin rebote: el ancho baja y el alto sube siempre.
  let prev = box(lensesPath(0));
  for (let m = 0.05; m <= 1.0001; m += 0.05) {
    const b = box(lensesPath(m));
    assert.ok(b.left >= prev.left && b.right <= prev.right && b.top <= prev.top && b.bottom >= prev.bottom);
    prev = b;
  }
});

test("el brillo cruza de izquierda a derecha, deja las rayitas y se repite", () => {
  const xs = [0.5, 0.7, 0.9, 1.1].map((t) => refreshFrame(t).shineX);
  assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1]));
  assert.ok(refreshFrame(0.3).marks.every((m) => m === 0));
  assert.deepEqual(refreshFrame(0.88).marks, [1, 1, 0, 0], "primero las del lente izquierdo");
  assert.deepEqual(refreshFrame(1.25).marks, [1, 1, 1, 1]);
  assert.equal(refreshFrame(1.5).shineOpacity, 0, "pausa");
  assert.equal(refreshFrame(2.2).shineOpacity, 1, "vuelve a pasar si sigue cargando");
  assert.deepEqual(refreshFrame(2).marks, [1, 1, 1, 1], "las rayitas quedan");
  assert.ok(LENSES_MIN_MS >= 1240 && LENSES_MIN_MS < 1400, "entra un brillo entero");
});

test("al irse se cierran rápido en la raya y la raya desaparece", () => {
  assert.deepEqual(exitFrame(0, 1.3), { ...refreshFrame(1.3) }, "arranca del cuadro en que estaba");
  const line = exitFrame(0.24, 1.3);
  assert.equal(line.shapeD, lensesPath(0));
  assert.ok(line.opacity > 0.8, "la raya se llega a ver");
  assert.ok(line.marks.every((m) => m === 0));
  const gone = exitFrame(LENSES_EXIT_MS / 1000, 1.3);
  assert.equal(gone.opacity, 0);
  assert.ok(gone.scaleY < 0.2);
  assert.ok(LENSES_EXIT_MS <= 400);
  assert.ok(exitFrame(0.05, 2.2).shineOpacity > 0, "si justo pasaba un brillo no se corta de golpe");
});

test("con movimiento reducido quedan los lentes armados, sin brillo", () => {
  const still = stillFrame();
  assert.equal(still.shapeD, lensesPath(1));
  assert.equal(still.shineOpacity, 0);
  assert.deepEqual(still.marks, [1, 1, 1, 1]);
});
