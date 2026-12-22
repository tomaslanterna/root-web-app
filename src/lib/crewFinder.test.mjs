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
  Date,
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

// --- Radar y lista de la crew (rediseño dic 2026) ---

test("escala del radar: zona cerca lineal, logarítmica de 10 a 400 m", () => {
  const R = 156;
  const zone = R * 0.4;
  // Nunca a menos de 32 px del centro (la foto no tapa a "vos"), ni con 0 m.
  assert.equal(f.radarRadius(0, R), 32);
  assert.ok(Math.abs(f.radarRadius(10, R) - zone * 0.82) < 1e-9);
  assert.ok(f.radarRadius(5, R) > 32 && f.radarRadius(5, R) < zone);
  // Justo después de 10 m arranca en el borde de la zona.
  assert.ok(Math.abs(f.radarRadius(10.0001, R) - zone) < 0.01);
  assert.ok(Math.abs(f.radarRadius(400, R) - R) < 1e-9);
  assert.equal(f.radarRadius(5000, R), R);
  // 50 m queda entre la zona y el borde, y crece con la distancia.
  assert.ok(f.radarRadius(50, R) > zone && f.radarRadius(50, R) < f.radarRadius(150, R));
  // Radar chico: la zona no llega a 32 px y no se da vuelta.
  assert.ok(f.radarRadius(0, 60) <= f.radarRadius(10, 60));
});

test("lugares fijos para quien no tiene dirección", () => {
  assert.equal(f.parkSlot(0), 90);
  assert.equal(f.parkSlot(1), 270);
  assert.equal(f.parkSlot(f.RADAR_PARK_ANGLES.length), 90);
  // Ninguno cae sobre el eje de abajo, donde van las etiquetas de los anillos.
  for (const angle of f.RADAR_PARK_ANGLES) assert.ok(Math.abs(angle - 180) >= 30);
});

test("halo del error: siempre se ve y crece con el error, con tope", () => {
  const R = 156;
  const small = f.haloDiameter(46, 5, R, 360);
  const big = f.haloDiameter(46, 18, R, 360);
  assert.ok(small >= 44);
  assert.ok(big > small);
  assert.ok(f.haloDiameter(100, 500, R, 360) <= 44 + 360 * 0.55);
});

test("agrupa las fotos encimadas", () => {
  const clusters = f.clusterPoints(
    [
      { id: "fede", x: 100, y: 100 },
      { id: "mati", x: 110, y: 105 },
      { id: "sofi", x: 200, y: 100 },
    ],
    34,
  );
  assert.equal(clusters.length, 2);
  assert.deepEqual([...clusters[0].ids], ["fede", "mati"]);
  assert.deepEqual([...clusters[1].ids], ["sofi"]);
  assert.equal(f.clusterPoints([], 34).length, 0);
});

const member = (over = {}) => ({
  userId: "u",
  name: "Emil Fernandez",
  username: "emil",
  avatarUrl: null,
  sharing: true,
  live: true,
  location: null,
  uwbToken: null,
  lastSeenAt: null,
  ...over,
});

test("te está buscando: manda el dato del backend; con uno viejo, la pista del token", () => {
  assert.equal(f.isSearchingYou(member({ searchingYou: true }), false), true);
  assert.equal(f.isSearchingYou(member({ searchingYou: false, uwbToken: "x" }), true), false);
  assert.equal(f.isSearchingYou(member({ uwbToken: "x" }), true), true);
  assert.equal(f.isSearchingYou(member({ uwbToken: "x" }), false), false);
  // Bloqueado en la fiesta también manda token, pero no te está buscando.
  assert.equal(f.isSearchingYou(member({ uwbToken: "x", lockedOnly: true }), true), false);
});

