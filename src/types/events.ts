import type { TempCrewsEventSummary } from "@/types/tempCrews";
import type { AftersEventSummary } from "@/types/afters";

export type EventRSVPStatus = "going" | "not_going";

export interface Artist {
  id: string;
  name: string;
  artistType: string;
  isExample?: boolean;
  genres: string[];
  avatarUrl?: string;
  socialLinks?: Record<string, unknown>;
}

export interface EventArtist {
  eventId: string;
  artistId: string;
  performanceTime?: string;
  isHeadliner: boolean;
  artist?: Artist;
}

export interface EventRRPP {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string | null;
  position?: number;
  /**
   * Link de entradas propio de este RRPP (lo carga en Ajustes → "Mis links de entradas"). Sin él, "Ir a la ticketera"
   * usa el `ticketUrl` del evento (`rrppTicketUrl`).
   */
  ticketUrl?: string | null;
}

export interface TicketTier {
  name: string;
  /** null en los lotes sin precio (por ejemplo, canjes de bancos). */
  price: number | null;
  currency: string;
  soldOut: boolean;
  fewRemaining: boolean;
}

export interface Event {
  id: string;
  /** Para la URL (/events/<slug>). Si no viene, el link usa el id. */
  slug?: string | null;
  title: string;
  producerId?: string;
  date: string;
  endDate?: string;
  location: string;
  department?: string | null;
  country?: string | null;
  latitude?: number;
  longitude?: number;
  /** Radio de la geocerca en metros (si el backend lo manda; sin dato, el de siempre). */
  geofenceRadiusMeters?: number | null;
  /** Evento de prueba oculto: solo lo ven los testers (`/settings/test-events`). */
  testOnly?: boolean;
  cinematicBannerUrl: string;
  description: string;
  lineup: string[];
  artists?: EventArtist[];
  /** Solo en el detalle: RRPPs oficiales, ya ordenados por position y nombre. */
  rrpps?: EventRRPP[];
  genre?: string;
  price?: number;
  isFree: boolean;
  isFeatured: boolean;
  /**
   * Lugar fijo en Destacados (1 = primero) de un evento patrocinado; sin el dato no lo es. El backend ya lo manda en
   * ese lugar. Ver `src/lib/sponsoredEvents.ts`.
   */
  sponsoredPosition?: number | null;
  goingCount: number;
  notGoingCount: number;
  userRsvp?: EventRSVPStatus | null;
  /**
   * Personas que seguís y marcaron "Voy" (hasta 3), para la home. El backend todavía no lo manda en el listado: sin el
   * dato la home muestra "N van" y no pone avatares.
   */
  followedGoing?: EventFollowedPerson[] | null;
  ticketTiers?: TicketTier[];
  ticketSource?: string;
  ticketUrl?: string;
  ticketInfoFetchedAt?: string;
  createdAt: string;
  /** Solo en el detalle: resumen de crews temporales (si el backend lo incluye). */
  tempCrews?: TempCrewsEventSummary | null;
  /** Solo en el detalle: afters del evento, en la misma consulta (sin otro request). */
  afters?: AftersEventSummary | null;
}

/**
 * Cuerpo de `POST /v1/test-events`. Las horas van como "YYYY-MM-DDTHH:mm" sin zona: el backend las toma como hora
 * de Montevideo. Validación en `src/lib/testEvents.ts`.
 */
export interface CreateTestEventInput {
  title: string;
  startsAt: string;
  endsAt: string;
  latitude: number;
  longitude: number;
  /** 50–1000; sin dato el backend usa 150. */
  geofenceRadiusMeters?: number;
  location?: string;
}

export interface EventFollowedPerson {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string | null;
}

export interface EventAttendee {
  id: string;
  name: string;
  username: string;
  avatarUrl?: string;
  isKycVerified: boolean;
}

export interface EventComment {
  id: string;
  targetId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  /** El autor tiene la identidad verificada (KYC): se muestra el tick. */
  isVerified?: boolean;
  content: string;
  timestamp: string;
}

export interface PageMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PageMeta;
}

export type EventListResponse = PaginatedResponse<Event>;

export interface RSVPResponse {
  success: boolean;
  goingCount: number;
  notGoingCount: number;
  userRsvp: EventRSVPStatus | null;
}

/** Zona con eventos próximos en un país (GET /v1/events/filters), de la que tiene más a la que tiene menos. */
export interface EventZone {
  name: string;
  count: number;
}

export interface EventFilters {
  genre: string;
  location: string;
  priceType: "all" | "free" | "paid";
  minPrice: string;
  maxPrice: string;
  startDate: string;
  endDate: string;
}
