import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("las pantallas principales usan el mismo fondo petróleo y la barra de vidrio, sin línea bajo el título", () => {
  for (const path of [
    "app/communities/page.tsx",
    "app/match/page.tsx",
    "app/transfers/page.tsx",
    "app/profile/[username]/page.tsx",
    "components/ui/ScreenHeader.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /<SectionGlow fixed \/>/, path);
    assert.match(source, /<HeaderGlass \/>/, path);
    assert.doesNotMatch(source, /<header[^>]*border-b/, path);
  }
  // Eventos es la única que cambia de color, con el primer evento (Emil, 26/12).
  const home = read("app/events/page.tsx");
  assert.match(home, /<HeaderGlow src=\{glowSrc\}/);
  assert.doesNotMatch(home, /SectionGlow/);
  for (const path of ["components/match/MatchSkeleton.tsx", "components/profile/ProfileSkeleton.tsx", "components/ui/AccountRequiredScreen.tsx"]) {
    assert.match(read(path), /<SectionGlow/, path);
  }
});

test("Configuración y todas sus pantallas llevan el encabezado con volver", () => {
  for (const path of [
    "app/settings/page.tsx",
    "app/settings/notifications/page.tsx",
    "app/settings/blocked/page.tsx",
    "app/settings/follow-requests/page.tsx",
    "app/settings/payments/page.tsx",
    "app/settings/test-events/page.tsx",
    "app/settings/transfer-disputes/page.tsx",
    "app/settings/event-submissions/page.tsx",
    "components/rrpp/RrppTicketLinksScreen.tsx",
  ]) {
    assert.match(read(path), /<ScreenHeader/, path);
  }
  const settings = read("app/settings/page.tsx");
  for (const route of ["notifications", "follow-requests", "blocked", "rrpp-links", "payments", "transfer-disputes", "test-events", "event-submissions"]) {
    assert.ok(settings.includes(`href="/settings/${route}"`), route);
  }
});
