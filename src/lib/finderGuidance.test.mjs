import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./finderGuidance.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
});
const g = exported;
// Lo que sale del vm tiene otro Object.prototype: se pasa a objetos de acá para comparar.
const plain = (value) => JSON.parse(JSON.stringify(value));

const uwb = (distance, angle = null) => ({ mode: "uwb", distance, angle, uncertainty: 0.1 });
const gps = (distance, angle = null, uncertainty = 12) => ({ mode: "gps", distance, angle, uncertainty });
const base = {
  uwbCapable: true,
  friendLive: true,
  uwbBlocked: false,
  openForMs: 0,
  gpsNoDirection: false,
  heldAngle: null,
  nowMs: 10_000,
  previous: null,
};

test("fases con UWB: alcance, flecha y Acá", () => {
  assert.deepEqual(plain(g.locateState({ ...base, reading: uwb(8) })), { phase: "ranging", angle: null });
  assert.deepEqual(plain(g.locateState({ ...base, reading: uwb(8, 35) })), { phase: "direction", angle: 35 });
  assert.equal(g.locateState({ ...base, reading: uwb(1.1, 5) }).phase, "here");
});

test("Acá tiene histéresis: entra a 1,2 m y sale pasado 1,6 m", () => {
  assert.equal(g.locateState({ ...base, reading: uwb(1.4, 5) }).phase, "direction");
  assert.equal(g.locateState({ ...base, reading: uwb(1.4, 5), previous: "here" }).phase, "here");
  assert.equal(g.locateState({ ...base, reading: uwb(1.7, 5), previous: "here" }).phase, "direction");
});

test("la flecha se sostiene 2 s si se pierde la dirección", () => {
  const held = { angle: -40, at: 9_000 };
  assert.deepEqual(plain(g.locateState({ ...base, reading: uwb(6), heldAngle: held })), { phase: "direction", angle: -40 });
  assert.equal(g.locateState({ ...base, reading: uwb(6), heldAngle: held, nowMs: 11_500 }).phase, "ranging");
});

test("sin lecturas UWB ni dirección por GPS: conectando, después señal débil", () => {
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), gpsNoDirection: true }).phase, "connecting");
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), gpsNoDirection: true, openForMs: 6000 }).phase, "weak");
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), gpsNoDirection: true, uwbBlocked: true }).phase, "weak");
  assert.equal(g.locateState({ ...base, reading: { mode: "none", distance: null, angle: null, uncertainty: null } }).phase, "connecting");
});

test("UWB todavía sin conectar: la flecha de GPS mientras sigue intentando, si el GPS sabe para qué lado", () => {
  assert.deepEqual(plain(g.locateState({ ...base, reading: gps(20, 10) })), { phase: "gpsOnly", angle: 10 });
  assert.deepEqual(plain(g.locateState({ ...base, reading: gps(20, 10), openForMs: 9000 })), { phase: "gpsOnly", angle: 10 });
  // Más cerca que el doble del error (o sin brújula): la O, porque una flecha de GPS ahí mentiría.
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), gpsNoDirection: true }).phase, "connecting");
  assert.equal(g.locateState({ ...base, reading: gps(20, null) }).phase, "connecting");
  // Con la primera lectura pasa sola a la flecha exacta.
  assert.deepEqual(plain(g.locateState({ ...base, reading: uwb(18, -12), previous: "gpsOnly" })), { phase: "direction", angle: -12 });
});

test("si se corta UWB, se sostiene la última lectura y la flecha sigue girando con el teléfono", () => {
  const lastUwb = { distance: 6, at: 9_000 };
  // Dirección a 30° con la brújula en 90°: en el mundo, 120°.
  const heldAngle = { angle: 30, at: 8_800, bearing: 120 };
  const cut = { ...base, reading: gps(25, -60), lastUwb, heldAngle, heading: 100 };
  // Al segundo: la misma flecha, girada con el teléfono (ahora mira a 100°: queda a 20° a la derecha).
  assert.deepEqual(plain(g.locateState({ ...cut, nowMs: 10_000 })), { phase: "direction", angle: 20, held: { fade: 0, distance: 6 } });
  // Se va apagando hasta los 8 s.
  const fading = g.locateState({ ...cut, nowMs: 15_000 });
  assert.equal(fading.phase, "direction");
  assert.ok(fading.held.fade > 0.5 && fading.held.fade < 1);
  // Sin brújula queda el ángulo que tenía.
  assert.equal(g.locateState({ ...cut, heading: null, nowMs: 10_000 }).angle, 30);
  // Si cuando se cortó no tenía dirección, sigue solo la distancia.
  assert.equal(g.locateState({ ...cut, heldAngle: { angle: 30, at: 5_000 }, nowMs: 10_000 }).phase, "ranging");
  // Pasado el sostén, "Recuperando la señal…" (ni "Conectando" ni el GPS) hasta los 30 s; después, el GPS.
  assert.deepEqual(plain(g.locateState({ ...cut, nowMs: 18_000, openForMs: 20_000 })), {
    phase: "reconnecting",
    angle: null,
    held: { fade: 1, distance: 6 },
  });
  assert.equal(g.locateState({ ...cut, nowMs: 40_000, openForMs: 40_000 }).phase, "gpsOnly");
  // El GPS dice que se alejaron de verdad (más de 30 m aun restando el error): manda el GPS.
  assert.equal(g.locateState({ ...cut, reading: gps(60, -60, 12), nowMs: 10_000 }).phase, "gpsOnly");
  // Con el amigo sin root abierto no se espera la señal (sí en los primeros segundos: el backend avisa tarde).
  assert.equal(g.locateState({ ...cut, friendLive: false, nowMs: 18_000 }).phase, "notLive");
  assert.equal(g.locateState({ ...cut, friendLive: false, nowMs: 10_000 }).phase, "direction");
  // "Acá" también se sostiene.
  assert.equal(g.locateState({ ...cut, lastUwb: { distance: 1, at: 9_000 }, previous: "here", nowMs: 10_000 }).phase, "here");
  // Una lectura nueva sale del sostén en el acto.
  assert.deepEqual(plain(g.locateState({ ...cut, reading: uwb(5, -15), nowMs: 12_000 })), { phase: "direction", angle: -15 });
});

