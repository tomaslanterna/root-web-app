import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./rrppTicketLink.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api, URL },
);
const {
  checkRrppTicketLink,
  rrppTicketLinkSummary,
  linkHost,
  RRPP_TICKET_URL_MAX_LENGTH,
  ticketLinkKey,
  mineAsEventLinks,
  withTicketLink,
  ticketLinksCount,
} = api;
const plain = (value) => JSON.parse(JSON.stringify(value));

// Los mismos casos que TestNormalizeRRPPTicketURL del backend (domain/event_rrpp_test.go).
const accepted = [
  "https://www.redtickets.uy/evento/123?rp=vale",
  "  HTTPS://Tickets.Example.COM/Evento  ",
  "https://passline.com:443/x",
  "https://entraste.com.uy/e/fiesta#comprar",
];
const rejected = [
  "",
  "   ",
  "http://tickets.com/x",
  "javascript:alert(1)",
  "data:text/html,hola",
  "https:tickets.com",
  "https://",
  "https://localhost/x",
  "https://tickets/x",
  "https://user:pass@tickets.com/x",
  "https://tickets.com/a b",
  "https://tickets.com/\tx",
  "https://[::1]/x",
  "tickets.com/x",
  "https://tickets.com/" + "a".repeat(RRPP_TICKET_URL_MAX_LENGTH),
];

test("acepta links https con dominio", () => {
  for (const url of accepted) {
    const result = checkRrppTicketLink(url);
    assert.equal(result.ok, true, url);
    assert.equal(result.url, url.trim());
  }
});

test("rechaza lo mismo que el backend, con un mensaje", () => {
  for (const url of rejected) {
    const result = checkRrppTicketLink(url);
    assert.equal(result.ok, false, url);
    assert.ok(result.message.length > 0);
  }
  assert.equal(checkRrppTicketLink("http://t.com").message, "El link tiene que empezar con https://");
  assert.equal(checkRrppTicketLink("https://a:b@t.com").message, "El link no puede llevar usuario ni contraseña");
  assert.equal(checkRrppTicketLink(null).message, "Pegá el link de tus entradas");
});

test("el resumen aclara qué link se usa", () => {
  assert.equal(rrppTicketLinkSummary("https://t.com/vale", "https://t.com"), "Usa tu link");
  assert.equal(rrppTicketLinkSummary(null, "https://t.com"), "Usa el link general del evento");
  assert.match(rrppTicketLinkSummary(" ", undefined), /Sin link/);
});

test("muestra el dominio sin www", () => {
  assert.equal(linkHost("https://www.redtickets.uy/e/1"), "redtickets.uy");
  assert.equal(linkHost("nada"), null);
  assert.equal(linkHost(undefined), null);
});

test("mis eventos pasan a la forma del listado de ADMIN con un solo RRPP, \"me\"", () => {
  const mine = mineAsEventLinks([
    { eventId: "e1", title: "Fiesta", date: "2026-12-31T23:00:00Z", eventTicketUrl: "https://t.com", ticketUrl: "https://t.com/vale" },
    { eventId: "e2", title: "Otra", date: "2027-01-02T23:00:00Z" },
  ]);
  assert.deepEqual(plain(mine[0].rrpps), [{ userId: "me", name: "", username: "", ticketUrl: "https://t.com/vale" }]);
  assert.equal(mine[0].ticketUrl, undefined);
  assert.equal(mine[0].eventTicketUrl, "https://t.com");
  assert.equal(mine[1].rrpps[0].ticketUrl, null);
  assert.equal(ticketLinkKey("e1", "me"), "e1:me");
});

test("withTicketLink cambia solo el RRPP del evento indicado", () => {
  const events = [
    { eventId: "e1", title: "A", date: "", rrpps: [{ userId: "u1", name: "", username: "", ticketUrl: null }, { userId: "u2", name: "", username: "", ticketUrl: "https://x.com" }] },
    { eventId: "e2", title: "B", date: "", rrpps: [{ userId: "u1", name: "", username: "", ticketUrl: null }] },
  ];
  const next = withTicketLink(events, "e1", "u1", "https://t.com/u1");
  assert.equal(next[0].rrpps[0].ticketUrl, "https://t.com/u1");
  assert.equal(next[0].rrpps[1], events[0].rrpps[1]);
  assert.equal(next[1], events[1]);
  assert.equal(withTicketLink(next, "e1", "u1", "https://t.com/u1"), next, "sin cambios devuelve lo mismo");
  assert.equal(withTicketLink(events, "e9", "u1", null), events);
  assert.deepEqual(plain(ticketLinksCount(next[0])), { withLink: 2, total: 2 });
  assert.deepEqual(plain(ticketLinksCount(events[1])), { withLink: 0, total: 1 });
});
