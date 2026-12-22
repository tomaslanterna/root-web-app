import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const source = fs.readFileSync(new URL("./eventDetail.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const api = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

const tier = (over = {}) => ({ name: "Preventa", price: 120, currency: "USD", soldOut: false, fewRemaining: false, ...over });

test("la fecha lleva el día completo, en hora de Montevideo", () => {
  const date = new Date("2026-12-30T02:59:00Z"); // martes 29 a las 23:59 en Montevideo
  assert.equal(api.eventDayLabel(date), "Martes 29 dic");
  assert.equal(api.eventLongDateLabel(date), "Martes 29 de diciembre");
});

test("precio de los lotes por moneda", () => {
  assert.equal(api.tierPriceLabel(120, "USD"), "US$ 120");
  assert.equal(api.tierPriceLabel(1200, "UYU"), "$ 1.200");
  assert.equal(api.tierPriceLabel(45000, "ARS"), "AR$ 45.000");
  assert.equal(api.tierPriceLabel(50, "EUR"), "50 EUR");
});

test("la barra muestra el primer lote disponible con precio", () => {
  const rows = api.tierRows([tier({ price: 90, soldOut: true }), tier({ price: null }), tier({ price: 140, fewRemaining: true })]);
  assert.deepEqual(rows.map((row) => row.status), ["sold_out", "available", "limited"]);
  assert.deepEqual(api.barPrice(rows, 50), { caption: "Desde", value: "US$ 140" });
});

test("sin lotes usa el precio del evento, y sin precio no inventa nada", () => {
  assert.deepEqual(api.barPrice([], 1500), { caption: "Desde", value: "$ 1.500" });
  assert.deepEqual(api.barPrice([], 0), { caption: "Entrada", value: "Gratis" });
  assert.equal(api.barPrice([], null), null);
  assert.deepEqual(api.barPrice(api.tierRows([tier({ soldOut: true })]), 1500), { caption: "Entradas", value: "Agotado" });
});

test("directo a la ticketera solo con un destino", () => {
  assert.equal(api.ticketsGoDirect(0, 0), true);
  assert.equal(api.ticketsGoDirect(1, 0), true);
  assert.equal(api.ticketsGoDirect(2, 0), false);
  assert.equal(api.ticketsGoDirect(1, 1), false);
});

test("sin ticketera: en puerta (con precio si se sabe), con RRPP o gratis", () => {
  const text = (event, rrppsSell = false) => { const e = api.entryWithoutTicketera(event, rrppsSell); return `${e.caption} ${e.value}`; };
  assert.equal(text({ isFree: false }), "Entradas En puerta");
  assert.equal(text({ price: 950 }), "En puerta $ 950");
  assert.equal(text({ isFree: false }, true), "Entradas Con RRPP");
  assert.equal(text({ isFree: true }, true), "Entrada Gratis");
  assert.equal(text({ price: 0 }), "Entrada Gratis");
});

test("el lineup no se mueve cuando llegan las fichas: mismo orden y mismas claves que los nombres", () => {
  const lineup = ["Marteluna", "Omar", "Z@P"];
  const file = (name, isHeadliner = false) => ({ isHeadliner, artist: { name, avatarUrl: `${name}.jpg` } });
  const before = api.lineupArtists({ lineup });
  const after = api.lineupArtists({ lineup, artists: [file("Omar"), file("Z@P"), file("MARTELUNA")] });
  assert.deepEqual(after.map((a) => a.key), before.map((a) => a.key));
  assert.equal(after[1].avatarUrl, "Omar.jpg");
  // El headliner va primero y un artista que no está en los nombres queda al final.
  assert.deepEqual(api.lineupArtists({ lineup, artists: [file("Nuevo"), file("Omar"), file("Z@P", true)] }).map((a) => a.name), ["Z@P", "Omar", "Nuevo"]);
  assert.equal(new Set(api.lineupArtists({ lineup: ["DJ", "DJ"] }).map((a) => a.key)).size, 2);
});

test("el lugar va en grande y la dirección aparte; sin coma, o con una parte vacía, queda entero", () => {
  assert.deepEqual(api.placeParts("Hipódromo Nacional de Maroñas, José María Guerra 3540"), { name: "Hipódromo Nacional de Maroñas", address: "José María Guerra 3540" });
  assert.deepEqual(api.placeParts(" Open Park "), { name: "Open Park", address: null });
  assert.deepEqual(api.placeParts("Open Park,"), { name: "Open Park,", address: null });
  assert.deepEqual(api.placeParts(""), { name: "", address: null });
});
