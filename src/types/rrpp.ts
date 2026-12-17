/** Números de un RRPP en un evento: todos los que trajo, los que hoy tienen "voy" y los que llegaron (geocerca). */
export interface RrppFunnel {
  referred: number;
  going: number;
  arrived: number;
}

export interface RrppPanelEvent extends RrppFunnel {
  eventId: string;
  title: string;
  slug?: string;
  date: string;
  endDate?: string | null;
  location?: string;
  /** Figura como RRPP oficial del evento (`event_rrpps`). */
  official: boolean;
}

/** `GET /v1/rrpp/me`. */
export interface RrppPanel {
  username: string;
  /** Cuentas nuevas creadas después de entrar por su link. */
  signups: number;
  events: RrppPanelEvent[];
}

export interface RrppRankingEntry extends RrppFunnel {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string | null;
  official: boolean;
}

/** `GET /v1/events/{id}/rrpp-ranking`. */
export interface RrppRanking {
  eventId: string;
  title: string;
  rrpps: RrppRankingEntry[];
}

export interface RrppReferralClaim {
  rp: string;
  eventId?: string;
}
