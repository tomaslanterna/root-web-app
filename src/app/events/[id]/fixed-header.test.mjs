import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const header = fs.readFileSync(new URL("../../../components/events/detail/EventDetailHeader.tsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../../../components/events/detail/event-detail.css", import.meta.url), "utf8");

test("volver y compartir van en un header fijo, fuera del póster", () => {
  const inPage = page.indexOf("<EventDetailHeader");
  assert.ok(inPage !== -1 && inPage < page.indexOf("<EventFlyerHero"), "el header va antes del póster, no adentro");
  // En escritorio (lg) se oculta: volver y compartir van en una barra propia.
  assert.match(header, /<header className="fixed inset-x-0 top-0 z-40 pointer-events-none lg:hidden">/);
  assert.match(header, /aria-label="Volver"/);
  assert.match(header, /aria-label="Compartir"/);
});

test("el header respeta la barra de estado y deja pasar los toques en su parte vacía", () => {
  assert.match(header, /pt-\[var\(--event-top\)\]/);
  assert.match(css, /--event-top: max\(calc\(var\(--root-safe-top\) \+ 4px\), 14px\)/);
  assert.equal([...header.matchAll(/"pointer-events-auto"/g)].length, 2, "solo los dos botones reciben toques");
});
