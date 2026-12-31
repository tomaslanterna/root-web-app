import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const events = read("../events/page.tsx");
const results = read("../../components/search/EventSearchResults.tsx");
const skeleton = read("../../components/search/SearchResultsSkeleton.tsx");

test("el buscador y /events en Afiches usan la misma tarjeta, grilla, menú y acciones", () => {
  for (const source of [events, results]) {
    assert.match(source, /<EventPosterCard\s/);
    assert.match(source, /className=\{POSTER_LAYOUT\}/);
    assert.match(source, /<EventContextMenu \{\.\.\.menuProps\} \/>/);
    assert.match(source, /useEventCardActions\(events, \w+\)/);
    assert.match(source, /groupEventsByDay\(/);
    assert.match(source, /<DayHeader /);
  }
});

test("el esqueleto de eventos es el mismo en los dos", () => {
  assert.match(events, /<PosterGridSkeleton \/>/);
  assert.match(skeleton, /<PosterGridSkeleton \/>/);
});