test("lejos por GPS, aunque haya UWB, va la flecha de GPS", () => {
  assert.deepEqual(plain(g.locateState({ ...base, reading: gps(80, -30) })), { phase: "gpsOnly", angle: -30 });
  // Sin dirección de GPS no se muestra una flecha que mentiría.
  assert.equal(g.locateState({ ...base, reading: gps(80, -30), gpsNoDirection: true }).phase, "connecting");
});

test("sin UWB en este teléfono: siempre GPS", () => {
  assert.deepEqual(plain(g.locateState({ ...base, uwbCapable: false, reading: gps(12, 50) })), { phase: "gpsOnly", angle: 50 });
  assert.deepEqual(plain(g.locateState({ ...base, uwbCapable: false, reading: gps(12, 50), gpsNoDirection: true })), { phase: "gpsOnly", angle: null });
});

test("amigo sin root abierto", () => {
  assert.equal(g.locateState({ ...base, friendLive: false, reading: gps(140, 10) }).phase, "notLive");
  // Una lectura UWB fresca prueba que está ahí.
  assert.equal(g.locateState({ ...base, friendLive: false, reading: uwb(5, 10) }).phase, "direction");
});

test("lado con histéresis en adelante", () => {
  assert.equal(g.sideFor(10, null), "ahead");
  assert.equal(g.sideFor(-22, null), "left");
  assert.equal(g.sideFor(22, "ahead"), "ahead");
  assert.equal(g.sideFor(26, "ahead"), "right");
  assert.equal(g.sideFor(160, null), "back");
  assert.equal(g.sideFor(-170, null), "back");
  assert.equal(g.sideFor(350, null), "ahead");
});

test("el color entra entre 40° y 20°", () => {
  assert.equal(g.greenness("direction", 10), 1);
  assert.equal(g.greenness("direction", -45), 0);
  const mid = g.greenness("direction", 30);
  assert.ok(mid > 0.4 && mid < 0.6);
  assert.equal(g.greenness("here", null), 1);
  assert.equal(g.greenness("gpsOnly", 0), 0);
});

test("el lado y el color siguen a la flecha dibujada", () => {
  // La prueba del 20/12: la flecha a -62° (izquierda) tiene que decir "a tu izquierda" y sin lima.
  assert.deepEqual(plain(g.shownArrow(-62, "right")), { side: "left", green: 0 });
  // Al girar hacia el amigo: a la derecha sin color, adelante con todo el color.
  assert.deepEqual(plain(g.shownArrow(55, "left")), { side: "right", green: 0 });
  assert.deepEqual(plain(g.shownArrow(8, "right")), { side: "ahead", green: 1 });
  // "adelante" no parpadea en el borde (sale recién pasados los 25°), y el color ya se va yendo.
  const edge = g.shownArrow(23, "ahead");
  assert.equal(edge.side, "ahead");
  assert.ok(edge.green > 0.8 && edge.green < 1);
  assert.equal(g.shownArrow(-27, "ahead").side, "left");
});

test("distancias en metros", () => {
  assert.equal(g.formatLocateDistance(37.4), "37 m");
  assert.equal(g.formatLocateDistance(3.44), "3,4 m");
  assert.equal(g.formatLocateDistance(9.96), "10,0 m");
  assert.equal(g.formatLocateDistance(46, true), "~46 m");
});

const copyBase = {
  name: "Sofi",
  side: null,
  uwbCapable: true,
  blocker: null,
  hint: null,
  trend: null,
  vertical: null,
  noCompass: false,
  calculating: false,
  ago: null,
};

