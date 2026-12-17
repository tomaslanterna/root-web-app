import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./rrppPanel.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: api },
);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("el embudo muestra trajiste, con voy y llegaron con su porcentaje", () => {
  assert.deepEqual(plain(api.funnelSteps({ referred: 8, going: 6, arrived: 3 })), [
    { key: "referred", label: "Trajiste", value: 8, percent: 100, rate: null },
    { key: "going", label: "Con voy", value: 6, percent: 75, rate: "75% del total" },
    { key: "arrived", label: "Llegaron", value: 3, percent: 38, rate: "38% del total" },
  ]);
});

test("sin gente las barras quedan vacías y sin porcentaje", () => {
  const steps = plain(api.funnelSteps({ referred: 0, going: 0, arrived: 0 }));
  assert.deepEqual(steps.map((s) => [s.percent, s.rate]), [[0, null], [0, null], [0, null]]);
});
