import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Todas las hojas son GlassSheet (dic 2026): se cierran con "Cancelar", deslizando hacia abajo desde la manija o el
// encabezado, tocando el fondo, con Escape o con el botón atrás. La de crear una crew temporal abre casi a pantalla
// completa y tiene que poder cerrarse igual, para salir sin crearla.

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const glass = read("../ui/GlassSheet.tsx");

test("deslizar hacia abajo cierra la hoja, sea del alto del contenido o casi a pantalla completa", () => {
  assert.match(glass, /const DISMISS_DRAG = 90;/);
  assert.match(glass, /if \(drag > DISMISS_DRAG\) requestClose\(\);/);
  assert.doesNotMatch(glass, /size === "tall"[^\n]*drag/, "el gesto no depende del tamaño");
});

test("una hoja obligatoria nunca se cierra con el gesto", () => {
  assert.match(glass, /onTouchStart: \(event: TouchEvent\) => \{\s+if \(!dismissible\) return;/);
});

test("la hoja de crear abre casi a pantalla completa y la de pedir unirme mide lo que su contenido", () => {
  const crews = read("./TempCrewSheets.tsx");
  assert.match(crews, /<GlassSheet open=\{isOpen\} onClose=\{onClose\} title="Crew temporal" footer=\{footer\} size="tall">/);
  assert.match(crews, /<GlassSheet open=\{!!crew\} onClose=\{onClose\} title="Pedir unirme" footer=\{footer\}>/);
});

test("no quedan hojas viejas: toda la app usa GlassSheet", () => {
  for (const file of ["../ui/BottomSheet.tsx", "../ui/ResponsiveSheet.tsx", "../ui/bottomSheetGesture.ts"]) {
    assert.equal(fs.existsSync(new URL(file, import.meta.url)), false, file);
  }
});
