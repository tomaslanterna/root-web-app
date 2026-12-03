import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeCspReports } from "./csp-report.ts";

test("report-uri: directiva, recurso y página sin query string", () => {
  const lines = summarizeCspReports({
    "csp-report": {
      "document-uri": "https://www.estoesroot.com/events/abc?token=secreto",
      "violated-directive": "script-src-elem",
      "effective-directive": "script-src-elem",
      "blocked-uri": "https://evil.example/x.js?u=1",
      disposition: "report",
    },
  });
  assert.deepEqual(lines, [
    { directive: "script-src-elem", blocked: "https://evil.example/x.js", page: "https://www.estoesroot.com/events/abc", disposition: "report" },
  ]);
});

test("report-to: solo csp-violation y con tope", () => {
  const many = Array.from({ length: 50 }, () => ({
    type: "csp-violation",
    url: "https://www.estoesroot.com/feed#x",
    body: { effectiveDirective: "img-src", blockedURL: "http://insecure.example/a.png", disposition: "enforce" },
  }));
  const lines = summarizeCspReports([{ type: "deprecation", body: {} }, ...many]);
  assert.equal(lines.length, 19);
  assert.deepEqual(lines[0], { directive: "img-src", blocked: "http://insecure.example/a.png", page: "https://www.estoesroot.com/feed", disposition: "enforce" });
});

test("basura: no rompe", () => {
  assert.deepEqual(summarizeCspReports(null), []);
  assert.deepEqual(summarizeCspReports("x"), []);
  assert.deepEqual(summarizeCspReports({ "csp-report": {} }), []);
  assert.deepEqual(summarizeCspReports([1, null, "a"]), []);
});
