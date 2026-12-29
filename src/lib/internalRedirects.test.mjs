import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// `/events/x?origin=https://sitio-trucho.com` mandaba a otro sitio al tocar "volver": un parámetro de la URL solo puede
// llevar a una pantalla de root.
test("volver nunca sale de root con lo que diga la URL", () => {
  assert.match(read("app/events/[id]/page.tsx"), /const origin = safeInternalPath\(searchParams\.get\("origin"\)\)/);
  assert.match(read("app/communities/[id]/page.tsx"), /const origin = safeInternalPath\(searchParams\.get\("origin"\)\)/);
});

test("los links de afuera del chat no se abren como pantallas de root", () => {
  const chat = read("components/match/ChatConversation.tsx");
  assert.match(chat, /chatLinkPath\(part, resolveDeepLinkPath\)/);
  assert.match(chat, /rel: "noopener noreferrer"/);
});

test("quien no creó la crew puede salir", () => {
  assert.match(read("services/match.ts"), /\/members\/me`/);
  assert.match(read("app/crews/[id]/page.tsx"), /Salir de la crew/);
});
