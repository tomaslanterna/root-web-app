import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./crewFinder.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
});
const f = exported;

// Rambla de Montevideo: dos puntos a ~111 m en la misma longitud.
const south = { lat: -34.9100, lng: -56.1600 };
const north = { lat: -34.9090, lng: -56.1600 };

test("distancia y rumbo", () => {
  assert.ok(Math.abs(f.distanceMeters(south, north) - 111.2) < 0.5);
  assert.ok(Math.abs(f.bearingDegrees(south, north) - 0) < 0.01);
  assert.ok(Math.abs(f.bearingDegrees(north, south) - 180) < 0.01);
  const east = { lat: -34.91, lng: -56.159 };
  assert.ok(Math.abs(f.bearingDegrees(south, east) - 90) < 0.1);
});

test("ángulos sin dar la vuelta larga", () => {
  assert.equal(f.angleDelta(350, 10), 20);
  assert.equal(f.angleDelta(10, 350), -20);
  assert.equal(f.angleDelta(0, 180), 180);
  assert.equal(f.screenAngle(90, 90), 0);
  assert.equal(f.screenAngle(0, 270), 90);
  // Suavizar cerca de 0/360 va por el camino corto.
  const smoothed = f.smoothAngle(350, 10, 0.5);
  assert.equal(f.normalizeDegrees(smoothed), 0);
  assert.equal(f.smoothAngle(null, 42), 42);
});

test("formato de distancia y tiempo", () => {
  assert.equal(f.formatDistance(0.43), "40 cm");
  assert.equal(f.formatDistance(0.02), "10 cm");
  assert.equal(f.formatDistance(3.44), "3,4 m");
  assert.equal(f.formatDistance(18.4), "18 m");
  assert.equal(f.formatDistance(1234), "1,2 km");
  assert.equal(f.formatDistance(NaN), "—");
  assert.equal(f.formatAgo(1000, 5000), "ahora");
  assert.equal(f.formatAgo(0, 40_000), "hace 40 s");
  assert.equal(f.formatAgo(0, 180_000), "hace 3 min");
});

test("radar logarítmico", () => {
  const near = f.radarPoint(5, 0);
  const far = f.radarPoint(300, 90);
  assert.ok(near.r > 0.2 && near.r < 0.4, "5 m no queda pegado al centro");
  assert.ok(far.r > 0.9 && far.r <= 1);
  assert.ok(Math.abs(near.x) < 1e-9 && near.y > 0, "0° es arriba");
  assert.ok(far.x > 0.9 && Math.abs(far.y) < 1e-9, "90° es a la derecha");
  assert.equal(f.radarPoint(5000, 0).r, 1);
});

test("UWB fresco manda sobre GPS", () => {
  const now = 10_000;
  const reading = f.finderReading({
    me: { ...south, accuracy: 8 },
    friend: { ...north, accuracy: 8 },
    heading: 0,
    uwb: { distance: 3.2, azimuth: Math.PI / 2, at: now - 500 },
    nowMs: now,
  });
  assert.equal(reading.mode, "uwb");
  assert.equal(reading.distance, 3.2);
  assert.ok(Math.abs(reading.angle - 90) < 1e-9);
});

test("UWB sin dirección: solo distancia; con cámara usa el ángulo horizontal", () => {
  const now = 10_000;
  const onlyDistance = f.finderReading({ me: null, friend: null, heading: null, uwb: { distance: 2, at: now }, nowMs: now });
  assert.equal(onlyDistance.mode, "uwb");
  assert.equal(onlyDistance.angle, null);
  const camera = f.finderReading({ me: null, friend: null, heading: null, uwb: { distance: 2, horizontalAngle: -Math.PI / 4, at: now }, nowMs: now });
  assert.ok(Math.abs(camera.angle + 45) < 1e-9);
});

test("UWB viejo vuelve al GPS, con la brújula", () => {
  const now = 10_000;
  const reading = f.finderReading({
    me: { ...south, accuracy: 8 },
    friend: { ...north, accuracy: 6 },
    heading: 90,
    uwb: { distance: 3, azimuth: 0, at: now - f.UWB_FRESH_MS - 1 },
    nowMs: now,
  });
  assert.equal(reading.mode, "gps");
  assert.ok(Math.abs(reading.distance - 111.2) < 0.5);
  assert.ok(Math.abs(reading.angle + 90) < 0.1, "mirando al este, el norte queda a la izquierda");
  assert.equal(reading.uncertainty, 17.5); // (8 + 6) · 1,25, sin hora de lectura
  assert.equal(f.withinGpsError(reading), false);
  const noCompass = f.finderReading({ me: { ...south, accuracy: 8 }, friend: { ...north, accuracy: 6 }, heading: null, uwb: null, nowMs: now });
  assert.equal(noCompass.angle, null);
});

