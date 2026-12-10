import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./alias.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: api });
const { cleanAlias, nextAlias, aliasError } = api;

test("saca espacios comunes, tabs, saltos, espacios Unicode e invisibles", () => {
  assert.equal(cleanAlias("  juan perez  "), "juanperez");
  assert.equal(cleanAlias("juan\tperez\r\n"), "juanperez");
  for (const blank of [" ", " ", " ", " ", " ", " ", " ", "　", "﻿", "​", "‍", "⁠", "­", "⠀", "ㅤ"]) {
    assert.equal(cleanAlias(`juan${blank}perez`), "juanperez", blank.codePointAt(0).toString(16));
  }
  assert.equal(cleanAlias(" \t　 "), "");
});

test("pasa a minúsculas y no toca el resto", () => {
  assert.equal(cleanAlias("Juan.Perez_99"), "juan.perez_99");
  assert.equal(cleanAlias("ñandú"), "ñandú");
});

test("teclear, pegar o autocompletar con espacios", () => {
  assert.equal(nextAlias("juan", "juan "), "juan");
  assert.equal(nextAlias("juan", "ju an"), "juan");
  assert.equal(nextAlias("", " Juan Perez "), "juanperez");
  assert.equal(nextAlias("", "   "), "");
  assert.equal(nextAlias("juan", ""), "");
});

test("el doble espacio del teclado no deja un punto, pero el punto escrito a mano sí queda", () => {
  assert.equal(nextAlias("juan", "juan. "), "juan");
  assert.equal(nextAlias("juan", "juan. "), "juan");
  assert.equal(nextAlias("juanperez", "juan. perez"), "juanperez");
  assert.equal(nextAlias("juan", "juan."), "juan.");
  assert.equal(nextAlias("juan.", "juan. "), "juan.");
  assert.equal(nextAlias("juan.", "juan.p"), "juan.p");
});

test("formato: mismas reglas que el backend", () => {
  for (const ok of ["abc", "juan.perez_99", "_abc_", "a".repeat(30), "123"]) assert.equal(aliasError(ok), "", ok);
  for (const bad of ["", "   ", "ab", "a".repeat(31), ".abc", "abc.", "juan perez", "abc ", "juan-perez", "ñandú", "Juan", "juan🙂", "a/b", "a#b"]) {
    assert.ok(aliasError(bad), JSON.stringify(bad));
  }
  assert.match(aliasError("  "), /Ingresá/);
  assert.match(aliasError("juan perez"), /espacios/);
});
