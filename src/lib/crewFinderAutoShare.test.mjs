import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./crewFinderAutoShare.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const sandbox = { module: { exports: {} }, exports: {} };
sandbox.exports = sandbox.module.exports;
vm.runInNewContext(outputText, sandbox);
const lib = sandbox.module.exports;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), data };
}

test("guarda las crews por cuenta", () => {
  const storage = memoryStorage();
  assert.deepEqual([...lib.rememberAutoShare(storage, "u1", "c1", true)], ["c1"]);
  lib.rememberAutoShare(storage, "u1", "c2", true);
  lib.rememberAutoShare(storage, "u1", "c1", true);
  lib.rememberAutoShare(storage, "u2", "c9", true);
  assert.deepEqual([...lib.autoShareCrews(storage, "u1")], ["c1", "c2"]);
  assert.deepEqual([...lib.autoShareCrews(storage, "u2")], ["c9"]);
  lib.rememberAutoShare(storage, "u1", "c1", false);
  lib.rememberAutoShare(storage, "u1", "c2", false);
  assert.deepEqual([...lib.autoShareCrews(storage, "u1")], []);
  assert.equal(JSON.parse(storage.data.get(lib.AUTO_SHARE_KEY)).u1, undefined);
});

test("sin cuenta o con datos rotos no comparte nada", () => {
  assert.deepEqual([...lib.autoShareCrews(memoryStorage(), null)], []);
  assert.deepEqual([...lib.autoShareCrews(null, "u1")], []);
  assert.deepEqual([...lib.autoShareCrews(memoryStorage({ [lib.AUTO_SHARE_KEY]: "{roto" }), "u1")], []);
  assert.deepEqual([...lib.autoShareCrews(memoryStorage({ [lib.AUTO_SHARE_KEY]: '{"u1":"c1"}' }), "u1")], []);
  assert.deepEqual([...lib.autoShareCrews(memoryStorage({ [lib.AUTO_SHARE_KEY]: '{"u1":["c1",3]}' }), "u1")], ["c1"]);
});

test("más seguido con fiesta, poco sin fiesta o con error", () => {
  assert.equal(lib.nextAutoShareDelay({ crews: 2 }), lib.AUTO_SHARE_ACTIVE_MS);
  assert.equal(lib.nextAutoShareDelay({ crews: 0 }), lib.AUTO_SHARE_IDLE_MS);
  assert.equal(lib.nextAutoShareDelay("error"), lib.AUTO_SHARE_IDLE_MS);
  assert.equal(lib.nextAutoShareDelay("no-fix"), lib.AUTO_SHARE_IDLE_MS);
  assert.ok(lib.AUTO_SHARE_ACTIVE_MS >= 60_000, "no bajar sin pensar en la carga");
});

test("al volver a primer plano no repite un envío reciente", () => {
  assert.equal(lib.shouldSendOnResume(null, 1000), true);
  assert.equal(lib.shouldSendOnResume(1000, 1000 + lib.AUTO_SHARE_MIN_GAP_MS - 1), false);
  assert.equal(lib.shouldSendOnResume(1000, 1000 + lib.AUTO_SHARE_MIN_GAP_MS), true);
});

test("un solo sí para todas las crews, por cuenta", () => {
  const storage = memoryStorage();
  assert.equal(lib.shouldAutoShare(storage, "u1"), false);
  lib.rememberAutoShareAll(storage, "u1", true);
  assert.equal(lib.autoShareAll(storage, "u1"), true);
  assert.equal(lib.autoShareAll(storage, "u2"), false);
  // Sin ninguna crew anotada igual manda.
  assert.equal(lib.shouldAutoShare(storage, "u1"), true);
  lib.rememberAutoShareAll(storage, "u1", false);
  assert.equal(lib.shouldAutoShare(storage, "u1"), false);
  lib.rememberAutoShare(storage, "u1", "c1", true);
  assert.equal(lib.shouldAutoShare(storage, "u1"), true);
  assert.equal(lib.autoShareAll(memoryStorage({ [lib.AUTO_SHARE_ALL_KEY]: "{roto" }), "u1"), false);
});

test("aceptar compartir vale para esa cuenta y esa crew, no para otra que use el mismo teléfono", () => {
  const storage = memoryStorage({ "root.crewFinder.consent": "1" });
  assert.equal(lib.sharesOnOpen(storage, "u1", "c1", false), false, "la marca vieja no decía de quién era");
  lib.rememberFinderConsent(storage, "u1", "c1", true);
  assert.equal(lib.sharesOnOpen(storage, "u1", "c1", false), true);
  assert.equal(lib.sharesOnOpen(storage, "u2", "c1", false), false, "otra cuenta en el mismo teléfono");
  assert.equal(lib.sharesOnOpen(storage, null, "c1", true), false);
  lib.rememberFinderConsent(storage, "u1", "c1", false);
  assert.equal(lib.sharesOnOpen(storage, "u1", "c1", false), false);
});

test("abrir la crew de alguien que te sumó sin que lo sigas no comparte sola, aunque hayas dado el sí para todas", () => {
  const storage = memoryStorage();
  lib.rememberFinderConsent(storage, "u1", "c1", true);
  lib.rememberAutoShareAll(storage, "u1", true);
  // El backend manda autoShare=true en tus crews y false en las que quedaron afuera (te sumó alguien que no seguís).
  assert.equal(lib.sharesOnOpen(storage, "u1", "mia", true), true);
  assert.equal(lib.sharesOnOpen(storage, "u1", "extraña", false), false);
  assert.equal(lib.sharesOnOpen(storage, "u1", "extraña", undefined), false);
});

test("la pantalla de buscar decide con sharesOnOpen y nunca arranca sola por el link", () => {
  const hook = readFileSync(new URL("../hooks/useCrewFinder.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/crews/[id]/find/page.tsx", import.meta.url), "utf8");
  assert.match(hook, /if \(sharesOnOpen\(localStore\(\), userId, crewId, next\.autoShare\)\) setActive\(true\)/);
  assert.doesNotMatch(page, /void start\(\)/);
});
