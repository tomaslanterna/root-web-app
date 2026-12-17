import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./communityPermissions.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: api });
const { canCreateCommunity } = api;

test("RRPP y ADMIN pueden crear comunidades", () => {
  assert.equal(canCreateCommunity({ role: "RRPP" }), true);
  assert.equal(canCreateCommunity({ role: "ADMIN" }), true);
});

test("el rol se compara sin mayúsculas ni espacios, como el backend", () => {
  assert.equal(canCreateCommunity({ role: "rrpp" }), true);
  assert.equal(canCreateCommunity({ role: " Admin " }), true);
});

test("USER, roles desconocidos y sin sesión no pueden", () => {
  assert.equal(canCreateCommunity({ role: "USER" }), false);
  assert.equal(canCreateCommunity({ role: "MEMBER" }), false);
  assert.equal(canCreateCommunity({ role: "RRPPX" }), false);
  assert.equal(canCreateCommunity({ role: "" }), false);
  assert.equal(canCreateCommunity({}), false);
  assert.equal(canCreateCommunity(null), false);
  assert.equal(canCreateCommunity(undefined), false);
});
