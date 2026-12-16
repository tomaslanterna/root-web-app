import { test } from "node:test";
import assert from "node:assert/strict";
import { beatAt, LEFT_LAG_S, lipPath, mouthPoints, MOUTH_MIN_MS, pullFrame, refreshFrame, stillFrame } from "./rootMouth.ts";

const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);

test("mientras se tira es una raya recta que se llena según cuánto se tiró", () => {
  const empty = pullFrame(0);
  const half = pullFrame(0.5);
  const full = pullFrame(1.4);
  assert.equal(empty.fillOffset, 1);
  assert.equal(half.fillOffset, 0.5);
  assert.equal(full.fillOffset, 0);
  const ys = nums(full.mainD).filter((_, i) => i % 2 === 1);
  assert.ok(ys.every((y) => y === ys[0]), "la raya es horizontal");
  assert.equal(full.lipDash, "0 1");
  // Un trazo de largo 0 con punta redonda pinta dos puntitos: la pera tiene que estar oculta.
  for (const f of [empty, half, full]) assert.equal(f.lipOpacity, 0, "mientras se tira no se ve la pera");
});

test("al soltar se vuelve la boca del isotipo, sin pasarse, y aparece la pera", () => {
  const formed = refreshFrame(0.6);
  assert.equal(formed.mainD, "M17,167 C50,130 110,108 190,108 C228,108 252,116 277,114 C312,111 336,68 352,36");
  assert.equal(formed.lipD, "M90,207 C115,216 155,218 188,202");
  assert.equal(formed.lipDash, "1.000 1");
  assert.equal(formed.lipOffset, 0);
  // A mitad de camino el tramo está centrado y sin dashes vacíos (que pintarían un punto en la punta).
  const drawing = refreshFrame(0.45);
  assert.ok(!drawing.lipDash.startsWith("0 "));
  const len = Number(drawing.lipDash.split(" ")[0]);
  assert.ok(Math.abs(drawing.lipOffset + (1 - len) / 2) < 0.002);
  assert.equal(formed.lipOpacity, 1);
  assert.equal(refreshFrame(0.1).lipOpacity, 0, "al soltar la pera sale recién cuando empieza a dibujarse");
  // Sin overshoot: durante la transformación cada punto va de la raya a la boca sin pasarse.
  for (let t = 0; t <= 0.45; t += 0.03) {
    const pts = mouthPoints(Math.min(1, t / 0.45), { k: 0, right: 1, kLeft: 0 });
    pts.forEach(([, y], i) => {
      const target = [167, 130, 108, 108, 108, 116, 114, 111, 68, 36][i];
      assert.ok((y - 112) * (target - 112) >= 0 && Math.abs(y - 112) <= Math.abs(target - 112) + 0.1);
    });
  }
});

test("hace dos golpes y se repiten mientras siga cargando", () => {
  const peaks = [];
  let prev = 0;
  let rising = false;
  for (let t = 0; t < 1.7; t += 0.01) {
    const k = beatAt(t).k;
    if (k < prev && rising && prev > 0.5) peaks.push(Number(t.toFixed(2)));
    rising = k > prev;
    prev = k;
  }
  assert.equal(peaks.length, 2);
  assert.ok(beatAt(MOUTH_MIN_MS / 1000).k < 0.05, "al mínimo el gesto ya se soltó");
  assert.ok(beatAt(0.62 + 1.6 + 0.08).k > 0.5, "el ciclo vuelve a empezar");
});

test("la pera se mueve con la boca y no se le acerca", () => {
  const b = { k: 1, right: 1.1, kLeft: 1 };
  const rest = nums(lipPath({ k: 0, right: 1, kLeft: 0 }));
  const moved = nums(lipPath(b));
  const mouthRest = mouthPoints(1, { k: 0, right: 1, kLeft: 0 });
  const mouthMoved = mouthPoints(1, b);
  // A la altura del medio de la pera (x≈110), la boca y la pera bajan lo mismo.
  const mouthDy = mouthMoved[2][1] - mouthRest[2][1];
  const lipDy = moved[3] - rest[3];
  assert.ok(Math.abs(mouthDy - lipDy) < 0.6, `boca ${mouthDy} pera ${lipDy}`);
});

test("la punta de adelante baja y se abre con el golpe, un poco después que la derecha", () => {
  const rest = mouthPoints(1, { k: 0, right: 1, kLeft: 0 });
  const beat = mouthPoints(1, { k: 1, right: 1, kLeft: 1 });
  assert.ok(beat[0][1] > rest[0][1] + 8, "la punta izquierda baja");
  assert.ok(beat[0][0] < rest[0][0], "y se abre hacia afuera");
  assert.ok(beat[9][1] < rest[9][1] - 10, "la derecha sube");
  // Menos amplitud que la derecha, para que no se vea espejado.
  assert.ok(beat[0][1] - rest[0][1] < (rest[9][1] - beat[9][1]) * 0.8);
  // Desfasada: en el arranque del golpe la derecha ya tensó y la izquierda todavía no del todo.
  const early = beatAt(0.62 + 0.03);
  assert.ok(early.k > early.kLeft);
  assert.ok(Math.abs(beatAt(0.62 + 0.2 + LEFT_LAG_S).kLeft - beatAt(0.62 + 0.2).k / (1 + 0.04 * Math.sin((0.62 + 0.2) * 9.3))) < 0.01);
  // Sin golpe, la boca es la del isotipo.
  assert.equal(beatAt(0.3).kLeft, 0);
});

test("con movimiento reducido queda la boca armada y quieta", () => {
  assert.equal(stillFrame().fillOffset, 0);
  assert.equal(stillFrame().lipDash, "1.000 1");
});
