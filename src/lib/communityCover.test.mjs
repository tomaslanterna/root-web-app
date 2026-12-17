import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./communityCover.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: api });
const { centerCropRect, coverOutputSize, isLowResolutionCover, communityCoverErrorMessage, COMMUNITY_COVER_WIDTH, COMMUNITY_COVER_HEIGHT } = api;

test("el estándar es 5:2 a 1500×600", () => {
  assert.equal(COMMUNITY_COVER_WIDTH / COMMUNITY_COVER_HEIGHT, 2.5);
});

test("una foto vertical se recorta al centro, a lo ancho", () => {
  assert.deepEqual({ ...centerCropRect(3024, 4032) }, { sx: 0, sy: 1411, sw: 3024, sh: 1210 });
});

test("una foto muy ancha se recorta al centro, a lo alto", () => {
  assert.deepEqual({ ...centerCropRect(4000, 1000) }, { sx: 750, sy: 0, sw: 2500, sh: 1000 });
});

test("una imagen ya en 5:2 queda entera", () => {
  assert.deepEqual({ ...centerCropRect(1500, 600) }, { sx: 0, sy: 0, sw: 1500, sh: 600 });
});

test("medidas inválidas no rompen", () => {
  assert.deepEqual({ ...centerCropRect(0, 600) }, { sx: 0, sy: 0, sw: 0, sh: 0 });
  assert.deepEqual({ ...centerCropRect(NaN, 600) }, { sx: 0, sy: 0, sw: 0, sh: 0 });
});

test("la salida es 1500×600 y nunca agranda una imagen chica", () => {
  assert.deepEqual({ ...coverOutputSize(3024) }, { width: 1500, height: 600 });
  assert.deepEqual({ ...coverOutputSize(1000) }, { width: 1000, height: 400 });
});

test("avisa si la imagen recortada es chica", () => {
  assert.equal(isLowResolutionCover(700), true);
  assert.equal(isLowResolutionCover(750), false);
});

test("los errores del backend tienen un mensaje claro", () => {
  assert.match(communityCoverErrorMessage(403), /gestiona la comunidad/);
  assert.match(communityCoverErrorMessage(415), /JPG, PNG o WebP/);
  assert.match(communityCoverErrorMessage(404), /Todavía no se puede/);
  assert.match(communityCoverErrorMessage(undefined), /Intentá de nuevo/);
});
