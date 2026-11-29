// Recibe los avisos de la política de contenido (CSP) y los deja en los logs del servidor (Vercel → Logs, buscar
// "[csp]"). Sirve para la semana en modo "solo reporte": si después de probar web, iOS y Android no aparece nada
// legítimo, se puede aplicar con CSP_MODE=enforce. Ver next.config.ts.
import { summarizeCspReports } from "@/lib/csp-report";

const MAX_BODY_BYTES = 16 * 1024;

export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  for (const line of summarizeCspReports(payload)) {
    console.warn("[csp]", JSON.stringify(line));
  }
  return new Response(null, { status: 204 });
}
