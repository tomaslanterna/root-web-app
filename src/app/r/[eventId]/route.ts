// /r/<evento>?rp=<rrpp>: cuenta el clic al link de entradas y redirige a la ticketera. Ver src/lib/ticketRedirect.ts.
import { isAutomatedVisit, resolveTicketUrl } from "@/lib/ticketRedirect";

type Context = { params: Promise<{ eventId: string }> };

function redirectTo(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const { eventId } = await params;
  const eventPage = `/events/${encodeURIComponent(eventId)}`;
  // Una vista previa del link muestra el evento, y no cuenta.
  if (isAutomatedVisit(request.headers)) return redirectTo(eventPage);

  const backend = process.env.NEXT_PUBLIC_BACKEND_API_URL || process.env.BACKEND_PUBLIC_API_URL;
  if (!backend) return redirectTo(eventPage);
  const query = new URL(request.url).searchParams;
  const url = await resolveTicketUrl({
    backend,
    eventId,
    rp: query.get("rp"),
    eventLink: query.get("to") === "evento",
  });
  return redirectTo(url ?? eventPage);
}

// Sin esto Next responde HEAD con el GET y se contaría un clic.
export async function HEAD(_request: Request, { params }: Context): Promise<Response> {
  return redirectTo(`/events/${encodeURIComponent((await params).eventId)}`);
}
