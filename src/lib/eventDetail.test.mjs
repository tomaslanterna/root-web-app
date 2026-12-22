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

test("entradas en el pase: solo lo que cargó el organizador", () => {
  const label = (event, options = {}) => api.ticketsLabel(event, { hasTicketera: false, price: null, rrppsSell: false, ...options });
  assert.equal(label({ isFree: false }), null);
  assert.equal(label({ price: 950 }), "$ 950 en puerta");
  assert.equal(label({ isFree: true }, { rrppsSell: true }), "Gratis");
  assert.equal(label({ price: 0 }), "Gratis");
  assert.equal(label({}, { rrppsSell: true }), "Con RRPP");
  assert.equal(label({}, { hasTicketera: true, price: { caption: "Desde", value: "US$ 120" } }), "Desde US$ 120");
  assert.equal(label({}, { hasTicketera: true, price: { caption: "Entradas", value: "Agotado" } }), "Agotado");
  assert.equal(label({}, { hasTicketera: true }), "En la ticketera");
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
