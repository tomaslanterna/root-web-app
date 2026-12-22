import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");


test("the location suggestions come from the backend for the shown country", () => {
  assert.doesNotMatch(page, /citySuggestions = \[/, "no hardcoded list of cities");
  assert.match(page, /useEventZones\(country, isGenreOpen \|\| showFilters\)/);
  assert.match(page, /if \(zone\) params\.zone = zone;\s+else params\.location = location;/);
});

test("los filtros del celular usan la hoja de vidrio y la lista de zonas no tiene un tope fijo", () => {
  const sheet = page.slice(page.indexOf("{/* Filtros en el celular:"));
  assert.match(sheet, /<GlassSheet\s+open=\{\(isWhenOpen \|\| isGenreOpen\) && !isWideScreen\}/);
  // Los toques adentro de la hoja no cierran el filtro (el listener de "click afuera" mira esta ref).
  assert.match(sheet, /<div ref=\{bottomSheetRef\}/);
  assert.doesNotMatch(sheet, /max-h-56/);
  assert.doesNotMatch(page, /BottomSheet/);
});

test("the voy! chip shows an x to clear it while selected", () => {
  const chip = page.slice(page.indexOf("{/* Filtro 1: voy! */}"), page.indexOf("{/* Filtro 2: ¿Cuándo? */}"));
  assert.match(chip, /showGoingOnly && \(/);
  assert.match(chip, /setShowGoingOnly\(false\)/);
  assert.match(chip, /aria-label="Quitar filtro voy!"/);
  assert.match(chip, /aria-pressed=\{showGoingOnly\}/);
});

test("sin título \"Próximos eventos\": los eventos van por día y el selector de vista va junto al primer día", () => {
  assert.doesNotMatch(page, /"Próximos eventos"/);
  assert.match(page, /groupEventsByDay\(displayEvents, new Date\(\)\)/);
  assert.match(page, /<DayHeader id=\{`day-\$\{firstDay\.key\}`\}/);
  assert.match(page, /<ViewSwitch value=\{viewMode\} onChange=\{changeView\} \/>/);
});

test("la Vista Mes muestra los eventos del día debajo del mes, sin hoja, y los filtros usan .glass", () => {
  const month = fs.readFileSync(new URL("../../components/events/EventCalendarView.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(month, /BottomSheet/);
  assert.match(month, /<EventAgendaRow/);
  assert.match(month, /aria-pressed=\{dayKey === selectedDayKey\}/);
  assert.equal(page.match(/className="home-chip glass[ "]/g)?.length, 5);
  const css = fs.readFileSync(new URL("../globals.css", import.meta.url), "utf8");
  assert.equal(css.match(/^ {2}\.glass \{/gm)?.length, 1, "una sola definición de .glass");
});
