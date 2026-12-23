import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./tabbarMotion.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
  Array,
});
const { createTabMotion, bubbleGeometry } = exported;

// Barra grande de un iPhone de 393 pt (349 × 60) y achicada (244 × 46).
const big = () => bubbleGeometry(349, 60);
const compact = () => bubbleGeometry(244, 46);
const center = (g, i) => g.pad + g.slot * (i + 0.5);

/** Recorre un toque de `from` a `to` y junta lo que pasó. */
function runTap(g, from, to, { reduced = false, until = 1.5 } = {}) {
  const m = createTabMotion(g, from, { reduced });
  m.frame(0);
  m.tap(to, 0.1);
  let peak = 0;
  let overshoot = 0;
  let settledAt = null;
  let maxStep = 0;
  let prev = m.frame(0.1);
  for (let t = 0.1; t <= until; t += 1 / 120) {
    const f = m.frame(t);
    for (const v of [f.left, f.right, f.height, f.glass]) assert.ok(Number.isFinite(v), `NaN a los ${t}`);
    peak = Math.max(peak, (f.right - f.left) / g.lifted.w);
    const dir = Math.sign(to - from);
    overshoot = Math.max(overshoot, dir * ((f.left + f.right) / 2 - center(g, to)));
    maxStep = Math.max(maxStep, Math.abs(f.left - prev.left), Math.abs(f.right - prev.right));
    if (settledAt === null && f.settled) settledAt = t - 0.1;
    prev = f;
  }
  return { m, peak, overshoot, settledAt, maxStep, last: m.frame(until) };
}

test("geometry: 76,75 × 48 resting and 90,75 × 64 lifted on the big bar, 52 × 38 and 64 × 52 on the compact one", () => {
  const g = big();
  assert.equal(g.slot, 84.25);
  assert.equal(g.rest.w, 76.75);
  assert.equal(g.rest.h, 48);
  assert.equal(g.lifted.w, 90.75);
  assert.equal(g.lifted.h, 64);
  const c = compact();
  assert.equal(c.slot, 58);
  assert.equal(c.rest.w, 52);
  assert.equal(c.rest.h, 38);
  assert.equal(c.lifted.w, 64);
  assert.equal(c.lifted.h, 52);
});

test("a tap lifts in place first, stretches like a drop and settles in under 0.7 s", () => {
  for (const [to, minPeak, maxPeak] of [[1, 1.05, 1.2], [2, 1.15, 1.35], [3, 1.3, 1.5]]) {
    const { peak, overshoot, settledAt, last } = runTap(big(), 0, to);
    assert.ok(peak >= minPeak && peak <= maxPeak, `pico ${peak} saltando ${to}`);
    assert.ok(overshoot > 0.5 && overshoot < 5, `se pasa ${overshoot} pt saltando ${to}`);
    assert.ok(settledAt !== null && settledAt < 0.7, `se asienta a los ${settledAt} s saltando ${to}`);
    assert.equal(last.index, to);
    assert.equal(last.glass, 0);
    assert.equal(last.items[to].tint, 1);
    assert.equal(last.items[0].tint, 0);
  }
});

test("while it is lifted it is glass and magnifies the icon under it; settled it is dark and the icons are at rest", () => {
  const g = big();
  const m = createTabMotion(g, 0);
  m.tap(2, 0);
  const up = m.frame(0.12); // todavía sobre Eventos, levantada
  assert.equal(up.glass, 1);
  assert.ok(up.right - up.left > g.rest.w, "crece al levantarse");
  assert.ok(up.height > g.barH - 2, "más alta que la barra");
  assert.ok(up.items[0].scale > 1.08, "el ícono de abajo se agranda");
  assert.equal(up.items[3].scale, 1, "el de lejos no");
  const done = m.frame(1.2);
  assert.equal(done.glass, 0);
  assert.ok(done.items.every((it) => it.scale === 1 && it.dx === 0));
});

test("the lime leaves the old tab on tap and enters the new one only while it settles", () => {
  const m = createTabMotion(big(), 0);
  m.tap(2, 0);
  const mid = m.frame(0.2);
  assert.equal(mid.items[0].tint, 0);
  assert.equal(mid.items[2].tint, 0);
  assert.equal(m.frame(1).items[2].tint, 1);
});

test("a second tap mid-flight changes course without jumps", () => {
  const g = big();
  // Lo más rápido que se mueve un borde en un salto de 3 pestañas sin interrumpir.
  const { maxStep: normal } = runTap(g, 0, 3);
  const m = createTabMotion(g, 0);
  m.tap(3, 0);
  m.frame(0.15);
  m.tap(1, 0.15);
  let prev = m.frame(0.15);
  for (let t = 0.15; t < 1.5; t += 1 / 120) {
    const f = m.frame(t);
    const step = Math.max(Math.abs(f.left - prev.left), Math.abs(f.right - prev.right));
    assert.ok(step <= normal * 1.05, `salto de ${step} pt a los ${t}`);
    prev = f;
  }
  assert.ok(prev.settled);
  assert.ok(Math.abs((prev.left + prev.right) / 2 - center(g, 1)) < 0.3);
});

