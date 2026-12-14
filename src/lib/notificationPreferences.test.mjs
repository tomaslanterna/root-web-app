import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./notificationPreferences.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
  });
  return exported;
}

const all = (value) => ({ messages: value, events: value, social: value, crews: value, communities: value, activity: value, account: value });

test("allPreferencesEnabled: prendido solo si están todas", () => {
  const { allPreferencesEnabled } = load();
  assert.equal(allPreferencesEnabled(all(true)), true);
  assert.equal(allPreferencesEnabled(all(false)), false);
  assert.equal(allPreferencesEnabled({ ...all(true), account: false }), false);
});

test("una categoría que no vino del backend cuenta como prendida", () => {
  const { allPreferencesEnabled, enabledPreferenceCount } = load();
  const { account: _omit, ...rest } = all(true);
  assert.equal(allPreferencesEnabled(rest), true);
  assert.equal(enabledPreferenceCount({ ...rest, social: false }), 6);
});

test("withAllPreferences: prende o apaga todas y conserva otros campos", () => {
  const { withAllPreferences } = load();
  const mixed = { ...all(true), social: false, crews: false, extra: "x" };
  const on = withAllPreferences(mixed, true);
  assert.deepEqual({ ...on }, { ...all(true), extra: "x" });
  const off = withAllPreferences(mixed, false);
  assert.deepEqual({ ...off }, { ...all(false), extra: "x" });
  // No muta el original (sirve para volver atrás si falla el guardado).
  assert.equal(mixed.social, false);
  assert.equal(mixed.messages, true);
});

test("preferencesSummary: texto de la cabecera", () => {
  const { preferencesSummary } = load();
  assert.equal(preferencesSummary(all(true)), "Todas activadas");
  assert.equal(preferencesSummary(all(false)), "Todas desactivadas");
  assert.equal(preferencesSummary({ ...all(false), messages: true, events: true, social: true }), "3 de 7 activadas");
});
