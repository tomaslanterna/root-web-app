import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./[id]/page.tsx", import.meta.url), "utf8");

test("el detalle del post muestra compartir una sola vez, debajo de la publicación", () => {
  assert.doesNotMatch(page, /showShare=\{true\}/, "el header no muestra compartir");
  assert.doesNotMatch(page, /onShare=/, "el header no recibe el handler de compartir");
  assert.equal(page.match(/aria-label="Compartir"/g)?.length, 1, "un solo botón Compartir");
  assert.match(page, /onClick=\{handleShare\}\s*[\s\S]{0,200}aria-label="Compartir"/, "el de abajo comparte");
  assert.match(page, /shareLink\(/);
});
