import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const bar = fs.readFileSync(new URL("../../../components/events/detail/EventTicketBar.tsx", import.meta.url), "utf8");
const exit = fs.readFileSync(new URL("../../../lib/ticketExit.ts", import.meta.url), "utf8");

test("sin ticket_url la barra queda solo con Voy, a todo el ancho", () => {
  assert.match(page, /const ticketUrl = event\.ticketUrl\?\.trim\(\) \|\| null/);
  assert.match(page, /onGetTicket: ticketUrl \? \(goesDirect \? goToTicketera : \(\) => setIsTicketsOpen\(true\)\) : null/);
  const onlyVoy = bar.slice(bar.indexOf("if (!onGetTicket)"), bar.indexOf("const voyButton"));
  assert.match(onlyVoy, /voyLabel/);
  assert.doesNotMatch(onlyVoy, /priceBlock|Conseguir ticket/);
  assert.match(page, /const price = ticketUrl \? barPrice\([^)]*\) : null/);
});

test("se sale al ticket_url del evento, nunca a una búsqueda genérica, y siempre por openTicketera", () => {
  assert.match(page, /openTicketera\(\{\s*url: ticketUrl,\s*eventId: event\.id,\s*origin: "ticketera"/);
  assert.doesNotMatch(page, /window\.open|passline\.com\/sitio|affiliateUrl/);
  assert.match(exit, /track\("ticket_exit"/);
});

test("es un solo scroll, primero los datos para ir y después lo social", () => {
  assert.doesNotMatch(page, /role="tab"/);
  const order = ["<EventLineup", "<EventLiveRankingCard", "<PartyTicket", ">Sobre el evento<", "<EventRRPPsSection", "<EventTempCrewsSection", "<EventAftersSection", "<CommentSection"];
  const at = order.map((piece) => page.indexOf(piece));
  assert.ok(at.every((i) => i !== -1), "están todas las secciones");
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test("el pase de La fiesta no se hace pasar por una entrada", () => {
  const ticket = fs.readFileSync(new URL("../../../components/events/detail/PartyTicket.tsx", import.meta.url), "utf8");
  const markup = ticket.slice(ticket.indexOf("return ("));
  assert.doesNotMatch(markup, /qr|barcode|código|admite/i);
  assert.match(markup, /\{tickets && \(/);
});
