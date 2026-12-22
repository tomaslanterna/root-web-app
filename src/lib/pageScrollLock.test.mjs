import assert from "node:assert/strict";
import test from "node:test";
import { lockPageScroll } from "./pageScrollLock.ts";

test("two sheets: the page stays locked until the last one closes, and the old value comes back", () => {
  const root = { style: { overflow: "clip" } };
  const first = lockPageScroll(root);
  const second = lockPageScroll(root);
  first();
  first();
  assert.equal(root.style.overflow, "hidden");
  second();
  assert.equal(root.style.overflow, "clip");
});