test("tipo de cada persona", () => {
  assert.equal(f.finderMemberKind(member(), true), "searching");
  assert.equal(f.finderMemberKind(member({ lockedOnly: true }), false), "locked");
  assert.equal(f.finderMemberKind(member(), false), "live");
  const loc = { lat: 0, lng: 0, accuracy: 10, at: "2026-12-18T10:00:00Z" };
  assert.equal(f.finderMemberKind(member({ live: false, location: loc }), false), "stale");
  assert.equal(f.finderMemberKind(member({ live: false }), false), "pending");
  assert.equal(f.finderMemberKind(member({ live: false, sharing: false, autoShare: true }), false), "auto");
  assert.equal(f.finderMemberKind(member({ live: false, sharing: false }), false), "off");
});

test("orden de la lista", () => {
  const people = [
    { ...member({ userId: "off", name: "Lu" }), kind: "off", distance: null },
    { ...member({ userId: "far", name: "Fede" }), kind: "live", distance: 140 },
    { ...member({ userId: "locked", name: "Juan" }), kind: "locked", distance: 120 },
    { ...member({ userId: "near", name: "Sofi" }), kind: "live", distance: 46 },
    { ...member({ userId: "nogps", name: "Ana" }), kind: "live", distance: null },
    { ...member({ userId: "auto", name: "Nico" }), kind: "auto", distance: null },
    { ...member({ userId: "stale", name: "Caro" }), kind: "stale", distance: 210 },
    { ...member({ userId: "search", name: "Emil" }), kind: "searching", distance: 0.5 },
  ];
  const sorted = f.sortMembers(people, (p) => ({ kind: p.kind, distance: p.distance, name: p.name }));
  assert.deepEqual(
    sorted.map((p) => p.userId),
    ["search", "near", "far", "nogps", "locked", "stale", "auto", "off"],
  );
});

test("estado en palabras", () => {
  const now = Date.parse("2026-12-18T10:10:00Z");
  const gps = { mode: "gps", distance: 46, angle: null, uncertainty: 18 };
  const uwb = { mode: "uwb", distance: 3.2, angle: null, uncertainty: 0.1 };
  const none = { mode: "none", distance: null, angle: null, uncertainty: null };
  const fresh = { lat: 0, lng: 0, accuracy: 10, at: "2026-12-18T10:09:40Z" };
  const old = { lat: 0, lng: 0, accuracy: 10, at: "2026-12-18T10:06:00Z" };
  assert.equal(f.memberStatusText(member(), uwb, "searching", now), "Te está buscando ahora");
  assert.equal(f.memberStatusText(member({ location: fresh }), uwb, "live", now), "Con root abierto, distancia exacta");
  assert.equal(f.memberStatusText(member({ location: fresh }), gps, "live", now), "Con root abierto");
  assert.equal(f.memberStatusText(member({ location: old }), gps, "live", now), "Con root abierto, ubicación de hace 4 min");
  assert.equal(f.memberStatusText(member(), none, "live", now), "Con root abierto, buscando su GPS");
  assert.equal(f.memberStatusText(member(), none, "locked", now), "Teléfono bloqueado, responde de cerca");
  assert.equal(f.memberStatusText(member({ location: fresh }), gps, "locked", now), "Teléfono bloqueado, sigue compartiendo");
  const older = { lat: 0, lng: 0, accuracy: 10, at: "2026-12-18T09:58:00Z" };
  assert.equal(f.memberStatusText(member({ location: older }), gps, "locked", now), "Teléfono bloqueado, responde de cerca");
  assert.equal(f.memberStatusText(member({ live: false, location: older }), gps, "stale", now), "Hace 12 min, puede haberse movido");
  assert.equal(f.memberStatusText(member({ live: false }), none, "pending", now), "Comparte, buscando su GPS");
  assert.equal(f.memberStatusText(member(), none, "auto", now), "Aparece cuando abra root en la fiesta");
  assert.equal(f.memberStatusText(member(), none, "off", now), "No comparte su ubicación");
});

