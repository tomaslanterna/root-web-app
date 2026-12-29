import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("cada pestaña usa el mismo título y el logo queda solo en Eventos", () => {
  for (const path of [
    "app/communities/page.tsx",
    "app/match/page.tsx",
    "app/transfers/page.tsx",
    "components/match/MatchSkeleton.tsx",
    "components/ui/AccountRequiredScreen.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /<ScreenTitle/, path);
    assert.doesNotMatch(source, /<h1|<RootLogo/, path);
  }
  // El perfil lleva el usuario en lugar del título (rediseño-perfil, 26/12).
  for (const path of ["app/profile/[username]/page.tsx", "components/profile/ProfileSkeleton.tsx"]) {
    assert.match(read(path), /<ProfileHandle/, path);
    assert.doesNotMatch(read(path), /<ScreenTitle|<RootLogo/, path);
  }
  assert.match(read("app/events/page.tsx"), /<RootLogo/);
});

test("mensajes y el buscador general van solo en Eventos; las demás pestañas tienen su propia acción", () => {
  const events = read("app/events/page.tsx");
  assert.match(events, /<SearchButton \/>/);
  assert.match(events, /<MessageSquare/);
  for (const path of ["app/communities/page.tsx", "app/match/page.tsx", "app/transfers/page.tsx", "app/profile/[username]/page.tsx"]) {
    assert.doesNotMatch(read(path), /<SearchButton|"Mensajes"|href="\/chat/, path);
  }
  assert.match(read("app/communities/page.tsx"), /<SearchField/);
  assert.match(read("app/match/page.tsx"), /<SearchField/);
  assert.match(read("app/match/page.tsx"), /<Radar/);
  // En escritorio, la barra de arriba los muestra solo en Eventos.
  assert.match(read("components/ui/BottomNav.tsx"), /showsInboxAndSearch = /);
});
