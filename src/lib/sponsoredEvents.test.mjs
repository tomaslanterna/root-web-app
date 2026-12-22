import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./sponsoredEvents.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api },
);
const { isSponsored, featuredFromResponse, visibleFeatured } = api;

const ids = (events) => events.map((event) => event.id).join(",");

test("solo un lugar de 1 en adelante es patrocinado", () => {
  assert.equal(isSponsored({ id: "a", sponsoredPosition: 1 }), true);
  assert.equal(isSponsored({ id: "a", sponsoredPosition: 0 }), false);
  assert.equal(isSponsored({ id: "a", sponsoredPosition: null }), false);
  assert.equal(isSponsored({ id: "a" }), false);
});

test("el carrusel lleva los destacados y los patrocinados aunque no estén marcados como destacados, en el orden del backend", () => {
  const events = [
    { id: "p", isFeatured: false, sponsoredPosition: 1 },
    { id: "a", isFeatured: true },
    { id: "x", isFeatured: false },
    { id: "b", isFeatured: true, sponsoredPosition: null },
  ];
  assert.equal(ids(featuredFromResponse(events)), "p,a,b");
});

test("lo descartado en el teléfono no sale, salvo los patrocinados", () => {
  const events = [{ id: "p", sponsoredPosition: 1 }, { id: "a" }, { id: "b" }];
  assert.equal(ids(visibleFeatured(events, new Set(["p", "a"]))), "p,b");
  assert.equal(ids(visibleFeatured(events, new Set())), "p,a,b");
});
