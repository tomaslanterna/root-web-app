import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(new URL("./navTint.ts", import.meta.url), "utf8");
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exportsObject });
const { vividTint, averageRgb } = exportsObject;

test("un fondo rosa tiñe rosa y uno verde tiñe verde, vivos y claros", () => {
  assert.match(vividTint({ r: 255, g: 61, b: 127 }), /^hsl\(34\d /);
  assert.match(vividTint({ r: 34, g: 197, b: 94 }), /^hsl\(14\d /);
  assert.match(vividTint({ r: 34, g: 197, b: 94 }), / 66%\)$/);
});

test("negro, gris o blanco no tiñen: el ícono queda blanco", () => {
  assert.equal(vividTint({ r: 10, g: 10, b: 13 }), null);
  assert.equal(vividTint({ r: 128, g: 128, b: 128 }), null);
  assert.equal(vividTint({ r: 250, g: 250, b: 250 }), null);
});

test("el promedio saltea los píxeles transparentes", () => {
  assert.deepEqual({ ...averageRgb([255, 0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 255]) }, { r: 127.5, g: 0, b: 127.5 });
  assert.equal(averageRgb([1, 2, 3, 0]), null);
});