test("sin datos", () => {
  const reading = f.finderReading({ me: null, friend: { ...north, accuracy: 5 }, heading: 0, uwb: null, nowMs: 0 });
  assert.equal(reading.mode, "none");
  assert.equal(f.proximityLabel(null), "Buscando señal…");
});

test("cerca por GPS dentro del error", () => {
  const me = { lat: -34.91, lng: -56.16, accuracy: 10 };
  const friend = { lat: -34.91005, lng: -56.16, accuracy: 10 };
  const reading = f.finderReading({ me, friend, heading: 0, uwb: null, nowMs: 0 });
  assert.equal(f.withinGpsError(reading), true);
});

test("textos de cercanía y de la cámara", () => {
  assert.equal(f.proximityLabel(1), "¡Lo tenés al lado!");
  assert.equal(f.proximityLabel(3), "Muy cerca");
  assert.equal(f.proximityLabel(8), "Cerca");
  assert.equal(f.proximityLabel(30), "Te estás acercando");
  assert.equal(f.proximityLabel(300), "Lejos");
  assert.match(f.convergenceHint(["lighting", "movement"]), /luz/);
  assert.match(f.convergenceHint(["horizontalSweep"]), /de lado a lado/);
  assert.equal(f.convergenceHint([]), null);
});

test("frío o caliente con la distancia UWB", () => {
  const now = 10_000;
  const series = (from, to) =>
    Array.from({ length: 30 }, (_, i) => ({ at: now - 3000 + i * 100, distance: from + ((to - from) * i) / 29 }));
  assert.equal(f.distanceTrend(series(8, 5), now), "closer");
  assert.equal(f.distanceTrend(series(5, 8), now), "farther");
  assert.equal(f.distanceTrend(series(5, 5.1), now), "steady");
  assert.equal(f.distanceTrend(series(5, 8).slice(-5), now), null, "con pocas lecturas no se dice nada");
});

test("diagnóstico UWB: el primer paso que falla", () => {
  const ok = {
    plugin: true, supported: true, direction: false, cameraAssistance: true, permissionDenied: false, friendLive: true,
    myTokenSent: true, friendToken: true, started: true, nativeState: "running", lastReadingMs: 200, hasDirection: true,
    convergence: null, error: null,
  };
  assert.equal(f.uwbBlocker(ok), null);
  assert.match(f.uwbBlocker({ ...ok, plugin: false }), /build nuevo/);
  assert.match(f.uwbBlocker({ ...ok, friendToken: false }), /otro teléfono/);
  assert.match(f.uwbBlocker({ ...ok, lastReadingMs: null }), /paredes/);
  assert.match(f.uwbBlocker({ ...ok, hasDirection: false }), /cámara/);
  assert.match(f.uwbBlocker({ ...ok, hasDirection: false, cameraAssistance: false, direction: true }), /vertical/);
});

test("unwrapAngle: gira por el camino corto al cruzar el norte", () => {
  const { unwrapAngle } = f;
  assert.equal(unwrapAngle(null, 370), 10);
  assert.equal(unwrapAngle(359, 1), 361);
  assert.equal(unwrapAngle(361, 358), 358);
  assert.equal(unwrapAngle(720, 90), 810);
});

test("easeAngle: se acerca suave y se queda en el objetivo", () => {
  const { easeAngle } = f;
  const half = easeAngle(0, 100, 140 * Math.log(2));
  assert.ok(Math.abs(half - 50) < 0.01);
  assert.equal(easeAngle(99.97, 100, 16), 100);
  assert.equal(easeAngle(10, 10, 16), 10);
  // Más cuadros cortos llegan al mismo lugar que uno largo.
  let a = 0;
  for (let i = 0; i < 10; i += 1) a = easeAngle(a, 90, 16);
  assert.ok(Math.abs(a - easeAngle(0, 90, 160)) < 0.01);
});

