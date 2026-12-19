import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./transferAfterPay.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported });
  return exported;
}

const a = load();
const now = Date.parse("2026-12-19T12:00:00Z");
const later = "2026-12-20T12:00:00Z";
const earlier = "2026-12-18T12:00:00Z";

test("fase después del pago por estado y rol", () => {
  const phase = (status, role, extra = {}, dispute = null) => a.afterPayPhase({ status, ...extra }, role, dispute, now);
  assert.equal(phase("PAID", "seller"), "deliver");
  assert.equal(phase("PAID", "buyer"), "wait_delivery");
  assert.equal(phase("TICKET_SENT", "seller"), "delivered");
  assert.equal(phase("TICKET_SENT", "buyer", { auto_complete_at: later }), "check_ticket");
  assert.equal(phase("TICKET_SENT", "buyer", { auto_complete_at: earlier }), "claim_closed");
  assert.equal(phase("TICKET_SENT", "buyer"), "check_ticket");
  assert.equal(phase("DISPUTED", "seller", {}, { sellerReplyDueAt: later }), "dispute_reply");
  assert.equal(phase("DISPUTED", "seller", {}, { sellerReplyDueAt: earlier }), "dispute_waiting");
  assert.equal(phase("DISPUTED", "seller", {}, { sellerReply: "ya está", sellerReplyDueAt: later }), "dispute_waiting");
  assert.equal(phase("DISPUTED", "seller", {}, null), "dispute_waiting");
  assert.equal(phase("DISPUTED", "buyer", {}, { sellerReplyDueAt: later }), "dispute_waiting");
  assert.equal(phase("COMPLETED", "buyer"), "completed");
  assert.equal(phase("REFUNDED", "seller"), "refunded");
  assert.equal(phase("CHARGEBACK", "seller"), "chargeback");
  assert.equal(phase("RESERVED", "buyer"), null);
  assert.equal(phase("PAID", "viewer"), null);
});

test("reclamos", () => {
  assert.equal(a.canOpenDispute({ status: "TICKET_SENT", auto_complete_at: later }, now), true);
  assert.equal(a.canOpenDispute({ status: "TICKET_SENT", auto_complete_at: earlier }, now), false);
  assert.equal(a.canOpenDispute({ status: "PAID" }, now), false);
  assert.equal(a.canReplyDispute({ sellerReplyDueAt: later }, now), true);
  assert.equal(a.canReplyDispute({ sellerReplyDueAt: later, resolution: "refund" }, now), false);
  assert.equal(a.canReplyDispute(null, now), false);
});

test("plazo en hora de Uruguay", () => {
  // 00:30 UTC del sábado 19/12 = 21:30 del viernes 18/12 en Montevideo.
  assert.equal(a.formatDeadline("2026-12-19T00:30:00Z"), "las 21:30 del viernes 18/12");
  assert.equal(a.formatDeadline(null), "");
  assert.equal(a.formatDeadline("no"), "");
});

test("entrega", () => {
  assert.match(a.deliveryInstructions("nominal", "Tickantel")[0], /Tickantel/);
  assert.match(a.deliveryInstructions("file", "")[0], /PDF/);
  assert.equal(a.deliveryNeedsFile("nominal"), false);
  assert.equal(a.deliveryNeedsFile("file"), true);
  assert.equal(a.deliveryNeedsFile(null), true);
});

test("tarjetas del chat", () => {
  assert.match(a.systemMessageCard("PAID", "seller").body, /Entregá/);
  assert.match(a.systemMessageCard("PAID", "buyer").body, /devolvemos/);
  assert.equal(a.systemMessageCard("DISPUTED", "buyer").tone, "warning");
  assert.equal(a.systemMessageCard("RARO", "buyer").body, "RARO");
});
