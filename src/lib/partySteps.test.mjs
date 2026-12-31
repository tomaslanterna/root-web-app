import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./partySteps.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: exported, Math, Date, Map });
const { healthTotal } = exported;

// Una fiesta de 23:00 a 06:00 de Montevideo: cruza la medianoche.
const from = Date.parse("2026-12-30T02:00:00Z");
const to = Date.parse("2026-12-30T09:00:00Z");
const sample = (value, startDate, endDate, sourceId = "com.apple.health.IPHONE") => ({ value, startDate, endDate, sourceId });

test("con el total del sistema no se suman las muestras", () => {
  const samples = [sample(4000, "2026-12-30T02:00:00Z", "2026-12-30T04:00:00Z"), sample(4100, "2026-12-30T02:00:00Z", "2026-12-30T04:00:00Z", "com.apple.health.WATCH")];
  assert.equal(healthTotal(19000.4, samples, from, to), 19000);
  assert.equal(healthTotal(19000, null, from, to), 19000);
});

test("los pasos cargados a mano en Salud no cuentan", () => {
  const byHand = sample(5000, "2026-12-30T03:00:00Z", "2026-12-30T03:00:00Z", "com.apple.Health");
  assert.equal(healthTotal(19000, [byHand], from, to), 14000);
  assert.equal(healthTotal(5000, [byHand], from, to), 0);
  assert.equal(healthTotal(null, [byHand], from, to), 0);
});

test("sin el total vale la fuente que más contó, y los bordes cuentan en proporción", () => {
  const samples = [
    sample(600, "2026-12-30T01:30:00Z", "2026-12-30T02:30:00Z"),
    sample(1000, "2026-12-30T05:00:00Z", "2026-12-30T05:10:00Z"),
    sample(900, "2026-12-30T05:00:00Z", "2026-12-30T05:10:00Z", "com.apple.health.WATCH"),
    sample(800, "2026-12-30T10:00:00Z", "2026-12-30T10:10:00Z"),
  ];
  assert.equal(healthTotal(null, samples, from, to), 1300);
  assert.equal(healthTotal(0, samples, from, to), 1300);
});

test("no poder leer no es lo mismo que 0 pasos", () => {
  assert.equal(healthTotal(null, null, from, to), null);
  assert.equal(healthTotal(0, null, from, to), 0);
  assert.equal(healthTotal(null, [], from, to), 0);
});