test("uwbBlocker: error nativo antes de volver a preparar y cámara desactivada", () => {
  const base = {
    plugin: true, supported: true, direction: false, cameraAssistance: true, permissionDenied: false, friendLive: true,
    myTokenSent: true, friendToken: true, started: true, nativeState: "running", lastReadingMs: 500, hasDirection: false,
    convergence: null, error: null,
  };
  assert.match(f.uwbBlocker({ ...base, myTokenSent: false, started: false, error: "NIERROR_SESSION_FAILED_DESCRIPTION" }), /cámara\)\. Reintentando/);
  assert.equal(f.uwbBlocker({ ...base, myTokenSent: false, started: false }), "Preparando tu conexión…");
  assert.match(f.uwbBlocker({ ...base, cameraDisabled: true }), /La cámara falló/);
  assert.equal(f.describeUwbError("otra cosa"), "otra cosa");
});

test("uwbBlocker: sin permiso de cámara lo dice en vez de pedir mover el teléfono", () => {
  const base = {
    plugin: true, supported: true, direction: false, cameraAssistance: true, permissionDenied: false, friendLive: true,
    myTokenSent: true, friendToken: true, started: true, nativeState: "running", lastReadingMs: 500, hasDirection: false,
    convergence: null, error: null,
  };
  assert.match(f.uwbBlocker({ ...base, cameraPermission: "denied" }), /permiso de cámara/);
  assert.match(f.uwbBlocker({ ...base, cameraPermission: "granted" }), /apuntá con la cámara/);
});

test("gpsUncertainty: precisión agrandada, piso y antigüedad", () => {
  const now = 1_000_000;
  const a = { lat: -34.91, lng: -56.17, accuracy: 10, at: now };
  const b = { lat: -34.91, lng: -56.17, accuracy: 2, at: now };
  // 10·1,25 + 5·1,25 (piso de 5 m)
  assert.equal(f.gpsUncertainty(a, b, now), 18.75);
  // Una lectura de hace 20 s suma 20 m; muy vieja, el tope de 60 m.
  assert.equal(f.gpsUncertainty(a, { ...b, at: now - 20_000 }, now), 38.75);
  assert.equal(f.gpsUncertainty(a, { ...b, at: now - 600_000 }, now), 78.75);
  // Sin hora no suma nada por antigüedad.
  assert.equal(f.gpsUncertainty({ ...a, at: undefined }, { ...b, at: undefined }, now), 18.75);
});

test("finderReading: a 1–2 m con lectura del amigo vieja dice 'a menos de'", () => {
  const now = 2_000_000;
  const me = { lat: -34.9, lng: -56.16, accuracy: 12, at: now };
  // 30 m al norte, pero la lectura del amigo tiene 40 s.
  const friend = { lat: -34.9 + 30 / 111_320, lng: -56.16, accuracy: 8, at: now - 40_000 };
  const r = f.finderReading({ me, friend, heading: null, uwb: null, nowMs: now });
  assert.equal(r.mode, "gps");
  assert.ok(f.withinGpsError(r));
});

test("finderReading: sin flecha de GPS si la distancia no llega al doble del error (casa, dic 2026)", () => {
  const now = 3_000_000;
  // Los dos dicen ±8 m (error 20 m) y el GPS los pone a 29 m: no se sabe para qué lado.
  const me = { lat: -34.9, lng: -56.16, accuracy: 8, at: now };
  const friend = { lat: -34.9 + 29 / 111_320, lng: -56.16, accuracy: 8, at: now };
  const r = f.finderReading({ me, friend, heading: 0, uwb: null, nowMs: now });
  assert.equal(r.mode, "gps");
  assert.equal(r.angle, null);
  assert.ok(f.gpsWithoutDirection(r));
  assert.ok(!f.withinGpsError(r));
  // Lejos (100 m) sí hay flecha.
  const far = { ...friend, lat: -34.9 + 100 / 111_320 };
  const r2 = f.finderReading({ me, friend: far, heading: 0, uwb: null, nowMs: now });
  assert.ok(r2.angle !== null);
  assert.ok(!f.gpsWithoutDirection(r2));
});

test("detalle de la suspensión para el diagnóstico", () => {
  assert.equal(f.describeSuspension({}), null);
  assert.equal(
    f.describeSuspension({ appState: "active", thermal: "serious", lowPower: true, sessions: 2 }),
    "app activa · temp. alta · ahorro de batería · 2 sesiones",
  );
  assert.equal(f.describeSuspension({ appState: "active", thermal: "nominal", lowPower: false, sessions: 1 }), "app activa · temp. normal · 1 sesión");
  // Con builds sin el dato nativo, al menos lo que ve la página.
  assert.equal(f.describeSuspension({ pageVisible: true, pageFocused: false }), "página visible · sin foco");
});

