import { test } from "node:test";
import assert from "node:assert/strict";
import { DIM_OPACITY, isMouthFormed, mouthPoints, MOUTH_MIN_MS, pullFrame, refreshFrame, stillFrame } from "./rootMouth.ts";

const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);
const MOUTH_Y = [167, 130, 108, 108, 108, 116, 114, 111, 68, 36];

test("mientras se tira la raya recta se va pintando de izquierda a derecha", () => {
  const empty = pullFrame(0);
  const half = pullFrame(0.5);
  const full = pullFrame(1.4);
  assert.equal(empty.fillOpacity, 0, "sin nada pintado no pinta el punto de la punta redonda");
  assert.equal(half.fillDash, "0.5 2");
  assert.equal(half.fillOpacity, 1);
  assert.equal(half.dimOpacity, DIM_OPACITY, "la raya tenue marca lo que falta pintar");
  assert.equal(full.fillDash, "1 2");
  assert.equal(full.dimOpacity, 0);
  const ys = nums(full.mainD).filter((_, i) => i % 2 === 1);
  assert.ok(ys.every((y) => y === ys[0]), "la raya es horizontal");
  for (const f of [empty, half, full]) assert.equal(f.lipOpacity, 0, "mientras se tira no se ve la pera");
});

test("al soltar arranca pintada entera y no se despinta", () => {
  for (const t of [0, 0.1, 0.3, 2]) {
    assert.equal(refreshFrame(t).fillDash, "1 2");
    assert.equal(refreshFrame(t).fillOpacity, 1);
  }
  assert.deepEqual(nums(refreshFrame(0).mainD), nums(pullFrame(1).mainD), "empieza donde terminó el gesto");
});

test("después se dobla en la boca del isotipo, sin pasarse, y aparece la pera", () => {
  const formed = refreshFrame(0.38);
  assert.equal(formed.mainD, "M17,167 C50,130 110,108 190,108 C228,108 252,116 277,114 C312,111 336,68 352,36");
  assert.equal(formed.lipD, "M90,207 C115,216 155,218 188,202");
  assert.equal(formed.lipDash, "1 1");
  assert.equal(formed.lipOffset, 0);
  assert.equal(formed.lipOpacity, 1);
  assert.equal(formed.stroke, 54);
  // A mitad de camino la pera está centrada.
  const drawing = refreshFrame(0.26);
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
  const a = refreshFrame(0.38);
  for (const t of [1, 1.6, 3, 10]) assert.deepEqual(refreshFrame(t), a);
  assert.ok(isMouthFormed(0.38));
  assert.ok(!isMouthFormed(0.3));
  assert.ok(MOUTH_MIN_MS / 1000 > 0.38 + 0.3, "al mínimo se ve un momento armada antes de irse");
  assert.ok(MOUTH_MIN_MS < 1200);
});

test("con movimiento reducido queda la boca armada", () => {
  assert.deepEqual(stillFrame(), refreshFrame(0.38));
});
