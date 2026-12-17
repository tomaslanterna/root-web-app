import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./finderPermissions.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
});
const f = exported;

const all = (state) => ({ location: state, nearby: state, bluetooth: state, camera: state, notifications: state });

test("lista solo lo que falta, en orden", () => {
  assert.equal(f.missingFinderPermissions(all("granted")).length, 0);
  assert.equal(f.missingFinderPermissions(all("unavailable")).length, 0);
  const missing = f.missingFinderPermissions({
    location: "granted",
    nearby: "denied",
    bluetooth: "off",
    camera: "prompt",
    notifications: "prompt",
  });
  assert.deepEqual([...missing.map((m) => `${m.kind}:${m.state}`)], [
    "nearby:denied",
    "bluetooth:off",
    "camera:prompt",
    "notifications:prompt",
  ]);
});

test("el botón pide primero, después manda a Ajustes y al final al Bluetooth", () => {
  assert.equal(f.finderPermissionsAction([]), null);
  assert.equal(f.finderPermissionsAction([{ kind: "location", state: "denied" }, { kind: "camera", state: "prompt" }]), "request");
  assert.equal(f.finderPermissionsAction([{ kind: "location", state: "denied" }]), "settings");
  assert.equal(f.finderPermissionsAction([{ kind: "location", state: "denied" }, { kind: "bluetooth", state: "off" }]), "settings");
  assert.equal(f.finderPermissionsAction([{ kind: "bluetooth", state: "prompt" }]), "request");
  assert.equal(f.finderPermissionsAction([{ kind: "bluetooth", state: "off" }]), "bluetooth");
  assert.equal(f.finderPermissionsAction([{ kind: "bluetooth", state: "check" }]), "bluetooth");
});

test("Bluetooth: apagado se pide prender; sin poder saberlo, solo si iOS pausa UWB", () => {
  assert.equal(f.bluetoothPermissionState("on", true), "granted");
  assert.equal(f.bluetoothPermissionState("off", false), "off");
  assert.equal(f.bluetoothPermissionState("prompt", false), "prompt");
  // Sin permiso de Bluetooth o build viejo: no se molesta, salvo que iOS esté pausando UWB (17/12, iPhone 15).
  assert.equal(f.bluetoothPermissionState("denied", false), "unavailable");
  assert.equal(f.bluetoothPermissionState("unknown", false), "unavailable");
  assert.equal(f.bluetoothPermissionState(null, false), "unavailable");
  assert.equal(f.bluetoothPermissionState("denied", true), "check");
  assert.equal(f.bluetoothPermissionState(null, true), "check");
});

test("textos y etiquetas", () => {
  for (const kind of f.FINDER_PERMISSION_ORDER) assert.ok(f.FINDER_PERMISSION_COPY[kind].title);
  assert.match(f.finderPermissionBody({ kind: "bluetooth", state: "off" }), /Centro de control/);
  assert.match(f.finderPermissionBody({ kind: "bluetooth", state: "check" }), /Centro de control/);
  assert.equal(f.finderPermissionBody({ kind: "bluetooth", state: "prompt" }), f.FINDER_PERMISSION_COPY.bluetooth.body);
  assert.equal(f.finderPermissionBadge("prompt"), "Falta");
  assert.equal(f.finderPermissionBadge("denied"), "Negado");
  assert.equal(f.finderPermissionBadge("off"), "Apagado");
  assert.equal(f.finderPermissionBadge("check"), "Revisar");
  assert.deepEqual([...f.missingKey([{ kind: "bluetooth", state: "check" }])], ["bluetooth:check"]);
});
