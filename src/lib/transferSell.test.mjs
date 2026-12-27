import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./transferSell.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports: exported, URL });
  return exported;
}

const s = load();
const future = "2027-01-10T02:00:00Z";
const now = Date.parse("2026-12-19T12:00:00Z");

test("tandas que se pueden revender, igual que CheckPublishEvent", () => {
  const event = {
    date: future,
    country: "UY",
    ticketTiers: [
      { name: "Early Bird", price: 900, currency: "$", soldOut: true },
      { name: "General", price: 1200, currency: "UYU" },
      { name: "VIP", price: 40, currency: "US$" },
      { name: "Cortesía", price: 0, currency: "$" },
      { name: "CANJE SANTANDER", price: 800, currency: "$" },
      { name: "Sin precio", price: null, currency: "$" },
      { name: "Argentina", price: 30000, currency: "ARS" },
      { name: "Rara", price: 100, currency: "EUR" },
    ],
  };
  assert.deepEqual(
    JSON.parse(JSON.stringify(s.sellableTiers(event))),
    [
      { name: "Early Bird", faceValue: 900, currency: "UYU", soldOut: true },
      { name: "General", faceValue: 1200, currency: "UYU", soldOut: false },
      { name: "VIP", faceValue: 40, currency: "USD", soldOut: false },
    ],
  );
});

test("moneda de la tanda", () => {
  assert.equal(s.tierCurrency("$", "UY"), "UYU");
  assert.equal(s.tierCurrency("", null), "UYU");
  assert.equal(s.tierCurrency("$", "AR"), "ARS");
  assert.equal(s.tierCurrency("u$s", "UY"), "USD");
  assert.equal(s.tierCurrency("$U", "UY"), "UYU");
  assert.equal(s.tierCurrency("EUR", "UY"), "");
});

test("eventos donde no se puede vender", () => {
  const tiers = [{ name: "General", price: 1200, currency: "$" }];
  assert.equal(s.eventSellBlocker({ date: future, country: "UY", ticketTiers: tiers }, now), null);
  assert.equal(s.eventSellBlocker({ date: future, ticketTiers: tiers }, now), null);
  assert.match(s.eventSellBlocker({ date: future, country: "AR", ticketTiers: tiers }, now), /Uruguay/);
  // `events.date` es la hora de Montevideo con una "Z" de más: a las 21:00 de allá, una fiesta de las 23:00 no empezó.
  assert.equal(s.eventSellBlocker({ date: "2026-12-19T23:00:00Z", country: "UY", ticketTiers: tiers }, Date.parse("2026-12-20T00:00:00Z")), null);
  assert.match(s.eventSellBlocker({ date: "2026-12-19T23:00:00Z", country: "UY", ticketTiers: tiers }, Date.parse("2026-12-20T02:00:00Z")), /empezó/);
  assert.match(s.eventSellBlocker({ date: "2026-12-01T00:00:00Z", country: "UY", ticketTiers: tiers }, now), /empezó/);
  assert.match(s.eventSellBlocker({ date: future, country: "UY", ticketTiers: [] }, now), /tandas/);
});

test("ticketera del link del evento y slugs", () => {
  assert.equal(s.ticketeraFromUrl("https://www.tickantel.com.uy/inicio/espectaculo/123"), "tickantel");
  assert.equal(s.ticketeraFromUrl("https://redtickets.uy/evento/abc"), "redtickets");
  assert.equal(s.ticketeraFromUrl("https://www.passline.com/eventos/x"), "passline");
  assert.equal(s.ticketeraFromUrl("https://venti.live/e/1"), "venti");
  assert.equal(s.ticketeraFromUrl("https://entradas.ejemplo.com.uy/x"), "entradas");
  assert.equal(s.ticketeraFromUrl("no es url"), null);
  assert.equal(s.ticketeraFromUrl(null), null);
  assert.equal(s.normalizeTicketeraSlug("  Red Tickets "), "red-tickets");
  assert.equal(s.normalizeTicketeraSlug("Ñandú"), "nandu");
  assert.equal(s.normalizeTicketeraSlug("x"), null);
  assert.equal(s.normalizeTicketeraSlug("!!"), null);
  assert.equal(s.ticketeraLabel("redtickets"), "RedTickets");
  assert.equal(s.ticketeraLabel("otra"), "otra");
});

