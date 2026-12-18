import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./rrppTicket.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api, URL },
);
const { rrppTicketUrl } = api;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("sin link propio del RRPP se usa el de entradas del evento", () => {
  assert.deepEqual(plain(rrppTicketUrl(undefined, " https://ticketera.uy/fiesta ")), {
    url: "https://ticketera.uy/fiesta",
    own: false,
  });
});

test("el link propio del RRPP manda sobre el del evento", () => {
  assert.deepEqual(plain(rrppTicketUrl("https://ticketera.uy/fiesta?rp=vale", "https://ticketera.uy/fiesta")), {
    url: "https://ticketera.uy/fiesta?rp=vale",
    own: true,
  });
});

test("sin ningún link no hay botón", () => {
  assert.equal(rrppTicketUrl(null, "  "), null);
  assert.equal(rrppTicketUrl(undefined, undefined), null);
});

test("solo abre links http(s)", () => {
  assert.equal(rrppTicketUrl("javascript:alert(1)", "notaurl"), null);
  assert.equal(plain(rrppTicketUrl("javascript:alert(1)", "https://a.uy")).url, "https://a.uy");
});
