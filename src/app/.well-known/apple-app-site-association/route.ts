// Verificación de Universal Links de iOS. Apple lo baja desde su CDN: tiene que responder JSON, sin redirección.
// Ver src/lib/appLinks.ts.
import { appleAppSiteAssociation, DEFAULT_APPLE_TEAM_ID } from "@/lib/appLinks";

import { connection } from "next/server";

// Se arma en cada pedido (lee variables de entorno del servidor), no en el build.
export async function GET(): Promise<Response> {
  await connection();
  const teamId = (process.env.APPLE_TEAM_ID || DEFAULT_APPLE_TEAM_ID).trim();
  return Response.json(appleAppSiteAssociation(teamId), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