test("precio escrito a mano", () => {
  assert.equal(s.parsePriceInput("1200"), 1200);
  assert.equal(s.parsePriceInput("1.200"), 1200);
  assert.equal(s.parsePriceInput("1.200,50"), 1200.5);
  assert.equal(s.parsePriceInput("1200,5"), 1200.5);
  assert.equal(s.parsePriceInput("25.5"), 25.5);
  assert.equal(s.parsePriceInput("$ 900"), 900);
  assert.equal(s.parsePriceInput("0"), null);
  assert.equal(s.parsePriceInput("-5"), null);
  assert.equal(s.parsePriceInput("12,345"), null);
  assert.equal(s.parsePriceInput("abc"), null);
  assert.equal(s.parsePriceInput(""), null);
});

test("comprobante", () => {
  assert.equal(s.proofFileProblem({ type: "image/jpeg", name: "a.jpg", size: 30e6 }), null);
  assert.equal(s.proofFileProblem({ type: "", name: "IMG_1.HEIC", size: 1e6 }), null);
  assert.equal(s.proofFileProblem({ type: "application/pdf", name: "e.pdf", size: 1e6 }), null);
  assert.match(s.proofFileProblem({ type: "application/pdf", name: "e.pdf", size: 11 * 1024 * 1024 }), /10 MB/);
  assert.match(s.proofFileProblem({ type: "text/plain", name: "a.txt", size: 10 }), /foto o un PDF/);
  assert.match(s.proofFileProblem(null), /comprobante/);
});

test("comprobante de compra: solo PDF o mail original", () => {
  assert.equal(s.purchaseProofProblem({ type: "application/pdf", name: "entrada.pdf", size: 1e6 }), null);
  assert.equal(s.purchaseProofProblem({ type: "message/rfc822", name: "compra.eml", size: 1e5 }), null);
  assert.equal(s.purchaseProofProblem({ type: "", name: "Compra RedTickets.EML", size: 1e5 }), null);
  assert.match(s.purchaseProofProblem({ type: "image/png", name: "captura.png", size: 1e5 }), /capturas y fotos no sirven/);
  assert.match(s.purchaseProofProblem({ type: "", name: "IMG_1.HEIC", size: 1e6 }), /capturas y fotos no sirven/);
  assert.match(s.purchaseProofProblem({ type: "text/plain", name: "a.txt", size: 10 }), /PDF o el mail/);
  assert.match(s.purchaseProofProblem({ type: "application/pdf", name: "e.pdf", size: 11 * 1024 * 1024 }), /10 MB/);
  assert.match(s.purchaseProofProblem(null), /comprobante/);
  const tier = { name: "General", faceValue: 1200, currency: "UYU", soldOut: false };
  const withPhoto = { eventId: "e", tier, priceText: "1100", deliveryMethod: "nominal", ticketera: "tickantel", proof: { type: "image/png", name: "a.png", size: 10 } };
  assert.match(s.validateSellForm(withPhoto).proof, /capturas/);
  // Entraste no da comprobante: la captura vale (sale "sin verificar"); el PDF también.
  assert.equal(s.purchaseProofProblem({ type: "image/png", name: "captura.png", size: 1e5 }, "entraste"), null);
  assert.equal(s.purchaseProofProblem({ type: "application/pdf", name: "e.pdf", size: 1e5 }, "entraste"), null);
  assert.match(s.purchaseProofProblem({ type: "image/png", name: "captura.png", size: 1e5 }, "redtickets"), /capturas/);
  assert.equal(s.validateSellForm({ ...withPhoto, ticketera: "entraste" }).proof, undefined);
  assert.equal(s.acceptsScreenshotProof("entraste"), true);
  assert.equal(s.acceptsScreenshotProof("tickantel"), false);
  assert.equal(s.acceptsScreenshotProof(null), false);
  assert.match(s.purchaseProofHint("entraste"), /Entraste no manda comprobante.*no está verificado/);
  assert.match(s.purchaseProofHint("redtickets"), /PDF que te llegó adjunto/);
  assert.match(s.purchaseProofHint(null), /Capturas y fotos no sirven/);
});

test("validación del formulario", () => {
  const tier = { name: "General", faceValue: 1200, currency: "UYU", soldOut: false };
  const ok = { eventId: "e", tier, priceText: "1100", deliveryMethod: "nominal", ticketera: "tickantel", proof: { type: "application/pdf", name: "entrada.pdf", size: 10 } };
  assert.deepEqual({ ...s.validateSellForm(ok) }, {});
  assert.match(s.validateSellForm({ ...ok, priceText: "1300" }).price, /superar/);
  assert.equal(s.validateSellForm({ ...ok, priceText: "1200" }).price, undefined);
  const empty = s.validateSellForm({ eventId: null, tier: null, priceText: "", deliveryMethod: null, ticketera: null, proof: null });
  assert.deepEqual(Object.keys(empty).sort(), ["deliveryMethod", "event", "price", "proof", "ticketera", "tier"]);
});
