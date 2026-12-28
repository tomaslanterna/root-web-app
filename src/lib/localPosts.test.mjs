import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(initial) {
  const store = new Map(Object.entries(initial));
  const localStorage = {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const source = readFileSync(new URL("./localPosts.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function("module", "exports", "window", "localStorage", outputText)(mod, mod.exports, {}, localStorage);
  return { lib: mod.exports, store };
}

const saved = { root_user_posts_ana: JSON.stringify([{ id: "borrada" }]), root_user_posts_beto: "[]", root_jwt_token: "t" };

test("con respuesta del backend no se muestra la copia: una foto borrada o moderada volvía a aparecer", () => {
  const { lib, store } = load(saved);
  assert.deepEqual(lib.takeLocalPosts("ana", true), []);
  assert.equal(store.has("root_user_posts_ana"), false);
});

test("sin respuesta del backend se muestra la copia", () => {
  const { lib, store } = load(saved);
  assert.deepEqual(lib.takeLocalPosts("ana", false), [{ id: "borrada" }]);
  assert.equal(store.has("root_user_posts_ana"), true);
});

test("al cerrar sesión no quedan copias de fotos en el teléfono", () => {
  const { lib, store } = load(saved);
  lib.forgetAllLocalPosts();
  assert.deepEqual([...store.keys()], ["root_jwt_token"]);
  const auth = readFileSync(new URL("../context/AuthContext.tsx", import.meta.url), "utf8");
  assert.match(auth, /const clearSession = useCallback\(\(\) => \{[^}]*forgetAllLocalPosts\(\)/);
});
