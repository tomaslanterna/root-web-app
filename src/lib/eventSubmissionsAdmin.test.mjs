import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const s = {};
const source = fs.readFileSync(new URL("./eventSubmissionsAdmin.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: s });

test("solo ADMIN revisa los eventos enviados", () => {
  assert.equal(s.canReviewEventSubmissions({ role: " admin " }), true);
  assert.equal(s.canReviewEventSubmissions({ role: "RRPP" }), false);
  assert.equal(s.canReviewEventSubmissions(null), false);
});

test("el motivo del rechazo es obligatorio y de hasta 280 caracteres", () => {
  assert.equal(s.isValidRejectReason("  "), false);
  assert.equal(s.isValidRejectReason("a".repeat(280)), true);
  assert.equal(s.isValidRejectReason("a".repeat(281)), false);
});

test("avisa si la fecha ya pasó", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  assert.equal(s.submissionIsPast("2026-12-27T12:00:00Z", now), true);
  assert.equal(s.submissionIsPast("2026-12-29T12:00:00Z", now), false);
  assert.equal(s.submissionIsPast("", now), false);
});

test("el contacto se vuelve link solo si se reconoce", () => {
  assert.equal(s.contactHref(" ana@example.com "), "mailto:ana@example.com");
  assert.equal(s.contactHref("@ana.club"), "https://www.instagram.com/ana.club/");
  assert.equal(s.contactHref("+598 99 123 456"), "tel:+59899123456");
  assert.equal(s.contactHref("099 123 456"), "tel:099123456");
  for (const text of ["Ana, 099 123 456", "javascript:alert(1)", "a@b.com?bcc=c@d.com", "123"]) assert.equal(s.contactHref(text), null, text);
});
