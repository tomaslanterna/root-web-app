/** Números de un RRPP en un evento: todos los que trajo, los que hoy tienen "voy" y los que llegaron (geocerca). */
export interface RrppFunnel {
  referred: number;
  going: number;
  arrived: number;
  /** Clics al link de entradas que llegaron por él. Falta con un backend anterior. */
  ticketClicks?: number;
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
  /** Todos los clics al link de entradas del evento, con y sin RRPP. */
  ticketClicks?: number;
  rrpps: RrppRankingEntry[];
}

export interface RrppReferralClaim {
  rp: string;
  eventId?: string;
}

/** Un evento próximo o en curso donde la persona es RRPP oficial, con su link de entradas. */
export interface RrppAssignedEvent {
  eventId: string;
  title: string;
  slug?: string;
  date: string;
  endDate?: string | null;
  location?: string;
  flyerUrl?: string;
  /** Link general del evento: el que abre "Ir a la ticketera" si el RRPP no cargó el suyo. */
  eventTicketUrl?: string | null;
  /** Link propio del RRPP para este evento. */
  ticketUrl?: string | null;
}

/** `GET /v1/rrpp/me/ticket-links`. */
export interface RrppTicketLinks {
  events: RrppAssignedEvent[];
}

/** Un RRPP oficial con su link, en el listado de ADMIN. */
export interface RrppTicketLinkPerson {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string | null;
  ticketUrl?: string | null;
}

/** Un evento con sus RRPP oficiales y el link de cada uno. */
export interface RrppEventTicketLinks extends Omit<RrppAssignedEvent, "ticketUrl"> {
  rrpps: RrppTicketLinkPerson[];
}

/** `GET /v1/rrpp/ticket-links` (solo ADMIN). */
export interface RrppAllTicketLinks {
  events: RrppEventTicketLinks[];
}

/** `PUT /v1/events/{id}/rrpps/{userId}/ticket-url`. */
export interface RrppTicketLink {
  eventId: string;
  userId: string;
  ticketUrl: string;
}
