import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./crewChatInfo.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  URL,
  decodeURIComponent,
});
const f = exported;
const plain = (value) => JSON.parse(JSON.stringify(value));

const people = [
  { id: "me", name: "Emil Fernandez" },
  { id: "a", name: "Tomas Lanterna" },
  { id: "b", name: "Agustina Fugazot" },
];

test("memberNamesLine: primeros nombres y quien mira al final como Tú", () => {
  assert.equal(f.memberNamesLine(people, "me"), "Tomas, Agustina, Tú");
  assert.equal(f.memberNamesLine(people, "otro"), "Emil, Tomas, Agustina");
  assert.equal(f.memberNamesLine([], "me"), "");
});

test("sortMembers: quien mira primero, después por nombre", () => {
  assert.deepEqual(plain(f.sortMembers(people, "me").map((p) => p.id)), ["me", "b", "a"]);
});

test("avatarPeople: sin quien mira, salvo que esté solo", () => {
  assert.deepEqual(plain(f.avatarPeople(people, "me").map((p) => p.id)), ["a", "b"]);
  assert.deepEqual(plain(f.avatarPeople([people[0]], "me").map((p) => p.id)), ["me"]);
});

test("sharedLinks: del más nuevo al más viejo, sin repetir, eventos con nombre", () => {
  const toInternal = (url) => {
    const parsed = new URL(url);
    return parsed.pathname;
  };
  const messages = [
    { id: "1", sender_id: "a", type: "text", timestamp: "t1", content: "Voy a X 🙌 ¿Quién se suma? https://www.estoesroot.com/events/danzeria-presenta-greggio" },
    { id: "2", sender_id: "b", type: "system", timestamp: "t2", content: "https://ignorar.com" },
    { id: "3", sender_id: "b", type: "text", timestamp: "t3", content: "mirá (https://www.instagram.com/p/abc/). y https://www.estoesroot.com/events/danzeria-presenta-greggio" },
    { id: "4", sender_id: "me", type: "text", timestamp: "t4", content: "sin links" },
  ];
  const links = plain(f.sharedLinks(messages, toInternal));
  assert.equal(links.length, 2);
  assert.equal(links[0].url, "https://www.instagram.com/p/abc/");
  assert.equal(links[0].kind, "web");
  assert.equal(links[0].label, "instagram.com/p/abc");
  assert.equal(links[1].kind, "event");
  assert.equal(links[1].label, "Danzeria presenta greggio");
  assert.equal(links[1].internalPath, "/events/danzeria-presenta-greggio");
  assert.equal(links[1].messageId, "3");
});

test("slugTitle: un UUID queda como Evento", () => {
  assert.equal(f.slugTitle("7f1c2a4e-1111-4222-8333-944445555666"), "Evento");
  assert.equal(f.slugTitle("fiesta-28-nov"), "Fiesta 28 nov");
});

test("chatLinkPath: solo los links de root abren una pantalla de la app", () => {
  const toInternal = (url) => new URL(url).pathname;
  assert.equal(f.chatLinkPath("https://www.estoesroot.com/events/fiesta", toInternal), "/events/fiesta");
  assert.equal(f.chatLinkPath("root://crews/abc", () => "/crews/abc"), "/crews/abc");
  assert.equal(f.chatLinkPath("https://www.instagram.com/p/abc", toInternal), null);
  assert.equal(f.chatLinkPath("https://estoesroot.com.evil.com/login", toInternal), null);
  assert.equal(f.chatLinkPath("https://estoesroot.com@evil.com/login", toInternal), null);
});
