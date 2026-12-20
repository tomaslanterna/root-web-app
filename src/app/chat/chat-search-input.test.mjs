import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const chat = fs.readFileSync(new URL("./ChatList.tsx", import.meta.url), "utf8");

const boxOf = (source, anchor) => {
  const at = source.indexOf(anchor);
  const open = source.lastIndexOf("<div className=\"", at);
  return source.slice(open, source.indexOf("\">", open) + 2);
};

test("the chat search box uses the app's glass, like the home header and filters", () => {
  const chatBox = boxOf(chat, 'aria-label="Buscar conversaciones"');
  for (const token of ["glass", "h-10", "rounded-full"]) {
    assert.ok(chatBox.includes(token), `chat search box is missing ${token}`);
  }
});

test("the chat search box cannot be squeezed by the flex column that holds the conversations", () => {
  // ChatList is a fixed-height flex column: without shrink-0 a long list squeezes the box.
  assert.match(boxOf(chat, 'aria-label="Buscar conversaciones"'), /\bshrink-0\b/);
});

test("the inbox filters reuse the home glass chips", () => {
  assert.match(chat, /"home-chip", !active && "glass"/);
  for (const label of ["Todos", "No leídos", "Crews"]) assert.ok(chat.includes(`label: "${label}"`), label);
});
