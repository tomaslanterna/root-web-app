import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const load = (file, modules = {}) => {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(source, { exports, Intl, Date, require: (name) => modules[name] });
  return exports;
};
const eventDays = load("./eventDays.ts");
const { shareDateLabel, wrapText, upcomingShareEvents, SHARE_CARD_SIZES, shareCaption } = load("./rrppShareCard.ts", { "@/lib/eventDays": eventDays });

test("los tamaños son historia 9:16 y posteo 4:5", () => {
  assert.deepEqual({ ...SHARE_CARD_SIZES.story }, { width: 1080, height: 1920 });
  assert.deepEqual({ ...SHARE_CARD_SIZES.post }, { width: 1080, height: 1350 });
});

test("la fecha sale en hora de Montevideo", () => {
  assert.equal(shareDateLabel("2026-12-19T23:59:00"), "SÁB 19 DIC · 23:59");
  assert.equal(shareDateLabel("2026-12-20T00:30:00Z"), "DOM 20 DIC · 00:30");
  assert.equal(shareDateLabel("no"), "");
  assert.equal(shareDateLabel(null), "");
});

test("el título se corta en líneas y la última termina en … si no entra", () => {
  const measure = (value) => value.length;
  assert.deepEqual([...wrapText("uno dos tres", 7, 3, measure)], ["uno dos", "tres"]);
  assert.deepEqual([...wrapText("uno dos tres cuatro cinco", 7, 2, measure)], ["uno dos", "tres…"]);
  assert.deepEqual([...wrapText("supercalifragilistico", 8, 3, measure)], ["supercal", "ifragili", "stico"]);
});

test("las próximas fechas son las que no terminaron, de la más cercana a la más lejana", () => {
  const now = new Date("2026-12-17T12:00:00-03:00");
  const events = [
    { id: "lejos", date: "2027-01-10T23:00:00" },
    { id: "pasado", date: "2026-12-10T23:00:00" },
    { id: "en-curso", date: "2026-12-17T08:00:00", endDate: "2026-12-17T14:00:00" },
    { id: "cerca", date: "2026-12-20T23:00:00" },
    { id: "otro", date: "2026-12-27T23:00:00" },
  ];
  assert.deepEqual(upcomingShareEvents(events, now).map((e) => e.id), ["en-curso", "cerca", "otro"]);
});

test("el texto que acompaña lleva el link", () => {
  assert.match(shareCaption("event", "Fiesta", "https://x/e?rp=a"), /Fiesta.*https:\/\/x\/e\?rp=a/);
  assert.match(shareCaption("profile", "", "https://x/p"), /https:\/\/x\/p/);
});
