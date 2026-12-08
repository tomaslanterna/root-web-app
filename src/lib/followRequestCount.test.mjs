import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./followRequestCount.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
    Number, Math, Set,
  });
  return exported;
}

test("parsePendingFollowRequests: número del resumen o null con un backend viejo", () => {
  const { parsePendingFollowRequests } = load();
  assert.equal(parsePendingFollowRequests({ data: [], total: 0, unreadCount: 0, pendingFollowRequests: 3 }), 3);
  assert.equal(parsePendingFollowRequests({ pendingFollowRequests: 0 }), 0);
  assert.equal(parsePendingFollowRequests({ data: [], total: 0, unreadCount: 0 }), null);
  assert.equal(parsePendingFollowRequests({ pendingFollowRequests: "3" }), null);
  assert.equal(parsePendingFollowRequests({ pendingFollowRequests: -1 }), null);
  assert.equal(parsePendingFollowRequests({ pendingFollowRequests: 1.5 }), null);
  assert.equal(parsePendingFollowRequests(null), null);
  assert.equal(parsePendingFollowRequests("oops"), null);
});

test("followRequestBadge: sin contador con 0 o sin dato, 99+ desde 100", () => {
  const { followRequestBadge } = load();
  assert.equal(followRequestBadge(null), null);
  assert.equal(followRequestBadge(0), null);
  assert.equal(followRequestBadge(7), "7");
  assert.equal(followRequestBadge(99), "99");
  assert.equal(followRequestBadge(100), "99+");
});

test("store: aceptar/rechazar baja el contador y no se mezcla entre cuentas", () => {
  const lib = load();
  let calls = 0;
  const unsubscribe = lib.subscribeFollowRequestCount(() => { calls += 1; });
  assert.equal(lib.getFollowRequestCount("ana"), null);

  lib.setFollowRequestCount("ana", 2);
  assert.equal(lib.getFollowRequestCount("ana"), 2);
  assert.equal(lib.getFollowRequestCount("bruno"), null, "otra cuenta no ve el contador de ana");

  lib.decrementFollowRequestCount("ana");
  assert.equal(lib.getFollowRequestCount("ana"), 1);
  lib.decrementFollowRequestCount("ana");
  lib.decrementFollowRequestCount("ana");
  assert.equal(lib.getFollowRequestCount("ana"), 0, "nunca baja de 0");

  // Un backend viejo (null) no pisa el número que ya se conocía.
  lib.setFollowRequestCount("ana", 5);
  lib.setFollowRequestCount("ana", null);
  assert.equal(lib.getFollowRequestCount("ana"), 5);

  // Bajar sin dato no inventa un número.
  lib.setFollowRequestCount("bruno", null);
  lib.decrementFollowRequestCount("bruno");
  assert.equal(lib.getFollowRequestCount("bruno"), null);

  const before = calls;
  lib.setFollowRequestCount("bruno", null);
  assert.equal(calls, before, "sin cambios no avisa");
  unsubscribe();
  lib.setFollowRequestCount("ana", 1);
  assert.equal(calls, before, "después de desuscribirse no avisa");
});