test("calculando la ubicación: sin lectura o imprecisa y sin dirección", () => {
  const now = 1_000_000;
  const me = { lat: -34.9, lng: -56.16, accuracy: 8, at: now };
  const near = { lat: -34.9 + 5 / 111_320, lng: -56.16, accuracy: 8, at: now };
  const far = { lat: -34.9 + 300 / 111_320, lng: -56.16, accuracy: 60, at: now };
  const read = (a, b) => f.finderReading({ me: a, friend: b, heading: 0, uwb: null, nowMs: now });
  // Falta una de las dos lecturas.
  assert.ok(f.gpsCalculating({ reading: read(null, near), me: null, friend: near }));
  assert.ok(f.gpsCalculating({ reading: read(me, null), me, friend: null }));
  // Cerca con las dos precisas: no se está calculando, están cerca (cartel de levantar el teléfono).
  assert.ok(!f.gpsCalculating({ reading: read(me, near), me, friend: near }));
  // Cerca con una imprecisa (primera ubicación rápida, 65 m): se está calculando.
  const rough = { ...near, accuracy: 65 };
  assert.ok(f.gpsCalculating({ reading: read(me, rough), me, friend: rough }));
  // Lejos, aunque sea imprecisa, la flecha de GPS sirve.
  assert.ok(!f.gpsCalculating({ reading: read(me, far), me, friend: far }));
  // Con UWB nunca.
  const uwb = f.finderReading({ me: null, friend: null, heading: 0, uwb: { distance: 2, at: now }, nowMs: now });
  assert.ok(!f.gpsCalculating({ reading: uwb, me: null, friend: null }));
});

test("uwbBlocker: iOS pausa la sesión apenas arranca", () => {
  const base = {
    plugin: true, supported: true, direction: false, cameraAssistance: true, permissionDenied: false, friendLive: true,
    myTokenSent: true, friendToken: true, started: true, nativeState: "suspended", lastReadingMs: null, hasDirection: false,
    convergence: null, error: null,
  };
  assert.match(f.uwbBlocker({ ...base, systemSuspended: true }), /reiniciar el teléfono/);
  assert.match(f.uwbBlocker({ ...base, systemSuspended: true, waitingForIosMs: 5000 }), /Esperando a que la retome/);
  assert.match(f.uwbBlocker(base), /sin señal/);
});

test("uwbBlocker: el Bluetooth apagado (era la causa de la pausa en el iPhone 15, 17/12)", () => {
  const base = {
    plugin: true, supported: true, direction: false, cameraAssistance: true, permissionDenied: false, friendLive: true,
    myTokenSent: true, friendToken: true, started: true, nativeState: "suspended", lastReadingMs: null, hasDirection: false,
    convergence: null, error: null,
  };
  // Apagado se dice primero, aunque el amigo no tenga la pantalla abierta.
  assert.match(f.uwbBlocker({ ...base, bluetooth: "off", friendLive: false }), /Bluetooth está apagado/);
  // Pausada por iOS sin saber el estado del Bluetooth: se sugiere revisarlo; prendido, no.
  assert.match(f.uwbBlocker({ ...base, systemSuspended: true }), /Bluetooth esté prendido/);
  assert.match(f.uwbBlocker({ ...base, systemSuspended: true, bluetooth: "denied", waitingForIosMs: 5000 }), /Bluetooth esté prendido/);
  assert.doesNotMatch(f.uwbBlocker({ ...base, systemSuspended: true, bluetooth: "on" }), /Bluetooth/);
  // Corriendo sin lecturas: el del otro puede estar apagado.
  assert.match(f.uwbBlocker(base), /los dos tengan el Bluetooth prendido/);
});

