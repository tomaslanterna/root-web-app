import { test } from "node:test";
import assert from "node:assert/strict";
import { appleAppSiteAssociation, assetLinks, parseFingerprints } from "./appLinks.ts";

const FP = "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89";

test("huellas: con y sin dos puntos, minúsculas, sin duplicados ni basura", () => {
  const plain = FP.replaceAll(":", "").toLowerCase();
  assert.deepEqual(parseFingerprints(` ${FP}, ${plain}, nada, AB:CD `), [FP]);
  assert.deepEqual(parseFingerprints(undefined), []);
  assert.deepEqual(parseFingerprints(""), []);
});

test("assetlinks con el paquete de la app", () => {
  const [entry] = assetLinks([FP]);
  assert.equal(entry.target.package_name, "com.emnetwork.root");
  assert.deepEqual(entry.target.sha256_cert_fingerprints, [FP]);
});

test("AASA: excluye login web y API antes del comodín", () => {
  const { details } = appleAppSiteAssociation("TEAM123").applinks;
  assert.deepEqual(details[0].appIDs, ["TEAM123.com.emnetwork.root"]);
  const comps = details[0].components;
  assert.deepEqual(comps.at(-1), { "/": "*" });
  assert.ok(comps.slice(0, -1).every((c) => c.exclude === true));
  assert.ok(comps.some((c) => c["/"] === "/auth/*"));
});
