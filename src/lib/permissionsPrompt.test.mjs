import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./permissionsPrompt.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
    Array, Number, JSON,
  });
  return exported;
}

const all = (state) => ({ location: state, motion: state, health: state });

test("fromCapacitorState: prompt-with-rationale sigue siendo preguntable; lo desconocido no aplica", () => {
  const { fromCapacitorState } = load();
  assert.equal(fromCapacitorState("granted"), "granted");
  assert.equal(fromCapacitorState("denied"), "denied");
  assert.equal(fromCapacitorState("prompt"), "prompt");
  assert.equal(fromCapacitorState("prompt-with-rationale"), "prompt");
  assert.equal(fromCapacitorState(undefined), "unavailable");
});

test("fromMotionAuthStatus: CMAuthorizationStatus de iOS", () => {
  const { fromMotionAuthStatus } = load();
  assert.equal(fromMotionAuthStatus(0), "prompt");
  assert.equal(fromMotionAuthStatus(1), "denied");
  assert.equal(fromMotionAuthStatus(2), "denied");
  assert.equal(fromMotionAuthStatus(3), "granted");
  assert.equal(fromMotionAuthStatus(0, false), "unavailable");
  assert.equal(fromMotionAuthStatus(undefined), "unavailable");
});

test("fromHealthAuthorization: pasos ya autorizados (o ya preguntados en iOS) o falta preguntar", () => {
  const { fromHealthAuthorization } = load();
  assert.equal(fromHealthAuthorization(["steps"]), "granted");
  assert.equal(fromHealthAuthorization([]), "prompt");
  assert.equal(fromHealthAuthorization(undefined), "prompt");
});

test("androidNeedsActivityPermission: solo desde Android 10", () => {
  const { androidNeedsActivityPermission, androidMajorVersion } = load();
  const ua = (v) => `Mozilla/5.0 (Linux; Android ${v}; Pixel) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36`;
  assert.equal(androidMajorVersion(ua(14)), 14);
  assert.equal(androidNeedsActivityPermission(ua(9)), false);
  assert.equal(androidNeedsActivityPermission(ua(10)), true);
  assert.equal(androidNeedsActivityPermission(ua(15)), true);
  // Sin versión en el user agent se pide (es lo seguro en un teléfono nuevo).
  assert.equal(androidNeedsActivityPermission("Mozilla/5.0"), true);
});

test("pendingPermissions: en orden ubicación → actividad → salud, solo los sin responder", () => {
  const { pendingPermissions } = load();
  assert.deepEqual([...pendingPermissions(all("prompt"))], ["location", "motion", "health"]);
  assert.deepEqual([...pendingPermissions({ location: "granted", motion: "prompt", health: "unavailable" })], ["motion"]);
  assert.deepEqual([...pendingPermissions({ location: "denied", motion: "granted", health: "granted" })], []);
});

test("shouldShowPermissionsPrompt: una sola vez y solo si falta alguno", () => {
  const { shouldShowPermissionsPrompt } = load();
  assert.equal(shouldShowPermissionsPrompt(all("prompt"), false), true);
  assert.equal(shouldShowPermissionsPrompt(all("prompt"), true), false);
  assert.equal(shouldShowPermissionsPrompt({ location: "granted", motion: "denied", health: "unavailable" }, false), false);
  // Mientras se consulta el estado (null) no se muestra nada.
  assert.equal(shouldShowPermissionsPrompt(null, false), false);
});

test("missingPermissions: negados siempre; sin conceder después de la hoja también", () => {
  const { missingPermissions } = load();
  const state = { location: "denied", motion: "prompt", health: "unavailable" };
  assert.deepEqual([...missingPermissions(state, false)], ["location"]);
  assert.deepEqual([...missingPermissions(state, true)], ["location", "motion"]);
  assert.deepEqual([...missingPermissions(all("granted"), true)], []);
  assert.deepEqual([...missingPermissions(null, true)], []);
});

test("permissionsLabel: enumeración en castellano", () => {
  const { permissionsLabel } = load();
  assert.equal(permissionsLabel([]), "");
  assert.equal(permissionsLabel(["location"]), "la ubicación");
  assert.equal(permissionsLabel(["location", "motion"]), "la ubicación y la actividad física");
  assert.equal(permissionsLabel(["location", "motion", "health"]), "la ubicación, la actividad física y Salud");
});

test("fromHealthAvailability: en Android, Health Connect sin instalar o viejo se puede instalar", () => {
  const { fromHealthAvailability } = load();
  assert.equal(fromHealthAvailability({ available: true, platform: "android" }, "android"), null);
  assert.equal(fromHealthAvailability({ available: false, reason: "Health Connect needs an update." }, "android"), "install");
  assert.equal(fromHealthAvailability({ available: false, reason: "Health Connect is unavailable on this device." }, "android"), "unavailable");
  assert.equal(fromHealthAvailability({ available: false, reason: "HealthKit not available" }, "ios"), "unavailable");
  assert.equal(fromHealthAvailability(null, "android"), "unavailable");
});

test("install no se pide en la hoja ni cuenta como faltante en la fiesta", () => {
  const { pendingPermissions, shouldShowPermissionsPrompt, missingPermissions } = load();
  const state = { location: "granted", motion: "granted", health: "install" };
  assert.deepEqual([...pendingPermissions(state)], []);
  assert.equal(shouldShowPermissionsPrompt(state, false), false);
  assert.deepEqual([...missingPermissions(state, true)], []);
});

