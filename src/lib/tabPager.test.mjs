import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const lib = {};
const source = fs.readFileSync(new URL("./tabPager.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: lib, Math, Set });
const { PAGE_GAP, pageOffsets, shouldComplete, settleDuration, dragVelocity, registerTabSlider, slideToTab, setTabSliding, isTabSliding } = lib;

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

// En iOS, un scrollTo en el mismo cuadro en que cambia el alto de la página deja sin dibujar lo de arriba (WebKit
// 310087): al llegar a Perfil desaparecían el encabezado, los botones y las primeras fotos.
test("the window scroll moves while the screens are sliding, not when the new one lands", () => {
  const hook = fs.readFileSync(new URL("../hooks/useTabPager.ts", import.meta.url), "utf8");
  const settle = hook.slice(hook.indexOf("const settle = useCallback("), hook.indexOf("const slideTo = useCallback("));
  const slides = settle.indexOf("place(active, complete ? total : 0);");
  const scrolls = settle.indexOf("if (complete) scrollPage(active.toY);");
  const navigates = settle.indexOf("router.push(active.href");
  assert.ok(slides > 0 && scrolls > slides && navigates > scrolls);
  // Al llegar no se mueve si ya está en su lugar, y el alto de la página alcanza para el scroll de la que llega.
  assert.match(hook, /function scrollPage\(top: number\) \{\s+if \(Math\.abs\(window\.scrollY - top\) > 1\) window\.scrollTo/);
  assert.equal(hook.match(/window\.scrollTo\(/g).length, 1);
  assert.match(hook, /minHeight = `\$\{Math\.max\(document\.documentElement\.scrollHeight, toY \+ window\.innerHeight\)\}px`/);
  assert.equal(hook.match(/removeProperty\("min-height"\)/g).length, 1);
});

test("that scroll is not somebody scrolling: the bar keeps its size", () => {
  assert.equal(isTabSliding(), false);
  setTabSliding(true);
  assert.equal(isTabSliding(), true);
  setTabSliding(false);
  assert.equal(isTabSliding(), false);
  const bar = fs.readFileSync(new URL("../components/ui/BottomNav.tsx", import.meta.url), "utf8");
  assert.match(bar, /const handleScroll = \(\) => \{\s+if \(isTabSliding\(\)\) return;/);
});
