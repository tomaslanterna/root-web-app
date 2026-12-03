import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./shareCore.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exported });
const { runShare, LINK_COPIED_MESSAGE } = exported;
const data = { title: "@emil en root", url: "https://www.estoesroot.com/profile/emil" };

function deps(overrides = {}) {
  const calls = { copied: [], toasts: [], shared: 0 };
  return {
    calls,
    deps: {
      copy: async (text) => { calls.copied.push(text); return true; },
      notify: (message) => calls.toasts.push(message),
      ...overrides(calls),
    },
  };
}
const err = (name, message = "") => Object.assign(new Error(message), { name });

test("en la app abre el menú nativo y no copia nada", async () => {
  const { calls, deps: d } = deps((c) => ({ nativeShare: async () => { c.shared++; }, webShare: async () => assert.fail("no debería usar el del navegador") }));
  assert.equal(await runShare(data, d), "shared");
  assert.equal(calls.shared, 1);
  assert.deepEqual(calls.copied, []);
  assert.deepEqual(calls.toasts, []);
});

test("cerrar el menú no copia ni muestra avisos (ni tick)", async () => {
  for (const error of [err("AbortError"), new Error("Share canceled"), err("Error", "share cancelled")]) {
    const { calls, deps: d } = deps(() => ({ nativeShare: async () => { throw error; } }));
    assert.equal(await runShare(data, d), "cancelled");
    assert.deepEqual(calls.copied, []);
    assert.deepEqual(calls.toasts, []);
  }
});

test("un segundo toque con el menú abierto no hace nada", async () => {
  const { calls, deps: d } = deps(() => ({ webShare: async () => { throw err("InvalidStateError"); } }));
  assert.equal(await runShare(data, d), "busy");
  assert.deepEqual(calls.copied, []);
  assert.deepEqual(calls.toasts, []);
});

test("sin menú de compartir copia el link y avisa 'Link copiado'", async () => {
  const { calls, deps: d } = deps(() => ({}));
  assert.equal(await runShare(data, d), "copied");
  assert.deepEqual(calls.copied, [data.url]);
  assert.deepEqual(calls.toasts, [LINK_COPIED_MESSAGE]);
});

test("si el sistema rechaza el menú (no es cancelar), copia y avisa", async () => {
  const { calls, deps: d } = deps(() => ({ webShare: async () => { throw err("NotAllowedError"); } }));
  assert.equal(await runShare(data, d), "copied");
  assert.deepEqual(calls.toasts, [LINK_COPIED_MESSAGE]);
});

test("si tampoco se puede copiar, lo dice", async () => {
  const { calls, deps: d } = deps(() => ({ copy: async () => false }));
  assert.equal(await runShare(data, d), "failed");
  assert.equal(calls.toasts.length, 1);
  assert.notEqual(calls.toasts[0], LINK_COPIED_MESSAGE);
});
