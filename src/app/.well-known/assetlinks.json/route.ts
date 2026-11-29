// Verificación de App Links de Android. Ver src/lib/appLinks.ts.
import { assetLinks, parseFingerprints } from "@/lib/appLinks";

export const dynamic = "force-dynamic";

export function GET(): Response {
  const fingerprints = parseFingerprints(process.env.ANDROID_CERT_SHA256);
  if (fingerprints.length === 0) return new Response("Not found", { status: 404 });
  return Response.json(assetLinks(fingerprints), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
