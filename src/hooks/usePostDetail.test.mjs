import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./usePostDetail.ts", import.meta.url), "utf8");

test("una publicación borrada, moderada o privada (404/403) no se muestra desde la copia del teléfono", () => {
  assert.match(source, /onError: async \(error\) => \{\s*if \(isGone\(error\)\) \{\s*forgetLocalPost\(id\);\s*setHasLoaded\(true\);\s*return;/);
});