test("marca de la hoja: qué se pidió; 'done' de la primera versión cuenta como todo", () => {
  const { parsePromptedMark, serializePromptedMark } = load();
  const parse = (raw) => {
    const mark = parsePromptedMark(raw);
    return { prompted: mark.prompted, requested: [...mark.requested] };
  };
  assert.deepEqual(parse(null), { prompted: false, requested: [] });
  assert.deepEqual(parse(""), { prompted: false, requested: [] });
  assert.deepEqual(parse("done"), { prompted: true, requested: ["location", "motion", "health"] });
  assert.deepEqual(parse(serializePromptedMark(["health", "location"])), { prompted: true, requested: ["location", "health"] });
  assert.deepEqual(parse(serializePromptedMark([])), { prompted: true, requested: [] });
  assert.deepEqual(parse("{roto"), { prompted: true, requested: [] });
});

test("healthName: Health Connect en Android, Salud en iOS", () => {
  const { healthName } = load();
  assert.equal(healthName("android"), "Health Connect");
  assert.equal(healthName("ios"), "Salud");
});

test("holdPartyPermissionRequests: con la hoja sin responder la fiesta no pide permisos", () => {
  const { holdPartyPermissionRequests } = load();
  // Fuera de la app nativa nunca se espera.
  assert.equal(holdPartyPermissionRequests(all("prompt"), false, false), false);
  assert.equal(holdPartyPermissionRequests(null, false, false), false);
  // Todavía no se consultó el estado: se espera.
  assert.equal(holdPartyPermissionRequests(null, true, true), true);
  // La hoja tiene que salir (falta responder alguno y no se mostró): se espera a "Continuar".
  assert.equal(holdPartyPermissionRequests({ location: "granted", motion: "prompt", health: "prompt" }, false, true), true);
  // Ya se pasó por la hoja, o no falta nada: la fiesta sigue como siempre.
  assert.equal(holdPartyPermissionRequests(all("prompt"), true, true), false);
  assert.equal(holdPartyPermissionRequests(all("granted"), false, true), false);
  assert.equal(holdPartyPermissionRequests({ location: "denied", motion: "unavailable", health: "install" }, false, true), false);
});

// Con la hoja abierta solo se consulta el estado: pedir (o consultar el podómetro, que en iOS saca el diálogo de
// Motion) queda para "Continuar".
function functionBody(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `no se encontró ${signature}`);
  let depth = 0;
  for (let i = source.indexOf("{", start); i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`sin cierre: ${signature}`);
}

test("el chequeo de permisos es pasivo (JS y nativo iOS)", () => {
  const js = fs.readFileSync(new URL("./nativePermissions.ts", import.meta.url), "utf8");
  for (const signature of ["async function locationState", "async function motionState", "async function healthState"]) {
    assert.doesNotMatch(functionBody(js, signature), /request/i, signature);
  }
  const swift = fs.readFileSync(new URL("../../ios/App/App/SceneDelegate.swift", import.meta.url), "utf8");
  assert.doesNotMatch(
    functionBody(swift, "@objc func checkMotionPermission"),
    /queryPedometerData|startUpdates|requestMotionPermission/,
  );
});

test("notificaciones: van al final de la hoja la primera vez", () => {
  const { sheetPermissions } = load();
  const state = { location: "prompt", motion: "granted", health: "unavailable", notifications: "prompt" };
  assert.deepEqual([...sheetPermissions(state, false)], ["location", "notifications"]);
});

test("notificaciones: a quien ya pasó por la hoja se le muestra una vez más, solo con ellas", () => {
  const { sheetPermissions, shouldShowPermissionsPrompt, parsePromptedMark, serializePromptedMark, mergePromptedMark } =
    load();
  const state = { location: "granted", motion: "prompt", health: "prompt", notifications: "prompt" };
  // Marca vieja ("done" o JSON sin notificaciones): solo notificaciones, nunca los de la fiesta otra vez.
  assert.deepEqual([...sheetPermissions(state, parsePromptedMark("done"))], ["notifications"]);
  assert.deepEqual([...sheetPermissions(state, parsePromptedMark(serializePromptedMark(["location"])))], ["notifications"]);
  assert.deepEqual([...sheetPermissions(state, true)], ["notifications"]);
  // Después de pedirlas no vuelve a salir, aunque Android las deje en "prompt" tras un no.
  const merged = mergePromptedMark(parsePromptedMark("done"), ["notifications"]);
  assert.deepEqual([...merged], ["location", "motion", "health", "notifications"]);
  assert.equal(shouldShowPermissionsPrompt(state, parsePromptedMark(serializePromptedMark(merged))), false);
  // Ya concedidas o sin diálogo (Android 12 o anterior): no sale.
  assert.equal(shouldShowPermissionsPrompt({ ...state, notifications: "granted" }, true), false);
});

test("notificaciones: no cuentan para el aviso de la fiesta", () => {
  const { missingPermissions, permissionsLabel } = load();
  const state = { location: "granted", motion: "granted", health: "granted", notifications: "denied" };
  assert.deepEqual([...missingPermissions(state, true)], []);
  assert.equal(permissionsLabel(["notifications"]), "las notificaciones");
});
