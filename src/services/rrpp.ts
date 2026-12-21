import { api } from "@/lib/api";
import type {
  RrppPanel,
  RrppRanking,
  RrppReferralClaim,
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

/** Guarda mi link de entradas para un evento (`eventId` es el UUID). Devuelve el link normalizado por el backend. */
export async function setMyRrppTicketLink({ eventId, ticketUrl }: { eventId: string; ticketUrl: string }): Promise<RrppTicketLink> {
  const { data } = await api.put<RrppTicketLink>(
    `/v1/events/${encodeURIComponent(eventId)}/rrpps/me/ticket-url`,
    { ticketUrl },
  );
  return data;
}

/** Quita mi link: "Ir a la ticketera" vuelve a usar el link general del evento. */
export async function clearMyRrppTicketLink(eventId: string): Promise<void> {
  await api.delete(`/v1/events/${encodeURIComponent(eventId)}/rrpps/me/ticket-url`);
}
