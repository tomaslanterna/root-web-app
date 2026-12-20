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

test("sin lecturas UWB: conectando, después señal débil", () => {
  assert.equal(g.locateState({ ...base, reading: gps(20, 10) }).phase, "connecting");
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), openForMs: 6000 }).phase, "weak");
  assert.equal(g.locateState({ ...base, reading: gps(20, 10), uwbBlocked: true }).phase, "weak");
  assert.equal(g.locateState({ ...base, reading: { mode: "none", distance: null, angle: null, uncertainty: null } }).phase, "connecting");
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
