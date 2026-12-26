import test from "node:test";
import assert from "node:assert/strict";
import { fetchProfilePreview, isLinkPreviewBot } from "./profilePreview.ts";

test("solo pide el perfil quien arma la vista previa de un link", () => {
  const imessage = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0";
  assert.equal(isLinkPreviewBot(imessage), true);
  assert.equal(isLinkPreviewBot("WhatsApp/2.23.20.0"), true);
  assert.equal(isLinkPreviewBot("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"), false);
  assert.equal(isLinkPreviewBot("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 300.0"), false);
  assert.equal(isLinkPreviewBot(null), false);
});

test("sin perfil, sin red o sin backend no rompe", async (t) => {
  process.env.NEXT_PUBLIC_BACKEND_API_URL = "https://api.test";
  t.after(() => delete process.env.NEXT_PUBLIC_BACKEND_API_URL);
  const answer = (value) => t.mock.method(globalThis, "fetch", async () => value());
  answer(() => Response.json({ user: { name: "Sofía", avatarUrl: "https://cdn.test/a.jpg" } }));
  assert.deepEqual(await fetchProfilePreview("sofi.mtz"), { name: "Sofía", avatarUrl: "https://cdn.test/a.jpg" });
  answer(() => Response.json({ user: { name: "Sofía", avatarUrl: "users/clave.jpg" } }));
  assert.deepEqual(await fetchProfilePreview("sofi.mtz"), { name: "Sofía", avatarUrl: undefined });
  answer(() => new Response("", { status: 404 }));
  assert.equal(await fetchProfilePreview("nadie"), null);
  answer(() => { throw new Error("sin red"); });
  assert.equal(await fetchProfilePreview("sofi.mtz"), null);
});
