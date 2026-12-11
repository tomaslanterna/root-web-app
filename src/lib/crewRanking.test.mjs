import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./crewRanking.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
  String,
  Date,
  Intl,
});
const r = exported;

test("formatSteps usa punto de miles también con 4 cifras", () => {
  assert.equal(r.formatSteps(14210), "14.210");
  assert.equal(r.formatSteps(6355), "6.355");
  assert.equal(r.formatSteps(51432), "51.432");
  assert.equal(r.formatSteps(1234567), "1.234.567");
  assert.equal(r.formatSteps(999), "999");
  assert.equal(r.formatSteps(0), "0");
});

test("sortRanking: pasos de mayor a menor, empate alfabético, ceros al final", () => {
  const sorted = r.sortRanking([
    { userId: "1", name: "", username: "zoe", steps: 0 },
    { userId: "2", name: "", username: "bruno", steps: 500 },
    { userId: "3", name: "", username: "ana", steps: 500 },
    { userId: "4", name: "", username: "ale", steps: 0 },
    { userId: "5", name: "", username: "carla", steps: 9000 },
  ]);
  assert.equal(sorted.map((e) => e.username).join(","), "carla,ana,bruno,ale,zoe");
});

const ev = (id, iso, crewSteps) => ({ id, start: new Date(iso), crewSteps });
const now = Date.parse("2026-12-11T12:00:00Z");

test("pickDefaultEventId: último finalizado; si no hay, el próximo", () => {
  const events = [ev("a", "2026-10-01T23:00:00Z"), ev("b", "2026-11-13T23:00:00Z"), ev("c", "2027-01-30T23:00:00Z")];
  assert.equal(r.pickDefaultEventId(events, now), "b");
  assert.equal(
    r.pickDefaultEventId([ev("d", "2027-03-01T23:00:00Z"), ev("c", "2027-01-30T23:00:00Z")], now),
    "c",
  );
  assert.equal(r.pickDefaultEventId([], now), "");
});

test("countNightsWithSteps cuenta solo noches pasadas con pasos", () => {
  const events = [ev("a", "2026-10-01T23:00:00Z", 100), ev("b", "2026-11-13T23:00:00Z", 0), ev("c", "2027-01-30T23:00:00Z", 50)];
  assert.equal(r.countNightsWithSteps(events, now), 1);
  assert.equal(r.nightsLabel(1), "1 noche con la crew");
  assert.equal(r.nightsLabel(6), "6 noches con la crew");
});

test("fechas cortas y largas en hora de Uruguay", () => {
  assert.equal(r.formatShortEventDate(new Date("2026-11-14T02:00:00Z")), "Vie 13 nov");
  assert.equal(r.formatLongEventDate(new Date("2027-01-31T01:00:00Z")), "sábado 30 de enero");
});

test("rankMovements: ▲ y ▼ respecto al evento anterior, nada sin pasos previos", () => {
  const e = (userId, username, steps) => ({ userId, name: "", username, steps });
  const prev = [e("a", "ana", 100), e("b", "bea", 300), e("c", "caro", 200)];
  const cur = [e("a", "ana", 900), e("b", "bea", 100), e("c", "caro", 500)];
  const m = r.rankMovements(cur, prev);
  assert.equal(m.a, 2);
  assert.equal(m.b, -2);
  assert.equal(m.c, undefined);
  assert.equal(Object.keys(r.rankMovements(cur, [e("a", "ana", 0)])).length, 0);
  assert.equal(Object.keys(r.rankMovements(cur, null)).length, 0);
});

test("previousFinishedEventId y sortEventsByDate", () => {
  const events = [ev("c", "2027-01-30T23:00:00Z"), ev("a", "2026-10-01T23:00:00Z"), ev("b", "2026-11-13T23:00:00Z")];
  assert.equal(r.sortEventsByDate(events).map((x) => x.id).join(","), "a,b,c");
  assert.equal(r.previousFinishedEventId(events, "b", now), "a");
  assert.equal(r.previousFinishedEventId(events, "a", now), "");
  assert.equal(r.previousFinishedEventId(events, "c", now), "b");
});
