import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(new URL("./navDirection.ts", import.meta.url), "utf8");
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exportsObject, Date, setTimeout, clearTimeout });
const { markTabSwitch, isTabSwitchPending, clearTabSwitch, pageEnterAnimation, notePopNavigation, takePopNavigation } = exportsObject;

test("un toque en la barra marca el cambio de pestaña sin swipe hasta que se confirma", () => {
  assert.equal(isTabSwitchPending(1000), false);
  markTabSwitch(1000);
  assert.equal(isTabSwitchPending(1500), true);
  clearTabSwitch();
  assert.equal(isTabSwitchPending(1500), false);
});

test("si la navegación nunca llega, la marca vence sola y la próxima vuelve a deslizar", () => {
  markTabSwitch(1000);
  assert.equal(isTabSwitchPending(5999), true);
  assert.equal(isTabSwitchPending(6000), false);
});

const forward = { tabSwitch: false, back: false, skipped: false, reducedMotion: false, wide: false };

test("abrir una pantalla en el teléfono: la nueva entra desde la derecha moviendo solo translate y opacity", () => {
  const animation = pageEnterAnimation(forward);
  assert.deepEqual({ ...animation.keyframes[0] }, { translate: "28% 0", opacity: 0.6 });
  assert.deepEqual({ ...animation.keyframes[1] }, { translate: "0 0", opacity: 1 });
  assert.equal(animation.options.duration, 340);
  for (const frame of animation.keyframes) assert.deepEqual(Object.keys(frame).sort(), ["opacity", "translate"]);
});

test("en escritorio la pantalla nueva aparece con un fundido corto", () => {
  const animation = pageEnterAnimation({ ...forward, wide: true });
  assert.equal(animation.keyframes[0].opacity, 0);
  assert.equal(animation.options.duration, 220);
});

test("al volver en el teléfono la pantalla entra desde la izquierda", () => {
  const animation = pageEnterAnimation({ ...forward, back: true });
  assert.deepEqual({ ...animation.keyframes[0] }, { translate: "-28% 0", opacity: 0.6 });
});

test("pestañas, pantallas que se animan solas y movimiento reducido no se animan", () => {
  assert.equal(pageEnterAnimation({ ...forward, tabSwitch: true }), null);
  assert.equal(pageEnterAnimation({ ...forward, skipped: true }), null);
  assert.equal(pageEnterAnimation({ ...forward, back: true, skipped: true }), null);
  assert.equal(pageEnterAnimation({ ...forward, reducedMotion: true }), null);
});

test("una vuelta del historial cuenta solo para la pantalla a la que se volvió, y una sola vez", () => {
  assert.equal(takePopNavigation("/events"), false);
  notePopNavigation("/events");
  assert.equal(takePopNavigation("/events"), true);
  assert.equal(takePopNavigation("/events"), false);
  // El listener anotó la vuelta después de confirmarse la pantalla: la próxima, hacia otra, va hacia adelante.
  notePopNavigation("/events");
  assert.equal(takePopNavigation("/events/peligro-vol-13"), false);
});

test("si la pantalla se confirma dentro del popstate, cuenta como vuelta aunque el listener no haya corrido", () => {
  assert.equal(takePopNavigation("/events", "popstate"), true);
  assert.equal(takePopNavigation("/events", "click"), false);
});

test("compara rutas con y sin codificar", () => {
  notePopNavigation("/profile/jos%C3%A9");
  assert.equal(takePopNavigation("/profile/josé"), true);
});
