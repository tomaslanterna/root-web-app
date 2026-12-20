import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load() {
  const exported = {};
  const source = fs.readFileSync(new URL("./eventPreview.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports: exported,
    Date,
    Map,
  });
  return exported;
}

const event = { id: "32E6703C-8063-4913-A836-B10493DC2B63", slug: "danzeria-presenta-greggio", title: "Danzeria" };

test("la vista previa se encuentra por id o por slug, sin importar mayúsculas", () => {
  const p = load();
  p.rememberEventPreview(event, 1000);
  assert.equal(p.eventPreview(event.id.toLowerCase(), 1000), event);
  assert.equal(p.eventPreview("Danzeria-Presenta-Greggio", 1000), event);
  assert.equal(p.eventPreview("otro", 1000), null);
});

test("la vista previa vence", () => {
  const p = load();
  p.rememberEventPreview(event, 0);
  assert.equal(p.eventPreview(event.slug, p.PREVIEW_MAX_AGE_MS), event);
  assert.equal(p.eventPreview(event.slug, p.PREVIEW_MAX_AGE_MS + 1), null);
});

test("el pedido adelantado se toma una sola vez, por id o por slug", async () => {
  const p = load();
  const request = Promise.resolve({ ...event, artists: [] });
  p.holdEventRequest(event, request, 0);
  assert.equal(p.hasEventRequest(event.id, 10), true);
  assert.equal(p.takeEventRequest(event.slug, 10), request);
  assert.equal(p.takeEventRequest(event.id, 10), null);
  assert.equal(p.hasEventRequest(event.slug, 10), false);
});

test("un pedido viejo no se usa", () => {
  const p = load();
  p.holdEventRequest(event, Promise.resolve(event), 0);
  assert.equal(p.takeEventRequest(event.id, p.REQUEST_MAX_AGE_MS + 1), null);
});

test("si el pedido falla se olvida, para que el detalle pida otro", async () => {
  const p = load();
  const request = Promise.reject(new Error("sin red"));
  p.holdEventRequest(event, request, Date.now());
  await request.catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(p.hasEventRequest(event.id), false);
});
