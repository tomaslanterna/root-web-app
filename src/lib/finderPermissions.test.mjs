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

const all = (state) => ({ location: state, nearby: state, camera: state, notifications: state });

test("lista solo lo que falta, en orden", () => {
  assert.equal(f.missingFinderPermissions(all("granted")).length, 0);
  assert.equal(f.missingFinderPermissions(all("unavailable")).length, 0);
  const missing = f.missingFinderPermissions({ location: "granted", nearby: "denied", camera: "prompt", notifications: "prompt" });
  assert.deepEqual([...missing.map((m) => `${m.kind}:${m.state}`)], ["nearby:denied", "camera:prompt", "notifications:prompt"]);
});

test("el botón pide primero y después manda a Ajustes", () => {
  assert.equal(f.finderPermissionsAction([]), null);
  assert.equal(f.finderPermissionsAction([{ kind: "location", state: "denied" }, { kind: "camera", state: "prompt" }]), "request");
  assert.equal(f.finderPermissionsAction([{ kind: "location", state: "denied" }]), "settings");
});

test("todos tienen texto", () => {
  for (const kind of f.FINDER_PERMISSION_ORDER) assert.ok(f.FINDER_PERMISSION_COPY[kind].title);
});
