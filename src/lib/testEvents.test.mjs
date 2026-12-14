import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function compile(name, context) {
  const exported = {};
  const source = fs.readFileSync(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(output, { exports: exported, Number, Math, Date, Set, Object, String, RegExp, ...context });
  return exported;
}

function load() {
  const eventEnd = compile("eventEnd", {});
  return compile("testEvents", {
    require: (key) => {
      if (key === "@/lib/eventEnd") return eventEnd;
      throw new Error(`require inesperado: ${key}`);
    },
  });
}

const lib = load();
const HOUR = 60 * 60 * 1000;

test("toLocalDateTimeInput: YYYY-MM-DDTHH:mm en la hora local del teléfono", () => {
  assert.equal(lib.toLocalDateTimeInput(new Date(2026, 11, 4, 9, 7, 59)), "2026-12-04T09:07");
  assert.equal(lib.toLocalDateTimeInput(new Date(2027, 0, 1, 0, 0)), "2027-01-01T00:00");
});

test("defaultTestEventTimes: ahora redondeado a 5 min hacia abajo y fin 3 h después", () => {
  const { startsAt, endsAt } = lib.defaultTestEventTimes(new Date(2026, 11, 14, 21, 58, 41));
  assert.equal(startsAt, "2026-12-14T21:55");
  assert.equal(endsAt, "2026-12-15T00:55", "cruza la medianoche");
  assert.equal(lib.defaultTestEventTimes(new Date(2026, 11, 14, 10, 0, 0)).startsAt, "2026-12-14T10:00");
});

test("parseLocalDateTimeInput: formato estricto y fechas que existen", () => {
  const date = lib.parseLocalDateTimeInput("2026-12-14T21:30");
  assert.equal(date.getHours(), 21);
  assert.equal(date.getMinutes(), 30);
  assert.equal(lib.toLocalDateTimeInput(lib.parseLocalDateTimeInput("2026-12-14T21:30:45")), "2026-12-14T21:30", "descarta segundos");
  assert.equal(lib.parseLocalDateTimeInput(""), null);
  assert.equal(lib.parseLocalDateTimeInput("2026-02-31T10:00"), null);
  assert.equal(lib.parseLocalDateTimeInput("2026-12-14T25:00"), null);
  assert.equal(lib.parseLocalDateTimeInput("14/12/2026 21:30"), null);
  assert.equal(lib.parseLocalDateTimeInput("2026-12-14T21:30Z"), null);
});

test("parseCoordinates: lo que copia Google Maps y variantes", () => {
  assert.deepEqual({ ...lib.parseCoordinates("-34.9055, -56.1873") }, { latitude: -34.9055, longitude: -56.1873 });
  assert.deepEqual({ ...lib.parseCoordinates("  -34.905512,-56.187301 ") }, { latitude: -34.905512, longitude: -56.187301 });
  assert.deepEqual({ ...lib.parseCoordinates("-34.9055 -56.1873") }, { latitude: -34.9055, longitude: -56.1873 });
  assert.deepEqual({ ...lib.parseCoordinates("(-34.9055; -56.1873)") }, { latitude: -34.9055, longitude: -56.1873 });
  assert.deepEqual(
    { ...lib.parseCoordinates("https://www.google.com/maps/place/Algo/@-34.9055,-56.1873,17z/data=!3m1") },
    { latitude: -34.9055, longitude: -56.1873 },
  );
  assert.deepEqual(
    { ...lib.parseCoordinates("https://maps.google.com/?q=-34.9055,-56.1873") },
    { latitude: -34.9055, longitude: -56.1873 },
  );
});

test("parseCoordinates: rechaza lo que no se entiende o está fuera de rango", () => {
  assert.equal(lib.parseCoordinates(""), null);
  assert.equal(lib.parseCoordinates("Montevideo"), null);
  assert.equal(lib.parseCoordinates("-34.9055"), null);
  assert.equal(lib.parseCoordinates("-34,9055, -56,1873"), null, "coma decimal es ambigua");
  assert.equal(lib.parseCoordinates("-94.1, -56.1"), null);
  assert.equal(lib.parseCoordinates("-34.1, -190.5"), null);
  assert.equal(lib.parseCoordinates("0, 0"), null);
  assert.equal(lib.parseCoordinates("-34.9055, -56.1873, 12"), null);
});

test("formatCoordinates y formatAccuracy", () => {
  assert.equal(lib.formatCoordinates({ latitude: -34.9055, longitude: -56.1873 }), "-34.905500, -56.187300");
  assert.deepEqual({ ...lib.parseCoordinates(lib.formatCoordinates({ latitude: -34.9, longitude: -56.2 })) }, { latitude: -34.9, longitude: -56.2 });
  assert.equal(lib.formatAccuracy(12.4), "±12 m");
  assert.equal(lib.formatAccuracy(0.3), "±1 m");
  assert.equal(lib.formatAccuracy(null), null);
  assert.equal(lib.formatAccuracy(Number.NaN), null);
});

const valid = {
  title: "  Prueba pasos ",
  startsAt: "2026-12-14T21:00",
  endsAt: "2026-12-15T00:00",
  radius: "150",
  coordinates: "-34.9055, -56.1873",
  location: "",
};

test("validateTestEventForm: arma el cuerpo de POST /v1/test-events", () => {
  const result = lib.validateTestEventForm(valid);
  assert.equal(result.ok, true);
  assert.deepEqual({ ...result.input }, {
    title: "Prueba pasos",
    startsAt: "2026-12-14T21:00",
    endsAt: "2026-12-15T00:00",
    latitude: -34.9055,
    longitude: -56.1873,
    geofenceRadiusMeters: 150,
  });
  const withLocation = lib.validateTestEventForm({ ...valid, location: " Casa ", radius: "" });
  assert.equal(withLocation.input.location, "Casa");
  assert.equal(withLocation.input.geofenceRadiusMeters, 150, "sin radio, el de siempre");
  assert.equal(lib.validateTestEventForm({ ...valid, startsAt: "2026-12-14T21:00:00" }).input.startsAt, "2026-12-14T21:00");
});

test("validateTestEventForm: mismas reglas que el backend", () => {
  const errorsOf = (patch) => {
    const result = lib.validateTestEventForm({ ...valid, ...patch });
    assert.equal(result.ok, false);
    return Object.keys(result.errors);
  };
  assert.deepEqual(errorsOf({ title: "   " }), ["title"]);
  assert.deepEqual(errorsOf({ title: "x".repeat(81) }), ["title"]);
  assert.equal(lib.validateTestEventForm({ ...valid, title: "x".repeat(80) }).ok, true);
  assert.deepEqual(errorsOf({ startsAt: "" }), ["startsAt"]);
  assert.deepEqual(errorsOf({ endsAt: "2026-12-14T21:00" }), ["endsAt"], "el fin tiene que ser después del inicio");
  assert.deepEqual(errorsOf({ endsAt: "2026-12-14T20:00" }), ["endsAt"]);
  assert.deepEqual(errorsOf({ radius: "49" }), ["radius"]);
  assert.deepEqual(errorsOf({ radius: "1001" }), ["radius"]);
  assert.deepEqual(errorsOf({ radius: "150.5" }), ["radius"]);
  assert.deepEqual(errorsOf({ radius: "abc" }), ["radius"]);
  assert.equal(lib.validateTestEventForm({ ...valid, radius: "50" }).ok, true);
  assert.equal(lib.validateTestEventForm({ ...valid, radius: "1000" }).ok, true);
  assert.deepEqual(errorsOf({ coordinates: "" }), ["coordinates"]);
  assert.deepEqual(errorsOf({ coordinates: "por casa" }), ["coordinates"]);
  assert.deepEqual(errorsOf({ location: "x".repeat(121) }), ["location"]);
  assert.equal(lib.validateTestEventForm({ ...valid, location: "x".repeat(120) }).ok, true);
});

test("testEventStatus: próximo, en curso y terminado (sin fin, 7 h como cualquier evento)", () => {
  const start = Date.UTC(2026, 11, 14, 0, 0);
  assert.equal(lib.testEventStatus(start, start + 3 * HOUR, start - 1), "upcoming");
  assert.equal(lib.testEventStatus(start, start + 3 * HOUR, start), "live");
  assert.equal(lib.testEventStatus(start, start + 3 * HOUR, start + 3 * HOUR - 1), "live");
  assert.equal(lib.testEventStatus(start, start + 3 * HOUR, start + 3 * HOUR), "ended");
  assert.equal(lib.testEventStatus(start, null, start + 6 * HOUR), "live");
  assert.equal(lib.testEventStatus(start, null, start + 7 * HOUR), "ended");
  assert.equal(lib.TEST_EVENT_STATUS_LABEL.live, "En curso");
});

test("sortTestEvents: en curso, próximos (el más cercano arriba) y terminados (el más reciente arriba)", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0);
  const items = [
    { id: "ended-old", startMs: now - 30 * HOUR, endMs: now - 27 * HOUR },
    { id: "upcoming-far", startMs: now + 48 * HOUR, endMs: null },
    { id: "live", startMs: now - HOUR, endMs: now + HOUR },
    { id: "ended-new", startMs: now - 5 * HOUR, endMs: now - 2 * HOUR },
    { id: "upcoming-near", startMs: now + HOUR, endMs: now + 4 * HOUR },
  ];
  assert.deepEqual(
    [...lib.sortTestEvents(items, now)].map((item) => item.id),
    ["live", "upcoming-near", "upcoming-far", "ended-new", "ended-old"],
  );
  assert.equal(items[0].id, "ended-old", "no modifica la lista original");
});

