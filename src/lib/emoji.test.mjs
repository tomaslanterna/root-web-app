import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./emoji.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports: exported,
  Intl,
  TextEncoder,
  Array,
});
const { isSingleEmoji, firstEmoji, QUICK_REACTIONS } = exported;

test("acepta un emoji del teclado, con tono de piel, uniones, banderas y keycaps", () => {
  for (const emoji of ["🔥", "❤️", "❤", "😂", "👍🏽", "👩‍💻", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🇺🇾", "1️⃣", "#️⃣", "🪩", "🫶", ...QUICK_REACTIONS]) {
    assert.equal(isSingleEmoji(emoji), true, emoji);
  }
});

test("rechaza texto, varios emojis y basura", () => {
  for (const value of ["", " ", "a", "ok", "1", "#", "🔥🔥", "😂a", "🇺🇾🇦🇷", "<b>", "‍"]) {
    assert.equal(isSingleEmoji(value), false, JSON.stringify(value));
  }
});

test("toma el primer emoji de lo que manda el teclado", () => {
  assert.equal(firstEmoji("🔥🔥"), "🔥");
  assert.equal(firstEmoji("  👍🏽 jaja"), "👍🏽");
  assert.equal(firstEmoji("jaja 😂"), "😂");
  assert.equal(firstEmoji("hola"), null);
});

test("tocar una reacción la pone o la saca sin esperar al servidor", () => {
  const { applyReactionToggle } = exported;
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const start = [{ emoji: "🔥", count: 2, reacted: false }, { emoji: "😂", count: 1, reacted: true }];
  assert.deepEqual(plain(applyReactionToggle(start, "🔥")), [{ emoji: "🔥", count: 3, reacted: true }, { emoji: "😂", count: 1, reacted: true }]);
  assert.deepEqual(plain(applyReactionToggle(start, "😂")), [{ emoji: "🔥", count: 2, reacted: false }]);
  assert.deepEqual(plain(applyReactionToggle(start, "🙌")), [...start, { emoji: "🙌", count: 1, reacted: true }]);
});
