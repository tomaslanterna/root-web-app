import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./transfers.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported });
  return exported;
}

const t = load();

test("cargo de servicio y desglose iguales al backend", () => {
  assert.equal(t.serviceFeeFor(1200), 180);
  assert.equal(t.serviceFeeFor(999.99), 150);
  assert.equal(t.serviceFeeFor(0), 0);
  // Mismo redondeo que Go: math.Round(1.005*100)/100 = 1 y math.Round(10.075*100)/100 = 10.07.
  assert.equal(t.roundMoney(1.005), 1);
  assert.equal(t.roundMoney(10.075), 10.07);
  assert.equal(t.serviceFeeFor(-5), 0);
  assert.equal(t.serviceFeeFor(1000, 0), 0);
  assert.deepEqual({ ...t.previewBreakdown(1200, "UYU") }, { price: 1200, serviceFee: 180, total: 1380, currency: "UYU" });
  assert.deepEqual({ ...t.previewBreakdown(25.5, "USD") }, { price: 25.5, serviceFee: 3.83, total: 29.33, currency: "USD" });
});

test("desglose de una transferencia publicada usa su cargo; las viejas no tienen", () => {
  assert.deepEqual(
    { ...t.transferBreakdown({ price_agreed: 1200, service_fee: 180, currency: "UYU" }) },
    { price: 1200, serviceFee: 180, total: 1380, currency: "UYU" },
  );
  assert.deepEqual({ ...t.transferBreakdown({ price_agreed: 900 }) }, { price: 900, serviceFee: 0, total: 900, currency: "UYU" });
});

test("formato de plata", () => {
  assert.equal(t.formatMoney(1380, "UYU"), "$ 1.380");
  assert.equal(t.formatMoney(29.33, "USD"), "US$ 29,33");
  assert.equal(t.formatMoney(1234567.5, "UYU"), "$ 1.234.567,50");
  assert.equal(t.formatMoney(0, "UYU"), "$ 0");
});

test("rol de quien mira", () => {
  const transfer = { seller_id: "s", buyer_id: "b" };
  assert.equal(t.transferRole(transfer, "s"), "seller");
  assert.equal(t.transferRole(transfer, "b"), "buyer");
  assert.equal(t.transferRole(transfer, "x"), "viewer");
  assert.equal(t.transferRole(transfer, null), "viewer");
  assert.equal(t.transferRole({ seller_id: "s", buyer_id: null }, "b"), "viewer");
});

test("se consulta sola solo mientras espera el pago", () => {
  assert.equal(t.shouldPollTransfer("RESERVED"), true);
  assert.equal(t.shouldPollTransfer("PAYMENT_PENDING"), true);
  for (const status of ["AVAILABLE", "PAID", "TICKET_SENT", "COMPLETED", "REFUNDED", "CANCELLED"]) {
    assert.equal(t.shouldPollTransfer(status), false, status);
  }
  assert.equal(t.isFinalStatus("COMPLETED"), true);
  assert.equal(t.isFinalStatus("CHARGEBACK"), true);
  assert.equal(t.isFinalStatus("DISPUTED"), false);
});

test("contador de la reserva", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.equal(t.reservationSecondsLeft("2026-12-19T00:15:00Z", now), 900);
  assert.equal(t.reservationSecondsLeft("2026-12-19T00:00:00.400Z", now), 1);
  assert.equal(t.reservationSecondsLeft("2026-12-18T23:59:00Z", now), 0);
  assert.equal(t.reservationSecondsLeft(null, now), 0);
  assert.equal(t.reservationSecondsLeft("no es fecha", now), 0);
  assert.equal(t.formatCountdown(845), "14:05");
  assert.equal(t.formatCountdown(0), "0:00");
});

test("etiquetas de estado sin códigos internos", () => {
  const statuses = ["AVAILABLE", "NEGOTIATING", "RESERVED", "PAYMENT_PENDING", "PAID", "TICKET_SENT", "COMPLETED", "DISPUTED", "REFUNDED", "CHARGEBACK", "CANCELLED"];
  for (const status of statuses) {
    for (const role of ["seller", "buyer", "viewer"]) {
      const label = t.transferStatusLabel(status, role);
      assert.ok(label && !/[A-Z]{3,}/.test(label), `${status}/${role}: ${label}`);
    }
  }
  assert.equal(t.transferStatusLabel("PAID", "seller"), "Pagada: entregala");
});

test("mensajes de error por código", () => {
  assert.match(t.transferErrorMessage("payment_account_required"), /Mercado Pago/);
  assert.match(t.transferErrorMessage("price_above_face_value"), /tanda/);
  assert.equal(t.transferErrorMessage("otro_codigo"), null);
  assert.equal(t.transferErrorMessage(null), null);
});

test("texto de reclamo y PDF", () => {
  assert.equal(t.isValidDisputeText("   corto   "), false);
  assert.equal(t.isValidDisputeText("La entrada no anda en la puerta"), true);
  assert.equal(t.isValidDisputeText("ñ".repeat(2000)), true);
  assert.equal(t.isValidDisputeText("ñ".repeat(2001)), false);
  assert.equal(t.isPdfFile({ type: "application/pdf", name: "x" }), true);
  assert.equal(t.isPdfFile({ type: "", name: "Entrada.PDF" }), true);
  assert.equal(t.isPdfFile({ type: "image/heic", name: "foto.heic" }), false);
});
