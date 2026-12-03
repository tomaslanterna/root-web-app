import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./apiErrors.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
  exports: exported,
  Date,
  Number,
  String,
});
const { isServerBusyError, retryAfterMs, apiErrorMessage, isNetworkError, SERVER_BUSY_MESSAGE } = exported;
const failure = (status, data, headers) => ({ response: { status, data, headers } });

test("429/503 sin código ni mensaje del backend es saturación", () => {
  assert.equal(isServerBusyError(failure(503)), true);
  assert.equal(isServerBusyError(failure(429, "<html>Too Many Requests</html>")), true);
  assert.equal(isServerBusyError(failure(503, {})), true);
  assert.equal(apiErrorMessage(failure(503), "No pudimos cargar."), SERVER_BUSY_MESSAGE);
  assert.equal(apiErrorMessage(failure(429), "No pudimos cargar."), SERVER_BUSY_MESSAGE);
  // Se trata como "no llegó / reintentá", nunca como "no existe".
  assert.equal(isNetworkError(failure(429)), true);
});

test("los 429/503 con regla propia del backend conservan su texto", () => {
  const tooManyAfters = failure(429, { status: 429, code: "too_many_active", message: "Ya tenés 3 afters activos" });
  assert.equal(isServerBusyError(tooManyAfters), false);
  assert.match(apiErrorMessage(tooManyAfters, "x"), /3 afters activos/);
  const login = failure(429, { status: "error", message: "Demasiados intentos. Esperá unos minutos." });
  assert.equal(isServerBusyError(login), false);
  assert.equal(apiErrorMessage(login, "x"), "Hiciste muchos intentos. Probá más tarde.");
  assert.equal(isServerBusyError(failure(503, { status: "error", message: "El inicio de sesión con Apple no está disponible" })), false);
  assert.equal(isServerBusyError(failure(500)), false);
  assert.equal(isServerBusyError(failure(401)), false);
  assert.equal(isServerBusyError(new Error("Network Error")), false);
});

test("Retry-After en segundos o como fecha HTTP", () => {
  const now = Date.parse("2026-12-02T03:00:00Z");
  assert.equal(retryAfterMs(failure(503, undefined, { "retry-after": "7" }), now), 7000);
  assert.equal(retryAfterMs(failure(503, undefined, { "Retry-After": 3 }), now), 3000);
  assert.equal(retryAfterMs(failure(503, undefined, { "retry-after": "Wed, 02 Dec 2026 03:00:10 GMT" }), now), 10_000);
  assert.equal(retryAfterMs(failure(503, undefined, { "retry-after": "Wed, 02 Dec 2026 02:59:00 GMT" }), now), 0);
  // AxiosHeaders expone get().
  const axiosHeaders = { get: (name) => (name === "retry-after" ? "12" : undefined) };
  assert.equal(retryAfterMs(failure(429, undefined, axiosHeaders), now), 12_000);
  assert.equal(retryAfterMs(failure(503, undefined, { "retry-after": "pronto" }), now), null);
  assert.equal(retryAfterMs(failure(503), now), null);
  assert.equal(retryAfterMs(null, now), null);
});
