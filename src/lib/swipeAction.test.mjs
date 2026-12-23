import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const exportsObject = {};
const source = fs.readFileSync(new URL("./swipeAction.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsObject });
const { ACTION_WIDTH, ARM_AT, isArmed, labelOpacity, rowOffset } = exportsObject;

test("la fila sigue al dedo hacia la acción y no se mueve para el otro lado", () => {
  assert.equal(rowOffset(-80), 0);
  assert.equal(rowOffset(0), 0);
  assert.equal(rowOffset(60), 60);
  assert.equal(rowOffset(ACTION_WIDTH), ACTION_WIDTH);
});

test("pasada la acción, la fila frena sin dejar de avanzar", () => {
  const far = rowOffset(300);
  assert.ok(far > ACTION_WIDTH && far < 200);
  assert.ok(rowOffset(320) > far);
});

test("se arma recién pasado el punto, y volver atrás la desarma", () => {
  assert.equal(isArmed(rowOffset(ARM_AT - 1)), false);
  assert.equal(isArmed(rowOffset(ARM_AT)), true);
  assert.ok(ARM_AT < ACTION_WIDTH);
});

test("el texto aparece cuando ya entra, y está entero al armarse", () => {
  assert.equal(labelOpacity(30), 0);
  assert.ok(labelOpacity(66) > 0 && labelOpacity(66) < 1);
  assert.equal(labelOpacity(ARM_AT), 1);
});
