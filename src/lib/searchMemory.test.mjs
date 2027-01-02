import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const stored = new Map();
globalThis.sessionStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, String(value)),
  removeItem: (key) => stored.delete(key),
};

let load = 0;
/** Como recargar la página: módulo nuevo, mismo sessionStorage. */
const reload = () => import(`./searchMemory.ts?${++load}`);

beforeEach(() => stored.clear());

test("al volver están el texto, la pestaña y los resultados", async () => {
  const memory = await reload();
  const results = { tab: "eventos", query: "punta", items: [{ id: "a" }] };
  memory.updateSearch({ query: "punta", searched: "punta", tab: "eventos", results });
  assert.deepEqual(memory.getSearch(), { query: "punta", searched: "punta", tab: "eventos", results });
});

test("tras una recarga se busca de nuevo lo mismo, sin guardar los resultados", async () => {
  const before = await reload();
  before.updateSearch({ query: "punta", tab: "eventos", results: { tab: "eventos", query: "punta", items: [{ id: "a" }] } });
  assert.deepEqual(JSON.parse(stored.get("root.search")), { query: "punta", tab: "eventos" });

  const after = await reload();
  assert.deepEqual(after.getSearch(), { query: "punta", searched: "punta", tab: "eventos", results: null });
  assert.equal(after.getServerSearch().query, "", "al hidratar tiene que ser igual al HTML del servidor");
});

test("borrar el texto también lo saca de lo guardado", async () => {
  const memory = await reload();
  memory.updateSearch({ query: "punta" });
  memory.updateSearch({ query: "" });
  assert.equal((await reload()).getSearch().query, "");
});

test("algo roto en el almacenamiento no rompe el buscador", async () => {
  for (const value of ["{", "null", '{"query":3,"tab":"eventos"}', '{"query":"a","tab":"otra"}']) {
    stored.set("root.search", value);
    assert.equal((await reload()).getSearch().query, "");
  }
});

test("al cerrar sesión no queda nada y la pantalla se entera", async () => {
  const memory = await reload();
  memory.updateSearch({ query: "mart" });
  let calls = 0;
  const unsubscribe = memory.subscribeSearch(() => calls++);
  memory.forgetSearch();
  unsubscribe();
  assert.equal(calls, 1);
  assert.equal(memory.getSearch().query, "");
  assert.equal(stored.has("root.search"), false);
});