test("testEventErrorMessage: el texto del backend en un 4xx, el genérico si no", () => {
  const fallback = "No pudimos crear el evento.";
  assert.equal(lib.testEventErrorMessage({ response: { status: 400, data: { error: "El fin tiene que ser después del inicio" } } }, fallback), "El fin tiene que ser después del inicio");
  assert.equal(lib.testEventErrorMessage({ response: { status: 400, data: { message: "Radio inválido" } } }, fallback), "Radio inválido");
  assert.equal(lib.testEventErrorMessage({ response: { status: 403, data: {} } }, fallback), "No tenés acceso a eventos de prueba.");
  assert.equal(lib.testEventErrorMessage({ response: { status: 404 } }, fallback), "Ese evento de prueba ya no existe.");
  assert.equal(lib.testEventErrorMessage({ response: { status: 500, data: { error: "pq: boom" } } }, fallback), fallback);
  assert.equal(lib.testEventErrorMessage(new Error("Network Error"), fallback), fallback);
  assert.equal(lib.errorStatus({ response: { status: 403 } }), 403);
  assert.equal(lib.errorStatus(null), null);
});

test("caché de acceso: por sesión (cuenta + token), se olvida al cerrar sesión", () => {
  const store = load();
  let calls = 0;
  const unsubscribe = store.subscribeTesterAccess(() => { calls += 1; });
  const ana = store.testerAccessKey("ana", "token-1");
  assert.equal(store.testerAccessKey("ana", null), null);
  assert.equal(store.testerAccessKey(null, "token-1"), null);
  assert.equal(store.getTesterAccess(ana), "unknown");
  assert.equal(store.getTesterAccess(null), "unknown");

  store.setTesterAccess(ana, "allowed");
  assert.equal(store.getTesterAccess(ana), "allowed");
  assert.equal(store.getTesterAccess(store.testerAccessKey("bruno", "token-2")), "unknown", "otra cuenta pregunta de nuevo");
  assert.equal(store.getTesterAccess(store.testerAccessKey("ana", "token-3")), "unknown", "otra sesión de la misma cuenta también");

  const before = calls;
  store.setTesterAccess(ana, "allowed");
  assert.equal(calls, before, "sin cambios no avisa");

  store.clearTesterAccess();
  assert.equal(store.getTesterAccess(ana), "unknown");
  assert.equal(calls, before + 1);
  store.clearTesterAccess();
  assert.equal(calls, before + 1, "limpiar dos veces avisa una");

  unsubscribe();
  store.setTesterAccess(ana, "forbidden");
  assert.equal(calls, before + 1, "después de desuscribirse no avisa");
  assert.equal(store.getTesterAccess(ana), "forbidden");
});
