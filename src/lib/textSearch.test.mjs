import test from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, normalizeSearch } from "./textSearch.ts";

const community = ["Techno del Este", "electrónica", "Montevideo"];

test("busca sin tildes ni mayúsculas en nombre, género y ciudad", () => {
  assert.equal(normalizeSearch("  Electrónica   ROOT "), "electronica root");
  assert.ok(matchesSearch("techno", community));
  assert.ok(matchesSearch("ELECTRONICA", community));
  assert.ok(matchesSearch("montevideo", community));
});

test("combina palabras de distintos campos y todas tienen que estar", () => {
  assert.ok(matchesSearch("monte techno", community));
  assert.ok(!matchesSearch("techno córdoba", community));
});

test("sin texto entra todo, y los campos vacíos no molestan", () => {
  assert.ok(matchesSearch("  ", community));
  assert.ok(matchesSearch("este", ["Techno del Este", undefined, null, ""]));
});
