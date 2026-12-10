// País desde el que se conecta el teléfono, según Vercel. Se usa para elegir de qué país mostrar los eventos cuando no
// hay permiso de ubicación (src/lib/eventCountry.ts). No se guarda nada.
export async function GET(request: Request): Promise<Response> {
  // En desarrollo no está el header de Vercel: se simula con DEV_IP_COUNTRY=AR (o BR, para probar "otro país").
  const devCountry = process.env.NODE_ENV === "development" ? (process.env.DEV_IP_COUNTRY ?? "UY") : null;
  const country = request.headers.get("x-vercel-ip-country") ?? devCountry;
  return Response.json({ country }, { headers: { "Cache-Control": "private, no-store" } });
}