test("la flecha del giroscopio manda sobre el ángulo de la lectura", () => {
  const now = 1_000_000;
  const uwb = { distance: 4, azimuth: Math.PI / 6, at: now - 300 };
  // Sin flecha: el ángulo de la lectura (30°).
  assert.ok(Math.abs(f.finderReading({ me: null, friend: null, heading: null, uwb, nowMs: now }).angle - 30) < 1e-9);
  // Con flecha fresca: la del nativo, aunque la lectura diga otra cosa (el teléfono giró desde entonces).
  const live = f.finderReading({ me: null, friend: null, heading: null, uwb, arrow: { angle: -75, at: now - 100 }, nowMs: now });
  assert.equal(live.mode, "uwb");
  assert.equal(live.angle, -75);
  // Fuera de rango se normaliza a (-180, 180].
  assert.equal(f.finderReading({ me: null, friend: null, heading: null, uwb, arrow: { angle: 270, at: now }, nowMs: now }).angle, -90);
  // Vieja (la app se pausó o se perdió la dirección): vuelve a la lectura.
  const stale = f.finderReading({ me: null, friend: null, heading: null, uwb, arrow: { angle: -75, at: now - 2000 }, nowMs: now });
  assert.ok(Math.abs(stale.angle - 30) < 1e-9);
  // Sin distancia UWB fresca no hay modo UWB, aunque haya flecha.
  const noUwb = f.finderReading({ me: null, friend: null, heading: null, uwb: { ...uwb, at: now - 5000 }, arrow: { angle: 10, at: now }, nowMs: now });
  assert.equal(noUwb.mode, "none");
});

test("una sesión UWB se rearma solo si nunca midió y pueden estar en alcance", () => {
  const base = { startedAt: 0, nowMs: 20_000, stallMs: 15_000, gpsMinDistance: null };
  // Nunca midió desde que arrancó: se rearma.
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 0 }), true);
  assert.equal(f.shouldResetStalledUwb({ ...base, startedAt: 5_000, lastReadingAt: 1_000 }), true);
  // Todavía no pasó el tiempo.
  assert.equal(f.shouldResetStalledUwb({ ...base, nowMs: 10_000, lastReadingAt: 0 }), false);
  // Ya midió y perdió la señal: sigue corriendo (antes se rearmaba con token nuevo y sin cámara).
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 1_000 }), false);
  // El GPS dice que están lejos para UWB: rearmarla no sirve.
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 0, gpsMinDistance: 45 }), false);
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 0, gpsMinDistance: 12 }), true);
});

test("el token que vale es el más nuevo entre el backend y el Bluetooth", () => {
  const now = 100_000;
  const server = { token: "B1", at: now - 20_000 };
  // Solo uno de los dos.
  assert.equal(f.freshestToken(null, null, now), null);
  assert.equal(f.freshestToken(server, null, now), "B1");
  assert.equal(f.freshestToken(null, { token: "D1", at: now - 1_000 }, now), "D1");
  // Por Bluetooth llegó uno más nuevo (rearmó la sesión): ese.
  assert.equal(f.freshestToken(server, { token: "D2", at: now - 1_000 }, now), "D2");
  // El del backend cambió después del último que llegó por Bluetooth (se alejó y rearmó): el del backend.
  assert.equal(f.freshestToken({ token: "B2", at: now - 500 }, { token: "D1", at: now - 5_000 }, now), "B2");
  // Por Bluetooth hace mucho: ya no vale.
  assert.equal(f.freshestToken(null, { token: "D1", at: now - f.DIRECT_TOKEN_TTL_MS - 1 }, now), null);
  assert.equal(f.freshestToken(server, { token: "D1", at: now - f.DIRECT_TOKEN_TTL_MS - 1 }, now), "B1");
});

test("las claves del Bluetooth directo salen del estado y su firma no cambia si son las mismas", () => {
  const keys = [{ day: "2026-12-18", key: "a" }, { day: "2026-12-19", key: "b" }];
  const members = [
    { userId: "u2", nearbyKeys: [{ day: "2026-12-18", key: "c" }] },
    { userId: "u3" },
    { userId: "u1", nearbyKeys: [{ day: "2026-12-18", key: "d" }] },
  ];
  assert.equal(f.nearbyPayload(null), null);
  // Sin compartir o con un backend viejo (sin claves): nada.
  assert.equal(f.nearbyPayload({ sharing: false, nearby: { keys }, members }), null);
  assert.equal(f.nearbyPayload({ sharing: true, members }), null);
  const payload = f.nearbyPayload({ sharing: true, nearby: { keys }, members });
  assert.deepEqual(payload.peers.map((p) => p.userId), ["u2", "u1"]);
  // El orden de la lista (cambia con cada ubicación) no cambia la firma.
  const reordered = f.nearbyPayload({ sharing: true, nearby: { keys }, members: [members[2], members[0], members[1]] });
  assert.equal(reordered.signature, payload.signature);
  // Una clave nueva (otro día) sí.
  const nextDay = f.nearbyPayload({ sharing: true, nearby: { keys: [keys[1], { day: "2026-12-20", key: "e" }] }, members });
  assert.notEqual(nextDay.signature, payload.signature);
});
