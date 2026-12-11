import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldOpenUrl } from "./launchUrl.ts";

const store = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};
const A = "https://www.estoesroot.com/events?city=montevideo";

test("app cerrada: el mismo toque llega por evento y por getLaunchUrl, se abre una vez", () => {
  const s = store();
  assert.equal(shouldOpenUrl(A, "event", s, 1000), true);
  assert.equal(shouldOpenUrl(A, "launch", s, 1500), false);
});

test("una recarga entera no vuelve a llevar al link que abrió la app", () => {
  const s = store();
  assert.equal(shouldOpenUrl(A, "launch", s, 1000), true);
  assert.equal(shouldOpenUrl(A, "launch", s, 600_000), false);
});

test("tocar otra vez el mismo link más tarde sí lo abre; otro link también", () => {
  const s = store();
  assert.equal(shouldOpenUrl(A, "event", s, 1000), true);
  assert.equal(shouldOpenUrl(A, "event", s, 60_000), true);
  assert.equal(shouldOpenUrl("root://events?going=1", "event", s, 60_500), true);
});

test("sin almacenamiento se abre igual", () => {
  const broken = { getItem: () => { throw new Error("no"); }, setItem: () => {} };
  assert.equal(shouldOpenUrl(A, "launch", broken), true);
});
