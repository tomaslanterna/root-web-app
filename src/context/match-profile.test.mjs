import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./MatchContext.tsx", import.meta.url), "utf8");

test("las preferencias del matcher se guardan por cuenta y no pasan a la próxima", () => {
  assert.match(source, /localStorage\.setItem\(`\$\{STORAGE_KEYS\.VIBE_PROFILE\}:\$\{userId\}`/);
  assert.match(source, /setPreferences\(savedProfile \? JSON\.parse\(savedProfile\) : DEFAULT_CURRENT_VIBE_PROFILE\)/);
});
