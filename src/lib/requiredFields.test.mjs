import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./requiredFields.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: api });
const missing = (...fields) => [...api.missingFields(fields.map(([label, value]) => ({ label, value })))];

test("vacío, solo espacios o sin valor cuenta como faltante, en orden", () => {
  assert.deepEqual(missing(["email", ""], ["nombre", "  \t "], ["alias", undefined], ["país", null]), ["email", "nombre", "alias", "país"]);
  assert.deepEqual(missing(["email", "a@b.c"], ["nombre", " Ana "]), []);
});

test("una casilla cuenta solo si está marcada", () => {
  assert.deepEqual(missing(["términos", false], ["otra", true]), ["términos"]);
});

test("mensaje", () => {
  assert.equal(api.missingFieldsMessage([]), "");
  assert.equal(api.missingFieldsMessage(["país"]), "Te falta: país.");
  assert.equal(api.missingFieldsMessage(["email", "alias", "país"]), "Te falta: email, alias y país.");
});
