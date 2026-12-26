import { test } from "node:test";
import assert from "node:assert/strict";
import { BIO_MAX, bioLength, normalizeBio } from "./bio.ts";

test("queda igual que en el backend", () => {
  assert.equal(normalizeBio("  \n "), "");
  assert.equal(normalizeBio("  Techno   y mate  "), "Techno y mate");
  assert.equal(normalizeBio("Techno\r\n\r\n\nMontevideo "), "Techno\nMontevideo");
  assert.equal(normalizeBio("1\n2\n3\n4\n5\n6\n7"), "1\n2\n3\n4\n5 6 7");
});

test("cuenta caracteres, no unidades UTF-16", () => {
  assert.equal(bioLength("🎧".repeat(BIO_MAX)), BIO_MAX);
  assert.equal(bioLength("ñandú"), 5);
});
