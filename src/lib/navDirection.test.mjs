import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(new URL("./navDirection.ts", import.meta.url), "utf8");
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exportsObject, Date, setTimeout, clearTimeout });
const { markTabSwitch, isTabSwitchPending, clearTabSwitch } = exportsObject;

test("un toque en la barra marca el cambio de pestaña sin swipe hasta que se confirma", () => {
  assert.equal(isTabSwitchPending(1000), false);
  markTabSwitch(1000);
  assert.equal(isTabSwitchPending(1500), true);
  clearTabSwitch();
  assert.equal(isTabSwitchPending(1500), false);
});

test("si la navegación nunca llega, la marca vence sola y la próxima vuelve a deslizar", () => {
  markTabSwitch(1000);
  assert.equal(isTabSwitchPending(5999), true);
  assert.equal(isTabSwitchPending(6000), false);
});
