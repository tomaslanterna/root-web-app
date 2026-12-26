import test from "node:test";
import assert from "node:assert/strict";
import { formatProfileCount, upcomingParties } from "./profileHeader.ts";

test("números del perfil: completos hasta 9.999 y abreviados desde 10.000", () => {
  for (const [value, text] of [
    [0, "0"], [3, "3"], [999, "999"], [1478, "1.478"], [9999, "9.999"],
    [10000, "10 mil"], [12400, "12,4 mil"], [12499, "12,4 mil"], [184000, "184 mil"], [999999, "999,9 mil"],
    [1000000, "1 M"], [1200000, "1,2 M"], [12345678, "12,3 M"], [-4, "0"], [NaN, "0"],
  ]) {
    assert.equal(formatProfileCount(value), text, String(value));
  }
});

test("a qué va: solo lo que no terminó, primero lo más cercano", () => {
  const now = Date.parse("2026-12-26T23:00:00-03:00");
  const list = [
    { id: "lejos", date: "2027-01-10T23:00:00Z" },
    { id: "hoy", date: "2026-12-26T22:00:00Z" },
    { id: "sin-fin-en-curso", date: "2026-12-26T17:00:00Z" },
    { id: "sin-fin-terminada", date: "2026-12-26T15:00:00Z" },
    { id: "terminada", date: "2026-12-26T18:00:00Z", endDate: "2026-12-26T22:00:00Z" },
    { id: "sin-fecha", date: "" },
  ];
  assert.deepEqual(upcomingParties(list, now).map((e) => e.id), ["sin-fin-en-curso", "hoy", "lejos"]);
});
