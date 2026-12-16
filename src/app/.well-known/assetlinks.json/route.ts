// Verificación de App Links de Android. Ver src/lib/appLinks.ts.
import { assetLinks, parseFingerprints } from "@/lib/appLinks";

import { connection } from "next/server";

// Se arma en cada pedido (lee variables de entorno del servidor), no en el build.
export async function GET(): Promise<Response> {
  await connection();
  const fingerprints = parseFingerprints(process.env.ANDROID_CERT_SHA256);
  if (fingerprints.length === 0) return new Response("Not found", { status: 404 });
  return Response.json(assetLinks(fingerprints), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
