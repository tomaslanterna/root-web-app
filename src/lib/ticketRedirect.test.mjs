import { test } from "node:test";
import assert from "node:assert/strict";
import { isAutomatedVisit, pickTicketUrl, resolveTicketUrl, ticketExitPath } from "./ticketRedirect.ts";

const EVENT = "https://passline.com/x";
const OWN = "https://passline.com/x?r=ana";
const event = { ticketUrl: EVENT, rrpps: [{ userId: "U1", username: "Ana", ticketUrl: OWN }, { userId: "U2", username: "beto" }] };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("el link de salida nunca lleva la URL de la ticketera", () => {
  assert.equal(ticketExitPath("fiesta x"), "/r/fiesta%20x");
  assert.equal(ticketExitPath("e", { rp: "u1" }), "/r/e?rp=u1");
  assert.equal(ticketExitPath("e", { rp: "ana", eventLink: true }), "/r/e?rp=ana&to=evento");
  assert.equal(ticketExitPath("e", { eventLink: true }), "/r/e");
});

test("con rp va al link propio del RRPP; el botón oficial, al general", () => {
  assert.equal(pickTicketUrl(event, null, false), EVENT);
  assert.equal(pickTicketUrl(event, "@ana", false), OWN);
  assert.equal(pickTicketUrl(event, "u1", false), OWN);
  assert.equal(pickTicketUrl(event, "ana", true), EVENT);
  assert.equal(pickTicketUrl(event, "beto", false), EVENT);
  assert.equal(pickTicketUrl({ ticketUrl: "javascript:alert(1)" }, null, false), null);
});

test("cuenta el clic y va a la url del backend", async () => {
  const calls = [];
  const fetcher = async (url, init) => (calls.push([url, init?.method, init?.body]), json({ url: OWN }));
  assert.equal(await resolveTicketUrl({ backend: "https://api/", eventId: "e", rp: "ana", eventLink: false, fetcher }), OWN);
  assert.deepEqual(calls, [["https://api/v1/events/e/ticket-clicks", "POST", '{"rp":"ana"}']]);
});

test("si no se pudo contar, igual lleva a comprar", async () => {
  for (const first of [() => json({}, 404), () => json({}, 500), () => { throw new Error("timeout"); }]) {
    const fetcher = async (_url, init) => (init?.method === "POST" ? first() : json(event));
    assert.equal(await resolveTicketUrl({ backend: "https://api", eventId: "e", rp: null, eventLink: true, fetcher }), EVENT);
  }
  const down = async () => { throw new Error("down"); };
  assert.equal(await resolveTicketUrl({ backend: "https://api", eventId: "e", rp: null, eventLink: true, fetcher: down }), null);
});

test("vistas previas, buscadores y precargas no son clics", () => {
  const visit = (headers) => isAutomatedVisit(new Headers(headers));
  assert.ok(visit({ "user-agent": "WhatsApp/2.23.20.0 A" }));
  assert.ok(visit({ "user-agent": "facebookexternalhit/1.1 Facebot Twitterbot/1.0" }));
  assert.ok(visit({ "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" }));
  assert.ok(visit({ "sec-purpose": "prefetch;prerender", "user-agent": "Chrome" }));
  assert.ok(!visit({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1" }));
  assert.ok(!visit({ "user-agent": "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Instagram 300.0" }));
});
