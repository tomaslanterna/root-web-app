/**
 * "Mandanos tu evento": eventos que manda la gente y el equipo revisa antes de publicar.
 * Contrato del backend en `root-backend-service/AFTERS.md`.
 */

import type { EventCountry } from "@/lib/eventCountry";

export type EventSubmitterRole = "organizer" | "rrpp" | "fan";
export type EventSubmissionStatus = "pending" | "published" | "rejected";

export interface EventSubmission {
  id: string;
  name: string;
  startsAt: string;
  venueName: string;
  venueAddress: string;
  /** null en los envíos anteriores a que se preguntara. */
  country?: EventCountry | null;
  flyerUrl: string;
  ticketUrl: string | null;
  lineup: string | null;
  genres: string[];
  submitterRole: EventSubmitterRole;
  status: EventSubmissionStatus;
  rejectReason: string | null;
  /** Evento creado al publicarlo. */
  eventId: string | null;
  /** Clics al link de entradas; solo en los publicados que mandó como organizador. */
  ticketClicks?: number;
  createdAt: string;
}

/** Lo que ve un ADMIN al revisar: además, el contacto y quién lo mandó. */
export interface AdminEventSubmission extends EventSubmission {
  contact: string;
  submitter: { userId: string; name: string; username: string; avatarUrl: string | null };
}

export interface EventSubmissionInput {
  name: string;
  startsAt: string;
  venueName: string;
  venueAddress: string;
  country: EventCountry;
  flyerKey: string;
  ticketUrl?: string;
  lineup?: string;
  genres: string[];
  submitterRole: EventSubmitterRole;
  contact: string;
  rightsConfirmed: true;
}

export const EVENT_SUBMISSION_GENRES = ["Techno", "House", "Tech House", "Melodic Techno", "Afro House", "Hard Techno"] as const;

export const SUBMITTER_ROLE_LABELS: Record<EventSubmitterRole, string> = {
  organizer: "Organizo el evento",
  rrpp: "Soy RRPP",
  fan: "Lo vi y quiero que esté",
};
