import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addHiddenEvent,
  featuredSwipeDismisses,
  featuredSwipeProgress,
  mergeHiddenEvents,
  removeHiddenEvent,
  dayHeading,
  eventTime,
  formatCount,
  groupEventsByDay,
  parseEventsView,
  parseHiddenEvents,
  socialLine,
} from "./eventDays.ts";

process.env.TZ = "America/Montevideo";
// Viernes 11/12/2026, 20:07.
const NOW = new Date(2026, 11, 11, 20, 7);

test("agrupa por día: HOY y MAÑANA con la fecha completa, después el día y el mes", () => {
  const groups = groupEventsByDay(
    [
      { id: "a", date: "2026-12-11T23:00:00" },
      { id: "b", date: "2026-12-11T23:59:00" },
      { id: "c", date: "2026-12-12T23:30:00" },
      { id: "d", date: "2026-12-20T00:00:00" },
      { id: "e", date: "sin fecha" },
    ],
    NOW,
  );
  assert.deepEqual(
    groups.map(({ key, label, detail, events }) => [key, label, detail, events.map((e) => e.id)]),
    [
      ["2026-12-11", "Hoy", "Vie 11 dic", ["a", "b"]],
      ["2026-12-12", "Mañana", "Sáb 12 dic", ["c"]],
      ["2026-12-20", "Dom 20", "dic", ["d"]],
      ["nodate", "Próximamente", "", ["e"]],
    ],
  );
});

test("encabezado de un día suelto (Vista Mes), igual que en la lista", () => {
  assert.deepEqual(dayHeading(new Date(2026, 11, 11), NOW), { label: "Hoy", detail: "Vie 11 dic" });
  assert.deepEqual(dayHeading(new Date(2026, 11, 12), NOW), { label: "Mañana", detail: "Sáb 12 dic" });
  assert.deepEqual(dayHeading(new Date(2026, 11, 19), NOW), { label: "Sáb 19", detail: "dic" });
  assert.deepEqual(dayHeading(new Date(2027, 0, 1), new Date(2026, 11, 31)), { label: "Mañana", detail: "Vie 1 ene" });
});

test("los días sin eventos no aparecen y una lista vacía no tiene grupos", () => {
  assert.deepEqual(groupEventsByDay([], NOW), []);
  assert.equal(groupEventsByDay([{ id: "x", date: "2026-12-31T23:00:00" }], NOW).length, 1);
});

test("hora de Montevideo y punto de miles", () => {
  assert.equal(eventTime("2026-12-11T23:00:00"), "23:00");
  assert.equal(eventTime("2026-12-12T02:30:00Z"), "02:30");
  assert.equal(eventTime("nada"), "");
  assert.equal(formatCount(6355), "6.355");
  assert.equal(formatCount(1234567), "1.234.567");
  assert.equal(formatCount(9), "9");
});

test("texto social: amigos primero, si no el total, si no nada", () => {
  assert.deepEqual(socialLine([{ name: "Vale Pérez" }, { name: "Nico" }, { name: "Joaco" }], 4), { kind: "friends", names: ["Vale", "Nico"], more: 2 });
  assert.deepEqual(socialLine([{ name: "Sofi" }], 12), { kind: "friends", names: ["Sofi"], more: 11 });
  assert.deepEqual(socialLine([{ name: "Sofi" }], 0), { kind: "friends", names: ["Sofi"], more: 0 });
  assert.deepEqual(socialLine(undefined, 9), { kind: "count", total: 9 });
  assert.deepEqual(socialLine([], 0), null);
});

test("vista guardada: Afiches por defecto", () => {
  assert.equal(parseEventsView(null), "grid");
  assert.equal(parseEventsView("list"), "list");
  assert.equal(parseEventsView("calendar"), "calendar");
  assert.equal(parseEventsView("mes"), "grid");
});

test("No me interesa: lista sin repetidos y tolerante a basura", () => {
  assert.deepEqual(parseHiddenEvents("no es json"), []);
  assert.deepEqual(parseHiddenEvents('["a", 3, "b"]'), ["a", "b"]);
  assert.deepEqual(addHiddenEvent(["a", "b"], "a"), ["b", "a"]);
});

test("deslizar un destacado: descarta a la izquierda pasado un tercio o con un tirón", () => {
  assert.equal(featuredSwipeDismisses(-80, 0, 224), true);
  assert.equal(featuredSwipeDismisses(-60, -0.1, 224), false);
  assert.equal(featuredSwipeDismisses(-45, -0.8, 224), true);
  assert.equal(featuredSwipeDismisses(-20, -2, 224), false);
  assert.equal(featuredSwipeDismisses(200, 3, 224), false);
  assert.equal(featuredSwipeProgress(-38, 224).toFixed(2), "0.50");
  assert.equal(featuredSwipeProgress(-500, 224), 1);
  assert.equal(featuredSwipeProgress(30, 224), 0);
});

test("deshacer un No me interesa", () => {
  assert.deepEqual(removeHiddenEvent(["a", "b", "c"], "b"), ["a", "c"]);
  assert.deepEqual(removeHiddenEvent(["a"], "z"), ["a"]);
});

test("suma los No me interesa de otros dispositivos sin repetir", () => {
  assert.deepEqual(mergeHiddenEvents(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(mergeHiddenEvents(["a"], []), ["a"]);
  assert.deepEqual(mergeHiddenEvents([], ["x"]), ["x"]);
});
