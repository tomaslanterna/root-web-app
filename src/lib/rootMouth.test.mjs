import { test } from "node:test";
import assert from "node:assert/strict";
import { DIM_OPACITY, isMouthFormed, mouthPoints, MOUTH_MIN_MS, pullFrame, refreshFrame, stillFrame } from "./rootMouth.ts";

const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);
const MOUTH_Y = [167, 130, 108, 108, 108, 116, 114, 111, 68, 36];

test("mientras se tira es una raya recta tenue que se dibuja de izquierda a derecha", () => {
  const empty = pullFrame(0);
  const half = pullFrame(0.5);
  const full = pullFrame(1.4);
  assert.equal(empty.dimOffset, 1);
  assert.equal(half.dimOffset, 0.5);
  assert.equal(full.dimOffset, 0);
  assert.equal(full.dimOpacity, DIM_OPACITY);
  const ys = nums(full.mainD).filter((_, i) => i % 2 === 1);
  assert.ok(ys.every((y) => y === ys[0]), "la raya es horizontal");
  for (const f of [empty, half, full]) {
    assert.equal(f.fillOpacity, 0, "todavía no hay lima fuerte");
    assert.equal(f.lipOpacity, 0, "mientras se tira no se ve la pera");
  }
});

test("al soltar el lima fuerte la llena de derecha a izquierda, todavía recta", () => {
  const mid = refreshFrame(0.28);
  const len = Number(mid.fillDash.split(" ")[0]);
  assert.ok(len > 0.2 && len < 0.8, `tramo ${len}`);
  // El tramo lleno termina en la punta derecha: arranca en 1 - len.
  assert.ok(Math.abs(-mid.fillOffset - (1 - len)) < 0.002);
  assert.equal(mid.fillOpacity, 1);
  const ys = nums(mid.mainD).filter((_, i) => i % 2 === 1);
  assert.ok(ys.every((y) => y === ys[0]), "mientras se llena sigue recta");
  assert.equal(refreshFrame(0.02).fillOpacity, 0, "sin tramo no pinta el punto de la punta redonda");
  const filled = refreshFrame(0.49);
  assert.equal(filled.fillDash, "1 2");
  assert.equal(filled.fillOffset, 0);
  assert.equal(filled.dimOpacity, 0);
});

test("después se dobla en la boca del isotipo, sin pasarse, y aparece la pera", () => {
  const formed = refreshFrame(0.8);
  assert.equal(formed.mainD, "M17,167 C50,130 110,108 190,108 C228,108 252,116 277,114 C312,111 336,68 352,36");
  assert.equal(formed.lipD, "M90,207 C115,216 155,218 188,202");
  assert.equal(formed.lipDash, "1 1");
  assert.equal(formed.lipOffset, 0);
  assert.equal(formed.lipOpacity, 1);
  assert.equal(formed.stroke, 54);
  // A mitad de camino la pera está centrada.
  const drawing = refreshFrame(0.69);
  const len = Number(drawing.lipDash.split(" ")[0]);
  assert.ok(len > 0 && len < 1);
  assert.ok(Math.abs(drawing.lipOffset + (1 - len) / 2) < 0.002);
  // Sin rebote: cada punto va de la raya a la boca sin pasarse, en cualquier momento.
  for (let bend = 0; bend <= 1.0001; bend += 0.05) {
    mouthPoints(bend).forEach(([, y], i) => {
      const target = MOUTH_Y[i];
      assert.ok((y - 112) * (target - 112) >= 0 && Math.abs(y - 112) <= Math.abs(target - 112) + 0.1);
    });
  }
});

test("una vez armada queda quieta: no hay golpes ni loop", () => {
  const a = refreshFrame(0.8);
  for (const t of [1, 1.6, 3, 10]) assert.deepEqual(refreshFrame(t), a);
  assert.ok(isMouthFormed(0.8));
  assert.ok(!isMouthFormed(0.7));
  assert.ok(MOUTH_MIN_MS / 1000 > 0.8, "al mínimo se ve un momento armada antes de irse");
  assert.ok(MOUTH_MIN_MS < 1500);
});

test("con movimiento reducido queda la boca armada", () => {
  assert.deepEqual(stillFrame(), refreshFrame(0.8));
});
