import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./findMyCrew.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
});
const f = exported;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("findCrewChoices: primero la crew de la fiesta, sin repetir", () => {
  const choices = f.findCrewChoices(
    "ev1",
    [{ id: "t1", name: "Temporal", event: { id: "ev1" } }, { id: "t2", name: "Otra fiesta", event: { id: "ev2" } }],
    [{ id: "p1", name: "Amigos" }, { id: "p2", name: "Con evento", events: [{ id: "ev1" }] }],
  );
  assert.deepEqual(plain(choices.map((c) => [c.id, c.forEvent])), [["t1", true], ["p2", true], ["p1", false]]);
});

test("directCrew: directo con una sola, o una sola de la fiesta", () => {
  assert.equal(f.directCrew([{ id: "a", name: "A", forEvent: false }]), "a");
  assert.equal(f.directCrew([{ id: "a", name: "A", forEvent: true }, { id: "b", name: "B", forEvent: false }]), "a");
  assert.equal(f.directCrew([{ id: "a", name: "A", forEvent: false }, { id: "b", name: "B", forEvent: false }]), null);
  assert.equal(f.directCrew([]), null);
  assert.equal(f.finderPath("x y"), "/crews/x%20y/find?start=1");
});
