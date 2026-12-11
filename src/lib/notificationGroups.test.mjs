import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./notificationGroups.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
    Number, Map,
  });
  return exported;
}

// Los arrays vienen de otro contexto de vm: se comparan por valor.
const plain = (value) => JSON.parse(JSON.stringify(value));

const chat = (id, chatId, { data = {}, ...extra } = {}) => ({ id, type: "chat.message", category: "messages", title: "Crew", body: id, createdAt: "", scheduledAt: "", ...extra, data: { chat_id: chatId, ...data } });
const other = (id, extra = {}) => ({ id, type: "social.follow", category: "social", title: "x", body: id, data: {}, createdAt: "", scheduledAt: "", ...extra });

test("groupNotifications: 500 mensajes de una crew quedan en una fila y no tapan al resto", () => {
  const { groupNotifications } = load();
  const items = [];
  for (let i = 0; i < 500; i++) items.push(chat(`m${i}`, "crew-1"));
  items.splice(3, 0, other("follow"));
  items.push(other("event"));
  const groups = groupNotifications(items);
  assert.deepEqual(plain(groups.map(g => g.item.id)), ["m0", "follow", "event"]);
  assert.equal(groups[0].ids.length, 500);
  assert.equal(groups[0].unread, 500);
  assert.equal(groups[0].isUnread, true);
});

test("groupNotifications: usa data.count del backend agrupado y separa chats distintos", () => {
  const { groupNotifications } = load();
  const groups = groupNotifications([
    chat("a", "crew-1", { data: { count: "12" } }),
    chat("b", "direct-1"),
    other("f", { readAt: "2026-12-11" }),
  ]);
  assert.deepEqual(plain(groups.map(g => [g.item.id, g.unread])), [["a", 12], ["b", 1], ["f", 0]]);
});

test("groupNotifications: las leídas no suman; el grupo sigue sin leer si alguna lo está", () => {
  const { groupNotifications } = load();
  const [group] = groupNotifications([
    chat("a", "crew-1", { readAt: "2026-12-11" }),
    chat("b", "crew-1"),
    chat("c", "crew-1", { readAt: "2026-12-11" }),
  ]);
  assert.equal(group.unread, 1);
  assert.equal(group.isUnread, true);
  assert.deepEqual(plain(group.ids), ["a", "b", "c"]);
});

test("groupNotifications: sin chat_id no se agrupa", () => {
  const { groupNotifications } = load();
  const broken = { ...chat("a", ""), data: {} };
  assert.equal(groupNotifications([broken, { ...broken, id: "b" }]).length, 2);
});

test("groupCountLabel: solo con 2 o más sin leer, tope 99+", () => {
  const { groupCountLabel } = load();
  const item = chat("a", "c");
  assert.equal(groupCountLabel({ item, unread: 1 }), null);
  assert.equal(groupCountLabel({ item, unread: 3 }), "3 mensajes nuevos");
  assert.equal(groupCountLabel({ item, unread: 250 }), "99+ mensajes nuevos");
  assert.equal(groupCountLabel({ item: other("f"), unread: 5 }), null);
});
