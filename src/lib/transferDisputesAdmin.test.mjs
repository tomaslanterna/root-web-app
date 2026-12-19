import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./transferDisputesAdmin.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported });
  return exported;
}

const d = load();
const now = Date.parse("2026-12-19T12:00:00Z");

test("quién ve el panel", () => {
  assert.equal(d.canReviewTransferDisputes({ role: "ADMIN" }, "admin"), true);
  assert.equal(d.canReviewTransferDisputes({ role: "admin" }, "all"), true);
  assert.equal(d.canReviewTransferDisputes({ role: "RRPP" }, "all"), false);
  assert.equal(d.canReviewTransferDisputes({ role: "ADMIN" }, "off"), false);
  assert.equal(d.canReviewTransferDisputes(null, "admin"), false);
});

test("motivo", () => {
  assert.equal(d.isValidResolutionNote("  "), false);
  assert.equal(d.isValidResolutionNote("QR usado"), true);
  assert.equal(d.isValidResolutionNote("x".repeat(1001)), false);
});

test("respuesta de quien vendió", () => {
  assert.equal(d.replyState({ createdAt: "", sellerReply: "hola" }, now), "replied");
  assert.equal(d.replyState({ createdAt: "", sellerReplyDueAt: "2026-12-20T00:00:00Z" }, now), "waiting");
  assert.equal(d.replyState({ createdAt: "", sellerReplyDueAt: "2026-12-18T00:00:00Z" }, now), "expired");
  assert.equal(d.replyState({ createdAt: "" }, now), "waiting");
});

test("orden de la lista", () => {
  const c = (id, dispute) => ({ id, dispute });
  const cases = [
    c("esperando-viejo", { createdAt: "2026-12-18T10:00:00Z", sellerReplyDueAt: "2026-12-20T10:00:00Z" }),
    c("respondido-nuevo", { createdAt: "2026-12-19T10:00:00Z", sellerReply: "x" }),
    c("vencido-viejo", { createdAt: "2026-12-16T10:00:00Z", sellerReplyDueAt: "2026-12-18T10:00:00Z" }),
    c("resuelto-viejo", { createdAt: "2026-12-10T10:00:00Z", resolution: "refund", resolvedAt: "2026-12-12T10:00:00Z" }),
    c("resuelto-nuevo", { createdAt: "2026-12-11T10:00:00Z", resolution: "release", resolvedAt: "2026-12-15T10:00:00Z" }),
  ];
  assert.deepEqual(
    JSON.parse(JSON.stringify(d.sortDisputeCases(cases, now).map((x) => x.id))),
    ["vencido-viejo", "respondido-nuevo", "esperando-viejo", "resuelto-nuevo", "resuelto-viejo"],
  );
});

test("textos", () => {
  assert.match(d.resolutionLabel("refund"), /devuelto/);
  assert.match(d.resolutionLabel("release"), /vendió/);
  assert.equal(d.resolutionLabel(null), "Abierto");
  assert.match(d.resolutionEffect("refund"), /devuelve el total/);
  assert.equal(d.shortId("0b6f6c1e-5a7d-4a51"), "0b6f6c1e");
});
