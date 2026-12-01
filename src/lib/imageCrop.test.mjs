import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./imageCrop.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
});
const c = exported;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

const landscape = { width: 4000, height: 3000 };
const portrait = { width: 3000, height: 4000 };

test("con zoom 1 el recorte cubre la foto y queda centrado", () => {
  const r = c.getCropRect(landscape, 1, c.INITIAL_CROP);
  assert.deepEqual({ ...r }, { sx: 500, sy: 0, sw: 3000, sh: 3000 });
  const v = c.getCropRect(landscape, 9 / 16, c.INITIAL_CROP);
  near(v.sh, 3000);
  near(v.sw, 3000 * 9 / 16);
});

test("una foto vertical en 4:5 usa todo el ancho", () => {
  const r = c.getCropRect(portrait, 4 / 5, c.INITIAL_CROP);
  near(r.sw, 3000);
  near(r.sh, 3750);
  near(r.sy, 125);
});

test("el recorte nunca sale de la foto", () => {
  const r = c.getCropRect(landscape, 1, { zoom: 2, cx: 0, cy: 1 });
  assert.equal(r.sx, 0);
  near(r.sy + r.sh, 3000);
  const clamped = c.clampCrop(landscape, 1, { zoom: 9, cx: -3, cy: 5 });
  assert.equal(clamped.zoom, c.MAX_ZOOM);
  const r2 = c.getCropRect(landscape, 1, clamped);
  assert.ok(r2.sx >= 0 && r2.sy >= 0 && r2.sx + r2.sw <= 4000 && r2.sy + r2.sh <= 3000);
});

test("arrastrar a la derecha muestra más de la izquierda de la foto", () => {
  const moved = c.panCrop(landscape, 1, c.INITIAL_CROP, 100, 0, 300);
  assert.ok(moved.cx < 0.5);
  // 300 px de marco = 3000 px de foto → 100 px = 1000 px, pero solo hay 500 de margen.
  near(c.getCropRect(landscape, 1, moved).sx, 0);
  // En vertical no hay margen con zoom 1: no se mueve.
  near(c.panCrop(landscape, 1, c.INITIAL_CROP, 0, 50, 300).cy, 0.5);
});

test("el layout coincide con el rectángulo de recorte", () => {
  const l = c.getImageLayout(landscape, 1, c.INITIAL_CROP, 300);
  near(l.width, 400);
  near(l.height, 300);
  near(l.left, -50);
  near(l.top, 0);
});

test("la salida mide como máximo 1080 de ancho y respeta el formato", () => {
  assert.deepEqual({ ...c.getOutputSize({ sx: 0, sy: 0, sw: 3000, sh: 3750 }, 4 / 5) }, { width: 1080, height: 1350 });
  assert.deepEqual({ ...c.getOutputSize({ sx: 0, sy: 0, sw: 600, sh: 600 }, 1) }, { width: 600, height: 600 });
});
