import { api } from "@/lib/api";
import type { RrppPanel, RrppRanking, RrppReferralClaim } from "@/types/rrpp";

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
