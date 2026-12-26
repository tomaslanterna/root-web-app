import test from "node:test";
import assert from "node:assert/strict";
import { headerProgress } from "./headerScroll.ts";

test("la barra de vidrio aparece entre 0 y 40px de scroll", () => {
  assert.equal(headerProgress(0), 0);
  assert.equal(headerProgress(20), 0.5);
  assert.equal(headerProgress(40), 1);
  assert.equal(headerProgress(900), 1);
  assert.equal(headerProgress(-60), 0, "el rebote de iOS no cuenta");
});