test("distancia escrita y dicha", () => {
  const uwb = f.distanceText({ mode: "uwb", distance: 0.5, angle: null, uncertainty: 0.1 });
  assert.equal(uwb.text, "50 cm");
  assert.equal(uwb.exact, true);
  const gps = f.distanceText({ mode: "gps", distance: 46, angle: 10, uncertainty: 18 });
  assert.equal(gps.text, "~46 m");
  assert.equal(gps.spoken, "a unos 46 m, margen de 18 m");
  const within = f.distanceText({ mode: "gps", distance: 6, angle: null, uncertainty: 14 });
  assert.equal(within.text, "< 14 m");
  assert.equal(within.within, true);
  assert.equal(f.distanceText({ mode: "none", distance: null, angle: null, uncertainty: null }), null);
  assert.equal(f.precisionText({ mode: "gps", distance: 46, angle: 10, uncertainty: 18 }), "Por GPS, con un margen de ±18 m");
  assert.equal(f.precisionText({ mode: "uwb", distance: 3, angle: null, uncertainty: 0.1 }), "Distancia exacta");
});

test("nombres juntos", () => {
  assert.equal(f.joinNames(["Emil"]), "Emil");
  assert.equal(f.joinNames(["Emil", "Sofi"]), "Emil y Sofi");
  assert.equal(f.joinNames(["Emil", "Sofi", "Juan"]), "Emil, Sofi y Juan");
  assert.equal(f.joinNames(["Emil", "Sofi", "Juan", "Caro", "Lu"]), "Emil, Sofi y 3 más");
});

test("botones de la ficha: Cómo llegar y Localizar en lima solo cuando alcanzan", () => {
  const now = Date.parse("2026-12-18T03:00:00Z");
  const fix = (ageMs, accuracy = 8) => ({ lat: -34.9, lng: -56.16, accuracy, at: new Date(now - ageMs).toISOString() });
  const member = (extra = {}) => ({
    userId: "u1", name: "Emil", username: "emil", avatarUrl: null, sharing: true, live: true,
    location: fix(5_000), uwbToken: "tok", lastSeenAt: null, ...extra,
  });
  const gps = (distance, uncertainty = 12) => ({ mode: "gps", distance, angle: 10, uncertainty });
  const uwbOk = { supported: true, denied: false, paused: false };
  const run = (m, reading, uwb = uwbOk) => f.personActions({ member: m, reading, nowMs: now, uwb });

  // Lejos con buen GPS: Cómo llegar sí, Localizar todavía no.
  let r = run(member(), gps(240));
  assert.equal(r.directions.ready, true);
  assert.equal(r.directions.sub, "Abre Mapas a pie");
  assert.equal(r.locate.ready, false);
  assert.equal(r.locate.sub, "Flecha exacta a menos de 30 m");

  // Cerca (25 m) con UWB en el teléfono: al revés.
  r = run(member(), gps(25, 10));
  assert.equal(r.directions.ready, false);
  assert.equal(r.directions.sub, "Está muy cerca para Mapas");
  assert.equal(r.locate.ready, true);

  // Entre 30 y 60 m: ninguno.
  r = run(member(), gps(45, 10));
  assert.equal(r.directions.ready, false);
  assert.equal(r.locate.ready, false);

  // Con lectura UWB, Localizar siempre (aunque sea con distancia extendida).
  r = run(member(), { mode: "uwb", distance: 70, angle: null, uncertainty: null });
  assert.equal(r.locate.ready, true);
  assert.equal(r.directions.ready, false);

  // Sin UWB (Android, web): Localizar nunca en lima.
  r = run(member(), gps(10, 8), { supported: false, denied: false, paused: false });
  assert.equal(r.locate.ready, false);
  assert.match(r.locate.sub, /no tiene UWB/);
  // UWB pausado por iOS o permiso negado.
  assert.equal(run(member(), gps(10, 8), { ...uwbOk, paused: true }).locate.ready, false);
  assert.equal(run(member(), gps(10, 8), { ...uwbOk, denied: true }).locate.ready, false);
  // Sin root abierto del otro lado.
  assert.equal(run(member({ live: false }), gps(10, 8)).locate.sub, "Necesita root abierto en su teléfono");
  // Bloqueado en la fiesta: responde.
  r = run(member({ lockedOnly: true }), gps(12, 8));
  assert.equal(r.locate.ready, true);
  assert.equal(r.locate.sub, "Responde aunque esté bloqueado");

  // GPS impreciso lejos (distancia menor al doble del error): Mapas no.
  assert.equal(run(member(), gps(90, 60)).directions.sub, "El GPS todavía no es preciso");
  // Ubicación vieja de alguien que ya no tiene root abierto.
  r = run(member({ live: false, location: fix(4 * 60_000) }), gps(300));
  assert.equal(r.directions.ready, false);
  assert.equal(r.directions.sub, "Ubicación de hace 4 min");
  // Con root abierto y el teléfono quieto, una lectura de hace minutos sigue valiendo.
  assert.equal(run(member({ location: fix(4 * 60_000) }), gps(300)).directions.ready, true);
  // Sin tu ubicación: depende de la precisión de la suya.
  assert.equal(run(member(), { mode: "gps", distance: null, angle: null, uncertainty: null }).directions.ready, true);
  assert.equal(run(member({ location: fix(5_000, 80) }), { mode: "gps", distance: null, angle: null, uncertainty: null }).directions.ready, false);
  // Sin ubicación.
  assert.equal(run(member({ location: null, sharing: false, live: false }), gps(null)).directions.sub, "No comparte su ubicación");
});

