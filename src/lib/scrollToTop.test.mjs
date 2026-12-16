import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(new URL("./scrollToTop.ts", import.meta.url), "utf8");
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exportsObject });
const { scrollScreenToTop } = exportsObject;

const box = (scrollTop, visible = true) => {
  const calls = [];
  return { scrollTop, calls, checkVisibility: () => visible, scrollTo: (opts) => calls.push(opts) };
};
const root = (boxes) => ({ querySelector: () => ({ querySelectorAll: () => boxes }) });
const win = (scrollY, reduce = false) => {
  const calls = [];
  return { scrollY, calls, scrollTo: (opts) => calls.push(opts), matchMedia: () => ({ matches: reduce }) };
};

test("scrolls the window smoothly to the top when it is scrolled", () => {
  const w = win(800);
  assert.equal(scrollScreenToTop(root([]), w), true);
  assert.equal(w.calls[0].top, 0);
  assert.equal(w.calls[0].behavior, "smooth");
});

test("with the window at the top, scrolls the visible inner box of the current screen", () => {
  const hidden = box(500, false), shown = box(300);
  assert.equal(scrollScreenToTop(root([hidden, shown]), win(0)), true);
  assert.equal(hidden.calls.length, 0);
  assert.equal(shown.calls[0].top, 0);
});

test("does nothing when everything is already at the top, and respects reduced motion", () => {
  assert.equal(scrollScreenToTop(root([box(0)]), win(0)), false);
  const w = win(50, true);
  scrollScreenToTop(root([]), w);
  assert.equal(w.calls[0].behavior, "auto");
});
