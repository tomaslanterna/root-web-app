import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./overlayRoot.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { pickOverlayRoot } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

const theme = (hidden) => ({ hidden, closest: (selector) => (selector === "[hidden]" && hidden ? {} : null) });

test("los diálogos no van a la copia oculta que deja React al entrar directo a una pantalla", () => {
  const leftover = theme(true);
  const real = theme(false);
  assert.equal(pickOverlayRoot([leftover, real]), real);
  assert.equal(pickOverlayRoot([real, leftover]), real);
  assert.equal(pickOverlayRoot([real]), real);
  assert.equal(pickOverlayRoot([leftover]), null);
  assert.equal(pickOverlayRoot([]), null);
});

test("Modal elige dónde montarse con pickOverlayRoot", () => {
  const modal = readFileSync(new URL("../components/ui/Modal.tsx", import.meta.url), "utf8");
  assert.match(modal, /pickOverlayRoot\(document\.querySelectorAll/);
});

test("pasar de pestaña y volver al tope tampoco usan la copia oculta", () => {
  for (const file of ["../hooks/useTabPager.ts", "./scrollToTop.ts"]) {
    const code = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.ok(code.includes('"[data-page-root]:not([hidden] *)"'), file);
  }
});
