import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("community directory removes discovery filters and keeps the two useful scopes", () => {
  assert.doesNotMatch(source, /aria-label="Filtros"/);
  assert.doesNotMatch(source, /<select[^>]+country/);
  assert.match(source, /"explore", "mine"/);
  assert.match(source, /"Mis comunidades" : "Descubrir"/);
});

test("RRPP and admins receive the create-community flow", () => {
  const permissions = fs.readFileSync(new URL("../../lib/communityPermissions.ts", import.meta.url), "utf8");
  assert.match(permissions, /\["RRPP", "ADMIN"\]/);
  assert.match(source, /const canCreate = canCreateCommunity\(user\)/);
  assert.match(source, /<GlassSheet\s+open=\{showCreate && canCreate\}/);
  assert.match(source, /useCreateCommunity/);
  assert.match(source, /aria-label="Crear comunidad"/);
  assert.match(source, /Vas a quedar como RRPP y primer integrante/);
});

test("an empty directory shows the app's empty state, never before the list arrives", () => {
  const empty = fs.readFileSync(new URL("../../components/communities/CommunitiesEmptyState.tsx", import.meta.url), "utf8");
  assert.match(source, /isSearching \? \(\s*<CommunitiesNoResults[\s\S]*?\) : \(\s*<CommunitiesEmptyState/);
  assert.match(source, /loadedScope !== scope/);
  assert.match(empty, /Todavía no hay comunidades/);
  assert.doesNotMatch(empty, /Crear comunidad/);
  assert.match(source, /\{canCreate && \(/);
  assert.match(empty, /Todavía no estás en ninguna comunidad/);
});

test("el menú + muestra \"Nueva comunidad RRPP\" solo a RRPP y ADMIN", () => {
  const menu = fs.readFileSync(new URL("../../components/ui/QuickActionMenu.tsx", import.meta.url), "utf8");
  assert.match(menu, /title: "Nueva comunidad RRPP"[^\n]*communityCreatorsOnly: true/);
  assert.match(menu, /const canCreate = canCreateCommunity\(user\)/);
  assert.match(menu, /ACTIONS\.filter\(\(action\) => !action\.communityCreatorsOnly \|\| canCreate\)/);
  assert.match(menu, /\{actions\.map\(/);
});

test("después de crear una comunidad, al volver se ve en Mis comunidades (Descubrir excluye las tuyas)", () => {
  const created = source.slice(source.indexOf("useCreateCommunity((community) =>"), source.indexOf("router.push(`/communities/${community.slug"));
  assert.match(created, /setScope\("mine"\)/);
});