test("una sesión cuyos tokens ya midieron no se rearma por volver a correrla (por ejemplo, con la cámara)", () => {
  const base = { startedAt: 20_000, nowMs: 40_000, stallMs: 15_000, gpsMinDistance: null };
  // Midió antes de volver a correrla, con los mismos tokens: no se rearma.
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 12_000, pairBornAt: 10_000 }), false);
  // Los tokens son nuevos (llegó otro del amigo) y nunca midió con ellos: se rearma como antes.
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 12_000, pairBornAt: 15_000 }), true);
  // Sin el dato, igual que antes.
  assert.equal(f.shouldResetStalledUwb({ ...base, lastReadingAt: 12_000 }), true);
});

test("la cámara que frena una sesión que ya medía se saca sin rearmar todo", () => {
  const base = { camera: true, startedAt: 20_000, lastReadingAt: 18_000, pairBornAt: 10_000 };
  assert.equal(f.cameraStalled({ ...base, nowMs: 20_000 + f.UWB_CAMERA_STALL_MS }), true);
  // Todavía no pasó el tiempo.
  assert.equal(f.cameraStalled({ ...base, nowMs: 20_000 + f.UWB_CAMERA_STALL_MS - 1 }), false);
  // Midió con la cámara.
  assert.equal(f.cameraStalled({ ...base, lastReadingAt: 21_000, nowMs: 40_000 }), false);
  // Sin cámara, o con tokens que nunca midieron (eso es el rearmado de siempre).
  assert.equal(f.cameraStalled({ ...base, camera: false, nowMs: 40_000 }), false);
  assert.equal(f.cameraStalled({ ...base, lastReadingAt: 0, nowMs: 40_000 }), false);
  assert.equal(f.cameraStalled({ ...base, pairBornAt: 19_000, nowMs: 40_000 }), false);
});

