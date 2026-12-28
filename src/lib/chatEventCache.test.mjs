import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const f = {};
const source = fs.readFileSync(new URL("./chatEventCache.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: f, Date, Map, Promise });
const notFound = (error) => error.status === 404;

test("un evento se pide una sola vez, también con pedidos a la vez", async () => {
  let calls = 0;
  const fetcher = async () => ({ n: ++calls });
  const [a, b] = await Promise.all([f.loadChatEvent("a", fetcher, notFound), f.loadChatEvent("a", fetcher, notFound)]);
  assert.equal(a, b);
  await f.loadChatEvent("a", fetcher, notFound);
  assert.equal(calls, 1);
  assert.equal(f.readChatEvent("a").n, 1);
  assert.equal(f.readChatEvent("a", Date.now() + f.CHAT_EVENT_MAX_AGE_MS + 1000), undefined);
});

test("un 404 se recuerda y un error de red se vuelve a probar", async () => {
  let calls = 0;
  const failing = (error) => async () => { calls++; throw error; };
  assert.equal(await f.loadChatEvent("b", failing({ status: 404 }), notFound), null);
  assert.equal(await f.loadChatEvent("b", failing({ status: 404 }), notFound), null);
  assert.equal(calls, 1);
  await assert.rejects(f.loadChatEvent("c", failing({ status: 500 }), notFound));
  assert.equal(f.readChatEvent("c"), undefined);
  assert.equal((await f.loadChatEvent("c", async () => ({ ok: true }), notFound)).ok, true);
});
