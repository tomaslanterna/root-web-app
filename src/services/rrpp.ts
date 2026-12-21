import { api } from "@/lib/api";
import type {
  RrppPanel,
  RrppRanking,
  RrppReferralClaim,
  RrppAllTicketLinks,
  RrppTicketLink,
  RrppTicketLinks,
} from "@/types/rrpp";

/**
 * Links de RRPP (`?rp=`). Cuenta un "voy" o una cuenta nueva para el RRPP que trajo a la persona. El backend ignora
 * un alias que no es de un RRPP sin dar error. No redirige al login si la sesión venció: es un aviso de fondo.
 */
export async function claimRrppReferral(claim: RrppReferralClaim): Promise<{ event: boolean; signup: boolean }> {
  const { data } = await api.post<{ event: boolean; signup: boolean }>("/v1/rrpp/referrals", claim, {
    skipAuthRedirect: true,
  });
  return data;
}

/** Panel del RRPP (solo RRPP y ADMIN; el resto recibe 403). */
export async function getRrppPanel(): Promise<RrppPanel> {
  const { data } = await api.get<RrppPanel>("/v1/rrpp/me");
  return { ...data, events: data.events ?? [] };
}

/** Ranking de RRPP de un evento: ADMIN y los RRPP que participan en él. */
export async function getEventRrppRanking(eventId: string): Promise<RrppRanking> {
  const { data } = await api.get<RrppRanking>(`/v1/events/${encodeURIComponent(eventId)}/rrpp-ranking`);
  return { ...data, rrpps: data.rrpps ?? [] };
}

/** Eventos próximos o en curso donde soy RRPP oficial, con mi link de entradas (vacío si no soy RRPP). */
export async function getMyRrppTicketLinks(): Promise<RrppTicketLinks> {
  const { data } = await api.get<RrppTicketLinks>("/v1/rrpp/me/ticket-links");
  return { events: data.events ?? [] };
}

/** Links de todos los RRPP oficiales en los eventos próximos o en curso (solo ADMIN; el resto recibe 403). */
export async function getAllRrppTicketLinks(): Promise<RrppAllTicketLinks> {
  const { data } = await api.get<RrppAllTicketLinks>("/v1/rrpp/ticket-links");
  return { events: (data.events ?? []).map((event) => ({ ...event, rrpps: event.rrpps ?? [] })) };
}

function ticketUrlPath(eventId: string, userId: string): string {
  return `/v1/events/${encodeURIComponent(eventId)}/rrpps/${encodeURIComponent(userId)}/ticket-url`;
}

/**
 * Guarda el link de entradas de un RRPP en un evento (`eventId` es el UUID; `userId` "me" es quien pide, un ADMIN
 * puede pasar el de cualquier RRPP). Devuelve el link normalizado por el backend.
 */
export async function setRrppTicketLink({
  eventId,
  userId = "me",
  ticketUrl,
}: {
  eventId: string;
  userId?: string;
  ticketUrl: string;
}): Promise<RrppTicketLink> {
  const { data } = await api.put<RrppTicketLink>(ticketUrlPath(eventId, userId), { ticketUrl });
  return data;
}

/** Quita el link: "Ir a la ticketera" vuelve a usar el link general del evento. */
export async function clearRrppTicketLink({ eventId, userId = "me" }: { eventId: string; userId?: string }): Promise<void> {
  await api.delete(ticketUrlPath(eventId, userId));
}