test("UWB se arma primero con quien buscás, después con quien te busca y antes con quien está cerca, con tope", () => {
  const m = (userId, extra = {}) => ({ userId, live: true, uwbToken: null, gpsMinDistance: 20, ...extra });
  const none = new Set();
  // Arrays del contexto de vm: se copian para comparar.
  const pick = (input) => [...f.pickUwbPeers(input)];
  // Sin buscar a nadie: conexión anticipada con los dos más cerca que tienen root abierto.
  assert.deepEqual(
    pick({ members: [m("a", { gpsMinDistance: 40 }), m("b", { gpsMinDistance: 5 }), m("c", { gpsMinDistance: 30 })], targetId: null, current: none }),
    ["b", "c"],
  );
  // Lejos, cerrado o con el teléfono bloqueado: no.
  assert.deepEqual(
    pick({
      members: [m("far", { gpsMinDistance: 200 }), m("closed", { live: false }), m("locked", { lockedOnly: true })],
      targetId: null,
      current: none,
    }),
    [],
  );
  // Sin GPS de alguno de los dos: se intenta igual, al final.
  assert.deepEqual(pick({ members: [m("x", { gpsMinDistance: null }), m("y")], targetId: null, current: none }), ["y", "x"]);
  // A quien buscás siempre primero, aunque esté bloqueado o lejos.
  assert.deepEqual(
    pick({ members: [m("b", { gpsMinDistance: 5 }), m("t", { gpsMinDistance: 150, lockedOnly: true })], targetId: "t", current: none }),
    ["t", "b"],
  );
  // Quien te busca pasa adelante de la conexión anticipada.
  assert.deepEqual(
    pick({
      members: [m("near", { gpsMinDistance: 2 }), m("s", { uwbToken: "T", searchingYou: true, gpsMinDistance: 50 }), m("t")],
      targetId: "t",
      current: none,
    }),
    ["t", "s"],
  );
  // Histéresis: a 70 m no se arma, pero si ya estaba armada se mantiene.
  assert.deepEqual(pick({ members: [m("e", { gpsMinDistance: 70 })], targetId: null, current: none }), []);
  assert.deepEqual(pick({ members: [m("e", { gpsMinDistance: 70 })], targetId: null, current: new Set(["e"]) }), ["e"]);
  // Con tres cerca, las que ya están armadas se quedan aunque el GPS ponga a otro un poco más cerca.
  assert.deepEqual(
    pick({ members: [m("a", { gpsMinDistance: 10 }), m("b", { gpsMinDistance: 12 }), m("c", { gpsMinDistance: 11 })], targetId: null, current: new Set(["a", "b"]) }),
    ["a", "b"],
  );
  // El tope es el del iPhone 11.
  assert.equal(f.UWB_MAX_SESSIONS, 2);
});

test("con quien UWB ya midió no se suelta: va antes de la anticipada y su distancia manda sobre la del GPS", () => {
  const m = (userId, extra = {}) => ({ userId, live: true, uwbToken: null, gpsMinDistance: 20, ...extra });
  const pick = (input) => [...f.pickUwbPeers(input)];
  const armed = new Set(["p"]);
  // El backend todavía no dice que tiene root abierto, pero UWB midió hace 20 s: se mantiene.
  assert.deepEqual(pick({ members: [m("p", { live: false, pinned: true, uwbDistance: 4, uwbAgeMs: 20_000 })], targetId: null, current: armed }), ["p"]);
  // Sin root abierto y sin lecturas hace más de un minuto: se suelta.
  assert.deepEqual(pick({ members: [m("p", { live: false, pinned: true, uwbDistance: 4, uwbAgeMs: 70_000 })], targetId: null, current: armed }), []);
  // El GPS lo pone a 150 m: ya midió, así que sigue (antes se soltaba pasados los 90 m).
  assert.deepEqual(pick({ members: [m("p", { gpsMinDistance: 150, pinned: true, uwbDistance: 6, uwbAgeMs: 120_000 })], targetId: null, current: armed }), ["p"]);
  // Sin haber medido en esta visita, una lectura UWB reciente igual manda sobre el GPS para la anticipada.
  assert.deepEqual(pick({ members: [m("q", { gpsMinDistance: 150, uwbDistance: 6, uwbAgeMs: 5_000 })], targetId: null, current: new Set() }), ["q"]);
  // Va después de quien buscás y de quien te busca, y antes de la anticipada (con el tope de 2).
  assert.deepEqual(
    pick({ members: [m("near", { gpsMinDistance: 1 }), m("p", { pinned: true, gpsMinDistance: 40 }), m("t")], targetId: "t", current: new Set() }),
    ["t", "p"],
  );
  assert.deepEqual(
    pick({
      members: [m("p", { pinned: true }), m("s", { uwbToken: "T", searchingYou: true }), m("t")],
      targetId: "t",
      current: new Set(),
    }),
    ["t", "s"],
  );
  assert.equal(f.UWB_LIVE_MS, 60_000);
});

