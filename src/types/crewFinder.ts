/** "Buscar a la crew" (`/v1/crews/{id}/finder`). Contrato en `CREW_FINDER.md` del backend (root-backend-service). */

export interface CrewFinderLocation {
  lat: number;
  lng: number;
  /** Metros. */
  accuracy: number;
  /** RFC 3339: cuándo se tomó la lectura. */
  at: string;
}

export interface CrewFinderMember {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  /** Comparte la ubicación ahora (se ve aunque vos no compartas). */
  sharing: boolean;
  /** Tiene la pantalla abierta (mandó algo hace menos de un minuto). */
  live: boolean;
  /** Solo si vos también compartís. */
  location: CrewFinderLocation | null;
  /** Token UWB que esta persona generó para vos (base64), si tiene la pantalla abierta. */
  uwbToken: string | null;
  lastSeenAt: string | null;
  /** Activó "compartir en las fiestas" en esta crew (backends viejos no lo mandan). */
  autoShare?: boolean;
}

export interface CrewFinderState {
  crewId: string;
  sharing: boolean;
  /** Activaste "compartir en las fiestas" en esta crew (backends viejos no lo mandan). */
  autoShare?: boolean;
  members: CrewFinderMember[];
  serverTime: string;
}

export interface CrewFinderShareInput {
  lat?: number;
  lng?: number;
  accuracy?: number;
  observedAt?: string;
  uwb?: { userId: string; token: string }[];
}

export interface CrewFinderAutoShareInput {
  lat: number;
  lng: number;
  accuracy: number;
  observedAt: string;
}
