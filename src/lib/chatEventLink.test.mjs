import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const f = {};
const source = fs.readFileSync(new URL("./chatEventLink.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports: f, URL, decodeURIComponent, Intl,
});
const find = (content, host) => {
  const link = f.findEventLink(content, host);
  return link && { ...link };
};

test("findEventLink: el mensaje de la app queda sin la URL", () => {
  assert.deepEqual(find("Voy a SOLOMUN - PDE 🙌 ¿Quién se suma? https://www.estoesroot.com/events/solomun-pde"), {
    slug: "solomun-pde", suffix: "", text: "Voy a SOLOMUN - PDE 🙌 ¿Quién se suma?",
  });
});

test("findEventLink: conserva el ?rp= del RRPP", () => {
  assert.deepEqual(find("https://estoesroot.com/events/solomun-pde?rp=vale"), { slug: "solomun-pde", suffix: "?rp=vale", text: "" });
  assert.equal(find("mirá https://estoesroot.com/events/solomun-pde?rp=vale.").suffix, "?rp=vale");
});

test("findEventLink: links de la web app, de la app nativa y del dominio actual", () => {
  assert.equal(find("https://root-web-app.vercel.app/open/events/x").slug, "x");
  assert.equal(find("root://events/x?rp=a").slug, "x");
  assert.equal(find("http://localhost:3111/events/x", "localhost:3111").slug, "x");
  assert.equal(find("http://localhost:3111/events/x"), null);
});

test("findEventLink: lo que no es un evento de root sigue como link", () => {
  for (const url of [
    "https://otrositio.com/events/x",
    "https://estoesroot.com.evil.com/events/x",
    "https://estoesroot.com@evil.com/events/x",
    "https://www.estoesroot.com/events",
    "https://www.estoesroot.com/events/submit",
    "https://www.estoesroot.com/events/submissions",
    "https://www.estoesroot.com/events/x/afters",
    "https://www.estoesroot.com/events/%E0%A4%A",
    "https://www.estoesroot.com/crews/x",
    "hola",
  ]) assert.equal(find(url), null, url);
});

test("findEventLink: saca la URL del medio sin dejar huecos", () => {
  const url = "https://www.estoesroot.com/events/x";
  assert.equal(find(`Vamos a ${url} el martes`).text, "Vamos a el martes");
  assert.equal(find(`Vamos ${url}, dale`).text, "Vamos, dale");
  assert.equal(find(`Hola\n${url}\nchau`).text, "Hola\n\nchau");
  assert.equal(find(`https://instagram.com/p/1 ${url}`).text, "https://instagram.com/p/1");
});

test("messageEventId: solo un UUID", () => {
  const id = "fdd0e5f0-1002-4335-b777-f59fc2fa96c4";
  assert.equal(f.messageEventId({ eventId: id }), id);
  for (const metadata of [null, undefined, "x", {}, { eventId: 3 }, { eventId: "../users" }]) assert.equal(f.messageEventId(metadata), null);
});

test("cardDay: día en hora de Uruguay", () => {
  assert.equal(f.cardDay(new Date("2026-12-29T23:00:00-03:00")), "Mar 29");
  assert.equal(f.cardDay(new Date("2026-12-30T02:59:00Z")), "Mar 29");
  assert.equal(f.cardDay(new Date("x")), "");
});
