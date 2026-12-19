import { test } from "node:test";
import assert from "node:assert/strict";
import { markSeen, parsePending, parseSeen, showsAppSheet, readQrCampaign, storePlatform, storeUrl, withoutUtm } from "./appDownload.ts";

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  chromeIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  instagramIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; es_UY; es; scale=3.00; 1290x2796; 654321)",
  ipadAsMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  whatsappAndroid: "Mozilla/5.0 (Linux; Android 13; moto g84 5G Build/T2TU33.27; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("iPhone, iPad y navegadores dentro de apps en iOS van a App Store", () => {
  assert.equal(storePlatform(UA.iphone, 5), "ios");
  assert.equal(storePlatform(UA.chromeIos, 5), "ios");
  assert.equal(storePlatform(UA.instagramIos, 5), "ios");
  // iPadOS se presenta como Mac: lo delata la pantalla táctil.
  assert.equal(storePlatform(UA.ipadAsMac, 5), "ios");
});

test("Android, también dentro de WhatsApp o Instagram, va a Google Play", () => {
  assert.equal(storePlatform(UA.android, 5), "android");
  assert.equal(storePlatform(UA.whatsappAndroid, 5), "android");
});

test("en escritorio no hay hoja (una Mac de verdad no tiene pantalla táctil)", () => {
  assert.equal(storePlatform(UA.ipadAsMac, 0), null);
  assert.equal(storePlatform(UA.ipadAsMac), null);
  assert.equal(storePlatform(UA.windows, 0), null);
  assert.equal(storePlatform(UA.linux, 0), null);
  assert.equal(storePlatform("", 0), null);
});

test("sin utm_source=qr no hay campaña: el parámetro es obligatorio", () => {
  for (const search of ["", "?", "?utm_campaign=verano", "?utm_source=instagram&utm_campaign=verano", "?source=qr", "?origin=qr", "?utm_source="]) {
    assert.equal(readQrCampaign(search), null, search);
  }
});

test("con utm_source=qr la campaña sale de utm_campaign", () => {
  assert.equal(readQrCampaign("?utm_source=qr&utm_medium=print&utm_campaign=verano27"), "verano27");
  assert.equal(readQrCampaign("?utm_source=QR&utm_campaign=Punta-Ene_27"), "punta-ene_27");
  assert.equal(readQrCampaign("?city=montevideo&utm_source=qr"), "qr");
  // Algo raro en la campaña no rompe nada: cuenta como la de por defecto.
  assert.equal(readQrCampaign("?utm_source=qr&utm_campaign=%3Cscript%3E"), "qr");
  assert.equal(readQrCampaign(`?utm_source=qr&utm_campaign=${"a".repeat(80)}`), "qr");
});

test("al limpiar la URL se van solo los utm_*", () => {
  assert.equal(withoutUtm("?utm_source=qr&utm_medium=print&utm_campaign=verano27"), "");
  assert.equal(withoutUtm("?city=punta-del-este&utm_source=qr&utm_content=parada&rp=promo"), "?city=punta-del-este&rp=promo");
  assert.equal(withoutUtm(""), "");
});

test("cada campaña se muestra una vez por teléfono", () => {
  assert.deepEqual(parseSeen(null), []);
  assert.deepEqual(parseSeen("no es json"), []);
  assert.deepEqual(parseSeen('{"a":1}'), []);
  assert.deepEqual(parseSeen('["verano27", 3]'), ["verano27"]);
  assert.deepEqual(markSeen(["a", "b"], "a"), ["b", "a"]);
  const many = Array.from({ length: 25 }, (_, i) => `c${i}`).reduce(markSeen, []);
  assert.equal(many.length, 20);
  assert.equal(many.at(-1), "c24");
});

test("links a las tiendas", () => {
  assert.equal(storeUrl("ios", "verano27"), "https://apps.apple.com/uy/app/root/id6830722698?l=es-MX");
  const play = new URL(storeUrl("android", "verano27"));
  assert.equal(play.hostname, "play.google.com");
  assert.equal(play.searchParams.get("id"), "com.emnetwork.root");
  assert.equal(play.searchParams.get("referrer"), "utm_source=qr&utm_medium=print&utm_campaign=verano27");
});

test("lo pendiente de la pestaña se valida al leerlo", () => {
  assert.deepEqual(parsePending('{"campaign":"verano27","platform":"ios"}'), { campaign: "verano27", platform: "ios" });
  assert.equal(parsePending(null), null);
  assert.equal(parsePending("{"), null);
  assert.equal(parsePending("null"), null);
  assert.equal(parsePending('{"campaign":"verano27","platform":"windows"}'), null);
  assert.equal(parsePending('{"campaign":"","platform":"android"}'), null);
});

test("por ahora la hoja sale solo en iOS (la app no está en Google Play)", () => {
  assert.equal(showsAppSheet("ios"), true);
  assert.equal(showsAppSheet("android"), false);
  assert.equal(showsAppSheet(null), false);
});
