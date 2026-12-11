import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const KEY = "root.events.country";
const code = ts.transpileModule(fs.readFileSync(new URL("./eventCountry.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

/** Cada llamada es "abrir la app": módulo nuevo, mismo almacenamiento. */
function open(storage = new Map()) {
  const exported = {};
  vm.runInNewContext(code, {
    exports: exported,
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  });
  return exported;
}
const look = (lib) => {
  const { country, needsChoice } = lib.getEventCountryState();
  return `${country}${needsChoice ? " + hoja" : ""}`;
};

test("primera vez: espera a detectar y después muestra el país donde está", () => {
  const lib = open();
  assert.equal(look(lib), "null");
  lib.setDetectedCountry("AR");
  assert.equal(look(lib), "AR");
});

test("al abrir usa el último país y cambia si ahora está en el otro", () => {
  const storage = new Map();
  open(storage).setDetectedCountry("UY");
  const lib = open(storage);
  assert.equal(look(lib), "UY");
  let avisos = 0;
  lib.subscribeEventCountry(() => { avisos += 1; });
  lib.setDetectedCountry("UY");
  assert.equal(avisos, 0, "si no cambió no se vuelve a pedir nada");
  lib.setDetectedCountry("AR");
  assert.equal(look(lib), "AR");
  assert.equal(avisos, 1);
});

test("en otro país: pregunta una vez, queda guardado y en UY/AR vuelve a mandar la ubicación", () => {
  const storage = new Map();
  let lib = open(storage);
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "UY + hoja");
  // Si cierra la app sin elegir, vuelve a preguntar.
  lib = open(storage);
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "UY + hoja");
  lib.chooseEventCountry("AR");
  assert.equal(look(lib), "AR");

  lib = open(storage);
  assert.equal(look(lib), "AR");
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "AR", "no vuelve a preguntar");
  lib.setDetectedCountry("UY");
  assert.equal(look(lib), "UY");
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "AR", "otra vez afuera: lo que eligió");
});

test("uruguayo de viaje: pregunta aunque antes estuviera en Uruguay", () => {
  const storage = new Map();
  open(storage).setDetectedCountry("UY");
  const lib = open(storage);
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "UY + hoja");
});

test("sin poder detectar: sigue el último; solo pregunta si nunca hubo uno", () => {
  const storage = new Map();
  let lib = open(storage);
  lib.setDetectedCountry(null);
  assert.equal(look(lib), "UY + hoja");
  lib.setDetectedCountry("AR");
  lib.setDetectedCountry(null);
  assert.equal(look(lib), "AR");
  lib = open(storage);
  lib.setDetectedCountry(null);
  assert.equal(look(lib), "AR");
});

test("fijado a mano: manda sobre la ubicación hasta volver a Automático", () => {
  const storage = new Map();
  let lib = open(storage);
  lib.setDetectedCountry("UY");
  lib.setEventCountryPreference("AR");
  assert.equal(look(lib), "AR");
  lib = open(storage);
  assert.equal(look(lib), "AR");
  lib.setDetectedCountry("other");
  assert.equal(look(lib), "AR", "a mano no pregunta");
  lib.setDetectedCountry("UY");
  lib.setEventCountryPreference("auto");
  assert.equal(look(lib), "UY");
});

test("datos guardados rotos o sin almacenamiento: no rompe", () => {
  for (const raw of ["{", "null", '"AR"', '{"preference":"BR","choice":1,"last":"br"}']) {
    const lib = open(new Map([[KEY, raw]]));
    assert.equal(look(lib), "null", raw);
  }
  const exported = {};
  vm.runInNewContext(code, { exports: exported });
  exported.setDetectedCountry("AR");
  assert.equal(look(exported), "AR");
});

test("detectedFromIso: UY, AR, otro o nada", () => {
  const { detectedFromIso } = open();
  assert.equal(detectedFromIso("ar"), "AR");
  assert.equal(detectedFromIso("UY"), "UY");
  assert.equal(detectedFromIso("BR"), "other");
  assert.equal(detectedFromIso(null), null);
  assert.equal(detectedFromIso(""), null);
});

test("un link con país manda mientras la app está abierta, sin cambiar el guardado", () => {
  const storage = new Map();
  const lib = open(storage);
  lib.setDetectedCountry("UY");
  lib.setLinkCountry("AR");
  assert.equal(look(lib), "AR");
  assert.equal(lib.getEventCountryState().linkCountry, "AR");
  assert.equal(JSON.parse(storage.get(KEY)).last, "UY");
  lib.setLinkCountry(null);
  assert.equal(look(lib), "UY");
  // Al volver a abrir la app sigue el propio.
  lib.setLinkCountry("AR");
  const again = open(storage);
  assert.equal(look(again), "UY");
});

test("el link del propio país no se marca, y en otro país no hace falta la hoja", () => {
  const lib = open();
  lib.setDetectedCountry("AR");
  lib.setLinkCountry("AR");
  assert.equal(lib.getEventCountryState().linkCountry, null);
  const abroad = open();
  abroad.setDetectedCountry("other");
  assert.equal(look(abroad), "UY + hoja");
  abroad.setLinkCountry("AR");
  assert.equal(look(abroad), "AR");
  abroad.setLinkCountry(null);
  assert.equal(look(abroad), "UY + hoja");
});

test("elegir país a mano saca el del link", () => {
  const lib = open();
  lib.setDetectedCountry("UY");
  lib.setLinkCountry("AR");
  lib.setEventCountryPreference("UY");
  assert.equal(lib.getEventCountryState().linkCountry, null);
  assert.equal(look(lib), "UY");
});