test("dragging follows the finger, never leaves the bar by more than 2 pt and settles on release", () => {
  const g = big();
  const m = createTabMotion(g, 0);
  m.grab(center(g, 0), 0);
  let t = 0;
  for (; t < 1; t += 1 / 120) {
    m.dragTo(-60 + t * 600, t); // pasa de punta a punta y se sale
    const f = m.frame(t);
    assert.ok(f.left >= -2.5 && f.right <= 349 + 2.5, `se sale: ${f.left} ${f.right}`);
    assert.equal(f.settled, false);
    if (t > 0.15) assert.ok(f.items.every((it) => it.tint === 0), "mientras se arrastra no queda lima en ninguna");
  }
  m.release(3, t);
  assert.equal(m.frame(t + 0.05).glass, 1, "queda de vidrio un instante al soltar");
  const end = m.frame(t + 1);
  assert.ok(end.settled);
  assert.equal(end.index, 3);
  assert.equal(end.items[3].tint, 1);
});

test("the compact bar keeps the same rhythm", () => {
  const { peak, settledAt } = runTap(compact(), 0, 2);
  assert.ok(peak > 1.1 && peak < 1.35);
  assert.ok(settledAt < 0.7);
});

test("resizing the bar mid-flight keeps the bubble on its tab", () => {
  const m = createTabMotion(big(), 1);
  m.tap(2, 0);
  m.frame(0.2);
  const g = compact();
  m.setGeometry(g);
  const end = m.frame(1.5);
  assert.ok(end.settled);
  assert.ok(Math.abs((end.left + end.right) / 2 - center(g, 2)) < 0.2);
  assert.ok(Math.abs(end.right - end.left - g.rest.w) < 0.2);
});

test("reduced motion: no lift, stretch or magnifier, the bubble fades in on the new tab", () => {
  const g = big();
  const m = createTabMotion(g, 0, { reduced: true });
  m.tap(2, 0);
  const f = m.frame(0.05);
  assert.ok(Math.abs(f.right - f.left - g.rest.w) < 1e-6);
  assert.ok(Math.abs((f.left + f.right) / 2 - center(g, 2)) < 1e-6);
  assert.ok(f.fade < 1);
  assert.equal(f.glass, 0);
  assert.ok(f.items.every((it) => it.scale === 1));
  assert.ok(m.frame(0.5).settled);
});

test("coming back after a long pause jumps to the end instead of replaying", () => {
  const m = createTabMotion(big(), 0);
  m.tap(2, 0);
  m.frame(0.05);
  const f = m.frame(10);
  assert.ok(f.settled);
  assert.equal(f.glass, 0);
});

test("sliding between screens: the bubble follows the finger resting, the lime crosses with it and it settles on release", () => {
  const g = big();
  const m = createTabMotion(g, 0);
  m.frame(0);
  let f;
  for (let t = 0.1; t <= 0.8; t += 1 / 120) {
    m.slide(0.5, t);
    f = m.frame(t);
    assert.equal(f.glass, 0);
    assert.ok(f.height <= g.rest.h * 1.15);
  }
  const mid = (center(g, 0) + center(g, 1)) / 2;
  assert.ok(Math.abs((f.left + f.right) / 2 - mid) < 0.5);
  assert.ok(Math.abs(f.items[0].tint - 0.5) < 0.05 && Math.abs(f.items[1].tint - 0.5) < 0.05);
  m.slideEnd(1, 0.81);
  for (let t = 0.82; t <= 1.8; t += 1 / 120) f = m.frame(t);
  assert.equal(f.settled, true);
  assert.equal(f.index, 1);
  assert.ok(f.items[1].tint > 0.98 && f.items[0].tint < 0.02);
  // La ruta llega después: tap a la misma pestaña no la vuelve a mover.
  m.tap(1, 1.81);
  assert.equal(m.frame(1.82).settled, true);
});

test("letting go halfway brings the bubble back to its tab", () => {
  const g = big();
  const m = createTabMotion(g, 1);
  m.frame(0);
  for (let t = 0.1; t <= 0.4; t += 1 / 120) m.slide(1.3, t);
  m.slideEnd(1, 0.41);
  const f = m.frame(0.9);
  m.frame(1.4);
  assert.ok(Math.abs((f.left + f.right) / 2 - center(g, 1)) < 1);
});
