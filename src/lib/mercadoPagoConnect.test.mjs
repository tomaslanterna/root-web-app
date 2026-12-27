import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./mercadoPagoConnect.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported });
  return exported;
}

const mp = load();

test("resultado de la vuelta: solo los valores del backend", () => {
  for (const value of ["connected", "denied", "expired", "taken", "open_sales", "error"]) assert.equal(mp.parseConnectOutcome(value), value);
  assert.equal(mp.parseConnectOutcome(" Connected "), "connected");
  assert.equal(mp.parseConnectOutcome("pwned"), null);
  assert.equal(mp.parseConnectOutcome(""), null);
  assert.equal(mp.parseConnectOutcome(null), null);
});

test("mensajes de la vuelta", () => {
  assert.equal(mp.connectOutcomeMessage("connected").tone, "success");
  for (const value of ["denied", "expired", "taken", "open_sales", "error"]) {
    const message = mp.connectOutcomeMessage(value);
    assert.equal(message.tone, "error", value);
    assert.ok(message.title && message.body, value);
  }
});

test("estado de la cuenta", () => {
  assert.equal(mp.paymentAccountState(null), "none");
  assert.equal(mp.paymentAccountState({ connected: false }), "none");
  assert.equal(mp.paymentAccountState({ connected: true, status: "active", country: "UY" }), "active");
  assert.equal(mp.paymentAccountState({ connected: true, status: "active" }), "active");
  assert.equal(mp.paymentAccountState({ connected: true, status: "expired", country: "UY" }), "reconnect");
  assert.equal(mp.paymentAccountState({ connected: true, status: "revoked", country: "UY" }), "reconnect");
  assert.equal(mp.paymentAccountState({ connected: true, status: "active", country: "ar" }), "wrong_country");
  // Vencida y de otro país: primero volver a conectar.
  assert.equal(mp.paymentAccountState({ connected: true, status: "expired", country: "AR" }), "reconnect");
});

test("texto de la fila de Ajustes", () => {
  for (const state of ["none", "active", "reconnect", "wrong_country", null]) assert.ok(mp.paymentAccountSummary(state), String(state));
  assert.match(mp.paymentAccountSummary("reconnect"), /conectar/);
});

test("vuelta a la app y vuelta sin sesión", () => {
  assert.equal(mp.appReturnUrl("connected"), "root://transfers/sell?mp=connected");
  assert.equal(mp.appReturnUrl(null), "root://transfers/sell");
  assert.equal(mp.isConnectReturn("/transfers/sell", "connected"), true);
  assert.equal(mp.isConnectReturn("/transfers/sell", "otra-cosa"), false);
  assert.equal(mp.isConnectReturn("/transfers/sell", null), false);
  assert.equal(mp.isConnectReturn("/transfers", "connected"), false);
});
