import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Comunidades y Crews usan el fondo fijo; el que cambia con el afiche es solo de Eventos", () => {
  for (const path of [
    "app/communities/page.tsx",
    "app/match/page.tsx",
    "components/match/MatchSkeleton.tsx",
    "components/ui/AccountRequiredScreen.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /<SectionGlow/, path);
    assert.doesNotMatch(source, /HeaderGlow/, path);
  }
  assert.match(read("app/events/page.tsx"), /<HeaderGlow/);
});
