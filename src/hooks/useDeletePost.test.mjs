import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

/** Carga un módulo TS con dependencias falsas (por ruta de import). */
function load(file, deps = {}, globals = {}) {
  const exported = {};
  const source = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(source, { exports: exported, require: (name) => deps[name] ?? {}, ...globals });
  return exported;
}

test("postsApi.deletePost usa DELETE /v1/posts/{id} con el id escapado", async () => {
  const calls = [];
  const api = { delete: async (url) => { calls.push(url); return { data: undefined }; } };
  const { postsApi } = load("../services/posts.ts", { "@/lib/api": { api }, "./api": { api } });
  assert.equal(await postsApi.deletePost("a/b"), undefined);
  assert.deepEqual(calls, ["/v1/posts/a%2Fb"]);
});

test("deletePostErrorMessage: 404 cuenta como eliminada y el resto da un mensaje", () => {
  const { deletePostErrorMessage } = load("./useDeletePost.ts");
  assert.equal(deletePostErrorMessage(404), null);
  assert.match(deletePostErrorMessage(403), /Solo podés eliminar tus publicaciones/);
  assert.match(deletePostErrorMessage(405), /Todavía no se puede eliminar/);
  assert.match(deletePostErrorMessage(500), /Revisá tu conexión/);
  assert.match(deletePostErrorMessage(undefined), /Revisá tu conexión/);
});

test("forgetLocalPost saca la publicación de todas las copias locales y deja lo demás", () => {
  const store = new Map([
    ["root_user_posts_ana", JSON.stringify([{ id: "1" }, { id: "2" }])],
    ["root_user_posts_beto", JSON.stringify([{ id: "1" }])],
    ["root_user_posts_roto", "{no es json"],
    ["otra_cosa", JSON.stringify([{ id: "1" }])],
  ]);
  const localStorage = {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  const { forgetLocalPost } = load("../lib/localPosts.ts", {}, { window: {}, localStorage });
  forgetLocalPost("1");
  assert.deepEqual(JSON.parse(store.get("root_user_posts_ana")), [{ id: "2" }]);
  assert.deepEqual(JSON.parse(store.get("root_user_posts_beto")), []);
  assert.equal(store.get("root_user_posts_roto"), "{no es json");
  assert.deepEqual(JSON.parse(store.get("otra_cosa")), [{ id: "1" }]);
});

test("useDeletePost limpia las copias locales y avisa a las pantallas abiertas", () => {
  const source = read("./useDeletePost.ts");
  assert.match(source, /useMutation\(postsApi\.deletePost\)/);
  assert.match(source, /forgetLocalPost\(postId\)/);
  assert.match(source, /dispatchEvent\(new CustomEvent\(POST_DELETED_EVENT/);
});

test("en tu publicación el menú ⋯ ofrece Eliminar publicación en rojo con confirmación", () => {
  const page = read("../app/posts/[id]/page.tsx");
  // El botón ⋯ se ve siempre (antes solo en publicaciones ajenas).
  assert.doesNotMatch(page, /rightActions=\{!isMyPost/);
  assert.match(page, /isMyPost \? \[\s*\{\s*id: "delete",\s*label: "Eliminar publicación",\s*icon: <Trash2 \/>,\s*destructive: true/);
  assert.match(page, /title="¿Eliminar publicación\?"/);
  assert.match(page, /variant="danger"/);
  assert.match(page, /deletePost\(post\.id\)/);
  // Las publicaciones ajenas siguen con Denunciar.
  assert.match(page, /label: "Denunciar publicación"/);
});

test("el perfil abierto saca la publicación eliminada de la grilla", () => {
  const profile = read("../app/profile/[username]/page.tsx");
  assert.match(profile, /addEventListener\(POST_DELETED_EVENT/);
  assert.match(profile, /removeEventListener\(POST_DELETED_EVENT/);
});
