import assert from "node:assert/strict";
import test from "node:test";
import { flyerKey, knownFlyerRatio, rememberFlyerRatio } from "./flyerRatio.ts";

test("el mismo flyer con otra firma en la URL se reconoce", () => {
  rememberFlyerRatio("https://s3.test/events/a.jpg?X-Amz-Signature=1", 1290, 2274);
  assert.equal(knownFlyerRatio("https://s3.test/events/a.jpg?X-Amz-Signature=2"), 1290 / 2274);
  assert.equal(flyerKey(" https://s3.test/a.jpg#x "), "https://s3.test/a.jpg");
});

test("un flyer que no se vio, o sin medidas, queda sin proporción", () => {
  assert.equal(knownFlyerRatio("https://s3.test/events/otro.jpg"), null);
  assert.equal(rememberFlyerRatio("https://s3.test/events/roto.jpg", 0, 0), null);
  assert.equal(knownFlyerRatio("https://s3.test/events/roto.jpg"), null);
});