test("textos de cada fase", () => {
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "connecting", reading: gps(46, 10) })), {
    distance: "~46 m",
    indication: null,
    lead: "Conectando con Sofi…",
    lines: ["Dejá root abierto hasta que aparezca la flecha."],
  });
  const weak = g.locateCopy({ ...copyBase, phase: "weak", reading: gps(8, null, 20) });
  assert.equal(weak.distance, "< 20 m");
  assert.equal(weak.lead, "Dentro del alcance");
  assert.equal(g.locateCopy({ ...copyBase, phase: "weak", blocker: "Prendé el Bluetooth.", reading: gps(8) }).lines[0], "Prendé el Bluetooth.");
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "ranging", reading: uwb(27) })).lines, ["Movete en otro sentido."]);
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "ranging", trend: "closer", reading: uwb(27) })).lines, ["Más cerca: seguí así."]);
  const dir = g.locateCopy({ ...copyBase, phase: "direction", side: "right", vertical: "above", reading: uwb(24, 60) });
  assert.equal(dir.distance, "24 m");
  assert.equal(dir.indication, "a tu derecha");
  assert.equal(dir.lines.length, 1);
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "here", reading: uwb(0.8) })), { distance: null, indication: "Acá", lead: null, lines: [] });
  assert.equal(g.locateCopy({ ...copyBase, phase: "notLive", ago: "hace 6 min", reading: gps(140) }).lines[0], "Su ubicación es de hace 6 min.");
  assert.equal(g.locateCopy({ ...copyBase, phase: "notLive", ago: "ahora", reading: gps(140) }).lines[0], "Su ubicación es de recién.");
  assert.equal(g.locateCopy({ ...copyBase, phase: "gpsOnly", calculating: true, reading: gps(140) }).lead, "Estamos calculando la ubicación…");
  assert.equal(g.locateCopy({ ...copyBase, phase: "gpsOnly", uwbCapable: false, reading: gps(58, -35, 18) }).lines[0], "Por GPS, ±18 m. Acercate y mirá alrededor.");
  // Con UWB: la flecha de GPS mientras sigue buscando la exacta.
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "gpsOnly", reading: gps(22, 15, 9) })).lines, ["Por GPS, ±9 m.", "Buscando la flecha exacta…"]);
  assert.equal(g.locateCopy({ ...copyBase, phase: "gpsOnly", reading: gps(80, 15, 9) }).lines[1], "Más cerca pasa sola a la flecha exacta.");
  assert.equal(g.locateCopy({ ...copyBase, phase: "gpsOnly", blocker: "Prendé el Bluetooth.", reading: gps(22, 15) }).lines[1], "Prendé el Bluetooth.");
  // Se cortó la señal UWB: la última distancia, aproximada.
  assert.deepEqual(plain(g.locateCopy({ ...copyBase, phase: "reconnecting", hadArrow: true, reading: uwb(6.2) })), {
    distance: "~6,2 m",
    indication: null,
    lead: "Recuperando la señal…",
    lines: ["Seguí apuntando para donde estaba."],
  });
  assert.equal(g.locateCopy({ ...copyBase, phase: "reconnecting", reading: uwb(6.2) }).lines[0], "Quedate por donde estabas: suele volver sola.");
});

test("el texto de estado no cambia más seguido que cada 2 s, salvo al llegar la flecha o el check", () => {
  assert.equal(g.canSwapCopy({ lastSwapAt: null, nowMs: 0, fromPhase: null, toPhase: "weak" }), true);
  assert.equal(g.canSwapCopy({ lastSwapAt: 1000, nowMs: 2000, fromPhase: "connecting", toPhase: "weak" }), false);
  assert.equal(g.canSwapCopy({ lastSwapAt: 1000, nowMs: 3000, fromPhase: "connecting", toPhase: "weak" }), true);
  assert.equal(g.canSwapCopy({ lastSwapAt: 1000, nowMs: 1100, fromPhase: "ranging", toPhase: "direction" }), true);
  assert.equal(g.canSwapCopy({ lastSwapAt: 1000, nowMs: 1100, fromPhase: "direction", toPhase: "here" }), true);
  assert.equal(g.canSwapCopy({ lastSwapAt: 1000, nowMs: 1100, fromPhase: "direction", toPhase: "direction" }), true);
});

test("vibraciones", () => {
  assert.equal(g.hapticFor(null, { phase: "direction", side: "ahead" }), null);
  assert.equal(g.hapticFor({ phase: "ranging", side: null }, { phase: "direction", side: "right" }), "selection");
  assert.equal(g.hapticFor({ phase: "direction", side: "right" }, { phase: "direction", side: "right" }), null);
  assert.equal(g.hapticFor({ phase: "direction", side: "right" }, { phase: "direction", side: "ahead" }), "medium");
  assert.equal(g.hapticFor({ phase: "direction", side: "ahead" }, { phase: "direction", side: "left" }), "selection");
  assert.equal(g.hapticFor({ phase: "direction", side: "ahead" }, { phase: "here", side: null }), "success");
  assert.equal(g.hapticFor({ phase: "here", side: null }, { phase: "here", side: null }), null);
});

test("Cómo llegar: Apple Maps en iPhone, Google Maps en lo demás", () => {
  assert.equal(g.directionsUrl(-34.9101, -56.16, "ios"), "https://maps.apple.com/?daddr=-34.910100,-56.160000&dirflg=w");
  assert.equal(
    g.directionsUrl(-34.9101, -56.16, "other"),
    "https://www.google.com/maps/dir/?api=1&destination=-34.910100,-56.160000&travelmode=walking",
  );
});
