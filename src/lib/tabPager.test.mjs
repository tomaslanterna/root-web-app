import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const lib = {};
const source = fs.readFileSync(new URL("./tabPager.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: lib, Math, Set });
const { PAGE_GAP, pageOffsets, shouldComplete, settleDuration, dragVelocity, registerTabSlider, slideToTab } = lib;

test("the two screens travel together, one gap apart", () => {
  for (const step of [1, -1]) {
    for (const drag of [0, 100, 250, 390 + PAGE_GAP]) {
      const { from, to } = pageOffsets(drag, 390, step);
      assert.equal(to - from, step * (390 + PAGE_GAP));
    }
  }
  assert.equal(pageOffsets(0, 390, 1).from, 0);
  assert.equal(pageOffsets(9999, 390, 1).to, 0);
  assert.equal(pageOffsets(9999, 390, 1).progress, 1);
  assert.equal(pageOffsets(-50, 390, -1).progress, 0);
});

test("a flick decides by direction; without one, past the middle", () => {
  assert.equal(shouldComplete(0.1, 0.6), true);
  assert.equal(shouldComplete(0.9, -0.6), false);
  assert.equal(shouldComplete(0.6, 0), true);
  assert.equal(shouldComplete(0.4, 0.1), false);
});

test("settling follows the finger speed within limits", () => {
  assert.equal(settleDuration(0, 1), 0);
  assert.equal(settleDuration(390, 0), 360);
  assert.equal(settleDuration(40, 3), 190);
  assert.ok(settleDuration(300, 2) < settleDuration(300, 1));
});

test("velocity uses the last 100 ms and is positive towards the new tab", () => {
  const samples = [{ x: 300, t: 0 }, { x: 200, t: 450 }, { x: 150, t: 500 }];
  assert.equal(dragVelocity(samples, 500, 1), 1);
  assert.equal(dragVelocity(samples, 500, -1), -1);
  // El dedo se quedó quieto antes de soltar.
  assert.equal(dragVelocity(samples, 700, 1), 0);
});

test("slideToTab says when there is no animation, so the caller navigates as usual", () => {
  assert.equal(slideToTab("/match", 1), false);
  const off = registerTabSlider(() => true);
  assert.equal(slideToTab("/match", 1), true);
  off();
  assert.equal(slideToTab("/match", 1), false);
});
