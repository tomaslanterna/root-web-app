import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");


test("the location suggestions come from the backend for the shown country", () => {
  assert.doesNotMatch(page, /citySuggestions = \[/, "no hardcoded list of cities");
  assert.match(page, /useEventZones\(country, isGenreOpen \|\| showFilters\)/);
  assert.match(page, /if \(zone\) params\.zone = zone;\s+else params\.location = location;/);
});

test("the location list uses the whole bottom sheet instead of a fixed cap", () => {
  const sheet = page.slice(page.indexOf("{/* BottomSheet de Filtros Móvil */}"));
  assert.match(sheet, /bodyClassName="flex flex-col"/);
  assert.doesNotMatch(sheet, /max-h-56/);
  assert.match(sheet, /min-h-0 flex-1 space-y-1\.5 overflow-y-auto/);
});

test("the voy! chip shows an x to clear it while selected", () => {
  const chip = page.slice(page.indexOf("{/* Filtro 1: voy! */}"), page.indexOf("{/* Filtro 2: ¿Cuándo? */}"));
  assert.match(chip, /showGoingOnly && \(/);
  assert.match(chip, /setShowGoingOnly\(false\)/);
  assert.match(chip, /aria-label="Quitar filtro voy!"/);
  assert.match(chip, /aria-pressed=\{showGoingOnly\}/);
});

test("both section titles are measured together so they always share one font size", () => {
  assert.match(page, /useMatchedFontSize\(\s*featuredTitleRef,\s*sectionTitleRef,/);
  assert.match(page, /ref=\{featuredTitleRef\}/);
  assert.match(page, /ref=\{sectionTitleRef\}/);
});
