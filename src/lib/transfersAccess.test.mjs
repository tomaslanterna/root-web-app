import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./transfersAccess.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: api });
const { transfersMode, canUseTransfers } = api;

test("sin variable, o con un valor desconocido, la ven solo los ADMIN", () => {
  for (const value of [undefined, null, "", "admin", " ADMIN ", "cualquiera"]) {
    assert.equal(transfersMode(value), "admin", String(value));
  }
});

test("los valores de prendido y apagado son los mismos que en el backend", () => {
  for (const value of ["true", "TRUE", " 1 ", "yes", "si", "sí", "all"]) assert.equal(transfersMode(value), "all", value);
  for (const value of ["false", "0", "no", "No", "off"]) assert.equal(transfersMode(value), "off", value);
});

test("en modo admin solo entra el rol ADMIN, sin importar mayúsculas ni espacios", () => {
  assert.equal(canUseTransfers({ role: "ADMIN" }, "admin"), true);
  assert.equal(canUseTransfers({ role: " admin " }, "admin"), true);
  assert.equal(canUseTransfers({ role: "RRPP" }, "admin"), false);
  assert.equal(canUseTransfers({ role: "USER" }, "admin"), false);
  assert.equal(canUseTransfers({}, "admin"), false);
  assert.equal(canUseTransfers(null, "admin"), false);
});

test("prendida para todos hace falta sesión; apagada no entra nadie", () => {
  assert.equal(canUseTransfers({ role: "USER" }, "all"), true);
  assert.equal(canUseTransfers(null, "all"), false);
  assert.equal(canUseTransfers({ role: "ADMIN" }, "off"), false);
});
