import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./loginDestination.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: api, URLSearchParams });

test("login returns only to a valid internal badge review and rejects redirects", () => {
  const review = "/events/6b11d7e0-6461-477f-abc6-4eb3dd7f3088/survey";
  assert.equal(api.loginDestination(`?next=${encodeURIComponent(review)}`), review);
  for (const next of ["", "https://evil.example", "/crews/join/ABC/../..", "/crews/join/ABC123?next=https://evil.example", "//evil.example", "/events/not-an-id/survey", `${review}?next=https://evil.example`, `${review}/../..`]) {
    assert.equal(api.loginDestination(`?next=${encodeURIComponent(next)}`), "/feed");
  }
});

test("login returns to a crew invitation link", () => {
  assert.equal(api.loginDestination(`?next=${encodeURIComponent("/crews/join/86464CE0")}`), "/crews/join/86464CE0");
});

test("login returns to the screen where an action needed a session", () => {
  for (const next of ["/profile/tomaslanterna", "/posts/6b11d7e0-6461-477f-abc6-4eb3dd7f3088", "/communities/techno-montevideo", "/events/danzeria-presenta-greggio", "/afters/6b11d7e0-6461-477f-abc6-4eb3dd7f3088"]) {
    assert.equal(api.loginDestination(`?next=${encodeURIComponent(next)}`), next);
    assert.equal(api.loginHref(next), `/login?next=${encodeURIComponent(next)}`);
  }
  for (const next of ["/profile/a/../../x", "/communities/x?next=https://evil.example", "/settings", "/events/-bad-", "/posts/no-uuid"]) {
    assert.equal(api.loginDestination(`?next=${encodeURIComponent(next)}`), "/feed");
    assert.equal(api.loginHref(next), "/login");
  }
});

test("login returns to the events screen with the filters of a link", () => {
  for (const next of ["/events?going=1", "/events?city=punta-del-este&when=weekend&going=1&afters=1&country=uy", "/events?from=2026-12-24&to=2026-12-31&going=1"]) {
    assert.equal(api.loginDestination(`?next=${encodeURIComponent(next)}`), next);
    assert.equal(api.loginHref(next), `/login?next=${encodeURIComponent(next)}`);
  }
  for (const next of ["/events?", "/events?going=1&", "/events?next=https://evil.example", "/events?going=1&x=//evil", "/events?city=a/../b", "/events?city=%2F%2Fevil", "/events?going=1#x", "/events?going=1&going=1&going=1&going=1&going=1&going=1&going=1&going=1"]) {
    assert.equal(api.loginDestination(`?next=${encodeURIComponent(next)}`), "/feed", next);
  }
});
