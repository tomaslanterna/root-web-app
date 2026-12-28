import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("./liveRanking.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = { exports: {} };
new Function("module", "exports", outputText)(mod, mod.exports);
const { withMySteps } = mod.exports;

const entry = (rank, userId, steps, isActive = true) => ({ rank, userId, name: userId, username: userId, steps, isActive });
const ranking = (data, extra = {}) => ({
  eventId: "e", totalDancers: data.length, activeDancers: data.filter((d) => d.isActive).length,
  totalEventSteps: data.reduce((n, d) => n + d.steps, 0), data, ...extra,
});

test("con gente que no se muestra (perfil privado o bloqueo) valen los puestos y totales del backend", () => {
  // El 1° es privado: el backend manda del 2° en adelante.
  const r = ranking([entry(2, "ana", 900), entry(3, "yo", 500)], { totalDancers: 3, activeDancers: 3, totalEventSteps: 2400 });
  const out = withMySteps(r, { userId: "yo", name: "Yo", username: "yo", steps: 520 });
  assert.deepEqual(out.entries.map((e) => [e.rank, e.userId, e.steps]), [[2, "ana", 900], [3, "yo", 520]]);
  assert.equal(out.totalDancers, 3);
  assert.equal(out.totalEventSteps, 2420);
});

test("si se ven todos, tus pasos en vivo te hacen subir en el momento", () => {
  const r = ranking([entry(1, "ana", 900), entry(2, "yo", 500)]);
  const out = withMySteps(r, { userId: "yo", name: "Yo", username: "yo", steps: 950 });
  assert.deepEqual(out.entries.map((e) => [e.rank, e.userId]), [[1, "yo"], [2, "ana"]]);
  assert.equal(out.totalEventSteps, 1850);
});

test("si todavía no estás en el ranking, vas al final y sumás uno", () => {
  const r = ranking([entry(2, "ana", 900)], { totalDancers: 2, activeDancers: 1, totalEventSteps: 1900 });
  const out = withMySteps(r, { userId: "yo", name: "Yo", username: "yo", steps: 10 });
  assert.deepEqual(out.entries.map((e) => [e.rank, e.userId]), [[2, "ana"], [3, "yo"]]);
  assert.equal(out.totalDancers, 3);
  assert.equal(out.activeDancers, 2);
});

test("sin estar en la fiesta no cambia nada; sin datos, vacío", () => {
  const r = ranking([entry(4, "ana", 900)], { totalDancers: 9 });
  assert.equal(withMySteps(r, null).entries[0].rank, 4);
  assert.equal(withMySteps(r, null).totalDancers, 9);
  assert.deepEqual(withMySteps(null, null), { entries: [], totalDancers: 0, activeDancers: 0, totalEventSteps: 0 });
});
