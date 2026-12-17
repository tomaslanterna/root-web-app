import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./rrppReferral.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api, URL },
);
const { normalizeRrppAlias, eventFromPath, captureReferral, signupClaim, markSignupSent, rrppLink, RRPP_REFERRAL_WINDOW_MS } = api;
const plain = (value) => JSON.parse(JSON.stringify(value));
const DAY = 24 * 60 * 60 * 1000;

test("el alias se normaliza igual que en el backend", () => {
  assert.equal(normalizeRrppAlias("@Promo.UY "), "promo.uy");
  assert.equal(normalizeRrppAlias("a b"), null);
  assert.equal(normalizeRrppAlias("<x>"), null);
  assert.equal(normalizeRrppAlias(null), null);
});

test("el evento sale de la ruta /events/<x>", () => {
  assert.equal(eventFromPath("/events/fiesta-x"), "fiesta-x");
  assert.equal(eventFromPath("/events/fiesta-x/crews"), "fiesta-x");
  assert.equal(eventFromPath("/events/submit"), undefined);
  assert.equal(eventFromPath("/profile/juan"), undefined);
});

test("entrar por un link guarda el RRPP y el evento", () => {
  assert.deepEqual(plain(captureReferral(null, "Promo", "/events/fiesta-x", 1000)), { rp: "promo", event: "fiesta-x", at: 1000 });
});

test("gana el primero durante 7 días", () => {
  const first = { rp: "promo", event: "fiesta-x", at: 0 };
  assert.equal(captureReferral(first, "otro", "/events/fiesta-y", 6 * DAY), first);
  assert.deepEqual(plain(captureReferral(first, "otro", "/events/fiesta-y", RRPP_REFERRAL_WINDOW_MS)), { rp: "otro", event: "fiesta-y", at: RRPP_REFERRAL_WINDOW_MS });
});

test("el mismo RRPP con otro evento actualiza el evento sin mover la fecha", () => {
  const first = { rp: "promo", event: "fiesta-x", at: 0 };
  assert.deepEqual(plain(captureReferral(first, "promo", "/events/fiesta-y", DAY)), { rp: "promo", event: "fiesta-y", at: 0 });
  assert.equal(captureReferral(first, "promo", "/profile/promo", DAY), first);
});

test("sin rp en la URL queda lo guardado mientras esté vigente", () => {
  const first = { rp: "promo", at: 0 };
  assert.equal(captureReferral(first, null, "/events", DAY), first);
  assert.equal(captureReferral(first, null, "/events", 8 * DAY), null);
});

test("el aviso de cuenta nueva va una sola vez por cuenta y nunca a uno mismo", () => {
  const stored = { rp: "promo", event: "fiesta-x", at: 0 };
  assert.deepEqual(plain(signupClaim(stored, "u1", "juan", DAY)), { rp: "promo", eventId: "fiesta-x" });
  assert.equal(signupClaim(markSignupSent(stored, "u1"), "u1", "juan", DAY), null);
  assert.equal(signupClaim(stored, "u2", "Promo", DAY), null);
  assert.equal(signupClaim(stored, null, null, DAY), null);
  assert.equal(signupClaim(stored, "u1", "juan", 8 * DAY), null);
});

test("el link para compartir agrega rp y conserva la query", () => {
  assert.equal(rrppLink("/events/fiesta-x", "@Promo"), "https://www.estoesroot.com/events/fiesta-x?rp=promo");
  assert.equal(rrppLink("/profile/promo?from=x", "promo"), "https://www.estoesroot.com/profile/promo?from=x&rp=promo");
});
