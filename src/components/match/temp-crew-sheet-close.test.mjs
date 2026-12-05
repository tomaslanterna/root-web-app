import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// Crear una crew temporal: la hoja se abre casi a pantalla completa en el teléfono. Las hojas no tienen X (se cierran
// con la barrita, deslizando hacia abajo o tocando afuera), así que el gesto de deslizar hacia abajo tiene que cerrarla
// para poder salir sin crearla.

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

function loadGesture() {
  const exported = {};
  const source = ts.transpileModule(read("../ui/bottomSheetGesture.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(source, { exports: exported, require: () => ({}) });
  return exported.settleSheetHeight;
}

// Teléfono de 812 px: la hoja de la crew temporal pide 760 px y el tope es el 94 % (763 px).
const phone = { compactHeight: 760, maxHeight: 763, dismissible: true };

test("deslizar rápido hacia abajo cierra la hoja aunque abra casi a pantalla completa", () => {
  const settle = loadGesture();
  // Antes, al estar "extendida", el gesto la llevaba a la altura compacta (la misma) y nunca se cerraba.
  assert.equal(settle({ ...phone, startHeight: 760, deltaY: -120, durationMs: 150 }), 0);
  assert.equal(settle({ ...phone, startHeight: 763, deltaY: -120, durationMs: 150 }), 0);
});

test("una hoja con dos alturas reales sigue bajando primero a la compacta", () => {
  const settle = loadGesture();
  const sheet = { compactHeight: 480, maxHeight: 763, dismissible: true };
  assert.equal(settle({ ...sheet, startHeight: 763, deltaY: -120, durationMs: 150 }), 480);
  assert.equal(settle({ ...sheet, startHeight: 480, deltaY: -120, durationMs: 150 }), 0);
  assert.equal(settle({ ...sheet, startHeight: 480, deltaY: 120, durationMs: 150 }), 763);
  // Arrastre lento: va a la más cercana o se cierra si baja de 3/4 de la compacta.
  assert.equal(settle({ ...sheet, startHeight: 480, deltaY: -200, durationMs: 1200 }), 0);
  assert.equal(settle({ ...sheet, startHeight: 480, deltaY: -40, durationMs: 1200 }), 480);
});

test("una hoja obligatoria nunca se cierra con el gesto", () => {
  const settle = loadGesture();
  assert.equal(settle({ ...phone, dismissible: false, startHeight: 760, deltaY: -300, durationMs: 150 }), 760);
  assert.equal(settle({ ...phone, dismissible: false, startHeight: 760, deltaY: -500, durationMs: 1500 }), 760);
});

test("BottomSheet usa la misma regla para soltar el gesto", () => {
  assert.match(read("../ui/BottomSheet.tsx"), /settleSheetHeight\(\{/);
});

test("la hoja de crear (y la de pedir unirme) abre casi a pantalla completa y se descarta con el gesto", () => {
  const sheet = read("../ui/ResponsiveSheet.tsx");
  assert.match(sheet, /initialHeight = 760/);
  assert.match(sheet, /maxHeightRatio=\{0\.94\}/);
  // Sin X en la hoja (regla de las hojas); en escritorio es un Modal, que sí la tiene.
  assert.doesNotMatch(sheet, /aria-label="Cerrar"/);
  assert.doesNotMatch(sheet, /dismissible=\{false\}/);
  const crews = read("./TempCrewSheets.tsx");
  assert.match(crews, /<ResponsiveSheet isOpen=\{isOpen\} onClose=\{onClose\} title="Crew temporal"/);
  assert.match(crews, /<ResponsiveSheet isOpen=\{!!crew\} onClose=\{onClose\} title="Pedir unirme"/);
});
