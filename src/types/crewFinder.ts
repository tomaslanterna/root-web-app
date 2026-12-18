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
  /**
   * Tiene el teléfono bloqueado (o root en segundo plano) en una fiesta con "Compartir en las fiestas": la app de iOS
   * sigue con UWB y su token llega en `uwbToken`. Backends viejos no lo mandan.
   */
  reachable?: boolean;
  /** Te está buscando ahora (tiene Localizar abierto hacia vos). Backends viejos no lo mandan. */
  searchingYou?: boolean;
  /** Solo en la app: `live` vale por `reachable` (teléfono bloqueado), no por tener la pantalla abierta. */
  lockedOnly?: boolean;
  /** Sus claves para reconocerlo por Bluetooth (solo si los dos comparten; backends viejos no las mandan). */
  nearbyKeys?: CrewFinderNearbyKey[];
}

/** Una clave del día (UTC) para el Bluetooth directo (16 bytes en base64). */
export interface CrewFinderNearbyKey {
  day: string;
  key: string;
}

export interface CrewFinderState {
  crewId: string;
  sharing: boolean;
  /** Activaste "compartir en las fiestas" en esta crew (backends viejos no lo mandan). */
  autoShare?: boolean;
  members: CrewFinderMember[];
  serverTime: string;
  /** Tus claves para el Bluetooth directo (solo si compartís; backends viejos no las mandan). */
  nearby?: { keys: CrewFinderNearbyKey[] };
}

export interface CrewFinderShareInput {
  lat?: number;
  lng?: number;
  accuracy?: number;
  observedAt?: string;
  uwb?: { userId: string; token: string }[];
  /** A quién buscás ahora (Localizar abierto); "" deja de buscar. Le avisa a su app con el teléfono bloqueado. */
  searching?: string;
}

export interface CrewFinderAutoShareInput {
  lat: number;
  lng: number;
  accuracy: number;
  observedAt: string;
}