test("una sesión suspendida que ya midió se vuelve a correr con el mismo token; una que nunca midió se rearma", () => {
  const base = { suspendedForMs: 7_000, waitMs: 6_000, measured: true, visible: true, systemPaused: false };
  assert.equal(f.suspendedRecovery(base), "rerun");
  assert.equal(f.suspendedRecovery({ ...base, measured: false }), "rearm");
  assert.equal(f.suspendedRecovery({ ...base, suspendedForMs: 2_000 }), "wait");
  // En segundo plano iOS suspende todo: se espera a volver.
  assert.equal(f.suspendedRecovery({ ...base, visible: false }), "wait");
  // Pausada por el sistema (Bluetooth apagado): tiene su propia espera.
  assert.equal(f.suspendedRecovery({ ...base, systemPaused: true }), "wait");
});

test("los cortes de la señal dicen cuánto duraron, qué avisó iOS y qué hizo root", () => {
  const cut = { at: 10_000, durationMs: 4_200, ios: ["timeout", "timeout"], root: [], hidden: false };
  assert.equal(f.formatUwbCut(cut, 52_000), "hace 42 s · 4,2 s · iOS: timeout · volvió sola");
  assert.equal(
    f.formatUwbCut({ ...cut, ios: ["suspended"], root: ["retomada (mismo token)"], hidden: true }, 52_000),
    "hace 42 s · 4,2 s · iOS: suspended · root: retomada (mismo token) · página oculta",
  );
  assert.equal(f.formatUwbCut({ ...cut, durationMs: null, ios: [] }, 16_000), "hace 6 s · sigue cortado (6,0 s) · iOS no avisó");
});

test("la brújula en el diagnóstico dice el rumbo, cuánto hace y de dónde viene", () => {
  assert.equal(f.formatCompass(211.6, 400, true), "212° · hace 0 s · del teléfono");
  assert.equal(f.formatCompass(359.7, 45_000, false), "0° · hace 45 s · del navegador");
  assert.equal(f.formatCompass(null, null, true), "sin datos (del teléfono)");
  assert.equal(f.formatCompass(10, 300_000, true), "10° · hace 5 min · del teléfono");
});

test("dentro del error del GPS el rumbo se acerca de a poco a cada lectura, por el lado más corto", () => {
  const first = f.smoothBearing(undefined, 90);
  assert.deepEqual({ ...first }, { raw: 90, shown: 90 });
  // La misma lectura no cambia nada (mismo objeto: el radar no vuelve a renderizar).
  assert.equal(f.smoothBearing(first, 90), first);
  // Una lectura para el otro lado mueve un 35 %.
  assert.equal(Math.round(f.smoothBearing(first, 190).shown), 125);
  // Cruzando el norte va por el lado corto (350° → 10°: pasa por 0, no por 180).
  assert.equal(Math.round(f.smoothBearing({ raw: 350, shown: 350 }, 10).shown), 357);
});

test("el registro de la conexión da los tiempos desde el primer paso", () => {
  assert.equal(f.formatConnectionLog([]), null);
  assert.equal(
    f.formatConnectionLog([
      { label: "abriste Localizar", at: 1_000 },
      { label: "tu token", at: 1_120 },
      { label: "distancia", at: 6_200 },
    ]),
    "abriste Localizar → tu token +0,1 s → distancia +5,2 s",
  );
});
