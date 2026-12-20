import assert from "node:assert/strict";
import test from "node:test";
import { flyerKey, knownFlyerRatio, loadedFlyerImage, rememberFlyerRatio, rememberLoadedFlyer } from "./flyerRatio.ts";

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

const ORIGIN = "https://www.estoesroot.com";

test("la imagen que cargó una tarjeta queda para el detalle, como ruta del mismo origen y con su proporción", () => {
  rememberLoadedFlyer(
    "https://s3.test/events/b.jpg?X-Amz-Signature=1",
    { currentSrc: `${ORIGIN}/_next/image?url=b&w=750&q=75`, naturalWidth: 750, naturalHeight: 938 },
    ORIGIN,
  );
  assert.equal(loadedFlyerImage("https://s3.test/events/b.jpg?X-Amz-Signature=2"), "/_next/image?url=b&w=750&q=75");
  assert.equal(knownFlyerRatio("https://s3.test/events/b.jpg"), 750 / 938);
});

test("se queda con la imagen más grande que se vio", () => {
  const src = "https://s3.test/events/c.jpg";
  rememberLoadedFlyer(src, { currentSrc: `${ORIGIN}/_next/image?url=c&w=640`, naturalWidth: 640, naturalHeight: 800 }, ORIGIN);
  rememberLoadedFlyer(src, { currentSrc: `${ORIGIN}/_next/image?url=c&w=256`, naturalWidth: 256, naturalHeight: 320 }, ORIGIN);
  assert.equal(loadedFlyerImage(src), "/_next/image?url=c&w=640");
  rememberLoadedFlyer(src, { currentSrc: `${ORIGIN}/_next/image?url=c&w=750`, naturalWidth: 750, naturalHeight: 938 }, ORIGIN);
  assert.equal(loadedFlyerImage(src), "/_next/image?url=c&w=750");
});

test("sin imagen cargada o sin medidas no queda nada", () => {
  assert.equal(loadedFlyerImage("https://s3.test/events/nunca.jpg"), null);
  rememberLoadedFlyer("https://s3.test/events/d.jpg", { currentSrc: "", naturalWidth: 0, naturalHeight: 0 }, ORIGIN);
  assert.equal(loadedFlyerImage("https://s3.test/events/d.jpg"), null);
  rememberLoadedFlyer("https://cdn.test/e.jpg", { currentSrc: "https://cdn.test/e.jpg", naturalWidth: 500, naturalHeight: 500 }, ORIGIN);
  assert.equal(loadedFlyerImage("https://cdn.test/e.jpg"), "https://cdn.test/e.jpg");
});
