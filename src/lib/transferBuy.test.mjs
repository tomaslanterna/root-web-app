import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./transferBuy.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported });
  return exported;
}

const b = load();
const id = "0b6f6c1e-5a7d-4a51-9a39-2d3c1c8e9f10";

test("vuelta del checkout", () => {
  assert.equal(b.parseCheckoutReturn("success"), "success");
  assert.equal(b.parseCheckoutReturn("approved"), "success");
  assert.equal(b.parseCheckoutReturn("pending"), "pending");
  assert.equal(b.parseCheckoutReturn("failure"), "failure");
  assert.equal(b.parseCheckoutReturn(" FAILURE "), "failure");
  assert.equal(b.parseCheckoutReturn("cualquiera"), null);
  assert.equal(b.parseCheckoutReturn(null), null);
});

test("fase de compra por estado y rol", () => {
  const phase = (status, role, secondsLeft = 0, checkoutReturn = null) => b.buyPhase({ status, role, secondsLeft, checkoutReturn });
  assert.equal(phase("AVAILABLE", "viewer"), "buy");
  assert.equal(phase("RESERVED", "viewer", 600), "taken");
  assert.equal(phase("PAID", "viewer"), "taken");
  assert.equal(phase("AVAILABLE", "seller"), null);
  assert.equal(phase("RESERVED", "buyer", 600), "pay");
  assert.equal(phase("RESERVED", "buyer", 0), "expired");
  assert.equal(phase("RESERVED", "buyer", 600, "failure"), "pay");
  assert.equal(phase("RESERVED", "buyer", 600, "success"), "confirming");
  assert.equal(phase("RESERVED", "buyer", 0, "pending"), "confirming");
  assert.equal(phase("PAYMENT_PENDING", "buyer", 0), "confirming");
  assert.equal(phase("PAID", "buyer"), "paid");
  assert.equal(phase("TICKET_SENT", "buyer"), "paid");
  assert.equal(phase("NEGOTIATING", "buyer"), null);
});

test("textos de confirmación", () => {
  assert.match(b.confirmingText(null, false).title, /Confirmando/);
  assert.match(b.confirmingText("success", true).title, /tardando/);
  assert.match(b.confirmingText("pending", false).title, /pendiente/);
});

test("reglas antes de comprar", () => {
  const nominal = b.buyRules({ delivery_method: "nominal" }, "Tickantel");
  assert.match(nominal[0], /a tu nombre en Tickantel/);
  assert.match(b.buyRules({ delivery_method: "file" }, "")[0], /archivo o el QR/);
  assert.match(b.buyRules({}, "")[0], /por root/);
  assert.equal(nominal.length, 4);
});

test("vuelta sin sesión y link a la app", () => {
  assert.equal(b.transferIdFromPath(`/transfers/${id}`), id);
  assert.equal(b.transferIdFromPath(`/transfers/${id}/`), id);
  assert.equal(b.transferIdFromPath("/transfers/sell"), null);
  assert.equal(b.isCheckoutReturn(`/transfers/${id}`, "success"), true);
  assert.equal(b.isCheckoutReturn(`/transfers/${id}`, null), false);
  assert.equal(b.isCheckoutReturn("/transfers/sell", "success"), false);
  assert.equal(b.appTransferUrl(id, "pending"), `root://transfers/${id}?status=pending`);
  assert.equal(b.appTransferUrl(id, null), `root://transfers/${id}`);
  assert.equal(b.checkoutReturnMessage("success").tone, "success");
  assert.equal(b.checkoutReturnMessage("failure").tone, "error");
});
