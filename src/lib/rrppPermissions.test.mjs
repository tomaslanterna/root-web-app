import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./rrppPermissions.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api },
);
const { canUseRrppTools, rrppTicketLinksMode } = api;

test("herramientas de RRPP: RRPP y ADMIN", () => {
  assert.equal(canUseRrppTools({ role: "rrpp" }), true);
  assert.equal(canUseRrppTools({ role: " ADMIN " }), true);
  assert.equal(canUseRrppTools({ role: "USER" }), false);
  assert.equal(canUseRrppTools(null), false);
});

test("links de entradas: el RRPP edita los suyos y un ADMIN los de todos", () => {
  assert.equal(rrppTicketLinksMode({ role: "RRPP" }), "mine");
  assert.equal(rrppTicketLinksMode({ role: "admin" }), "all");
  assert.equal(rrppTicketLinksMode({ role: "USER" }), null);
  assert.equal(rrppTicketLinksMode({}), null);
  assert.equal(rrppTicketLinksMode(undefined), null);
});
