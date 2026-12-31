import { api } from "@/lib/api";
import type { Event } from "@/types/events";

export interface LiveEvent extends Pick<Event, "id" | "title" | "date" | "endDate"> {
  bannerUrl?: string;
  location?: string;
  lineup?: string[];
  genre?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadiusMeters?: number | null;
}
export interface LiveStatus {
  isLive: boolean;
  isAtVenue?: boolean;
  event: LiveEvent | null;
  attendanceConfirmed?: boolean;
  /** Pasos que ya tiene guardados el backend para esta fiesta. */
  userSteps?: number;
  /**
   * Desde cuándo cuentan tus pasos (RFC 3339): tu llegada, la primera vez que el backend te confirmó en la geocerca.
   * null si todavía no llegaste. Viene también estando afuera, para ponerse al día al reabrir la app.
   */
  arrivedAt?: string | null;
  /**
   * Desde cuándo acepta tus pasos el backend (RFC 3339): 60 min antes de `arrivedAt`, nunca antes del inicio de la
   * fiesta. La app cuenta desde acá o, en iOS, desde el fin del último tramo en vehículo si cae en esa ventana.
   */
  countFrom?: string | null;
}
export async function getLiveStatus(lat: number, lng: number): Promise<LiveStatus> {
  const { data } = await api.get<LiveStatus>("/v1/events/live-status", { params: { lat, lng } });
  return data;
}
/**
 * Estado en vivo para la ubicación dada. Sin ubicación (GPS caído y sin una lectura reciente) se avisa con
 * `hasLocation=false` para que el backend no la tome como (0, 0).
 */
export async function fetchLiveStatus(location: { lat: number; lng: number } | null): Promise<LiveStatus> {
  const { data } = await api.get<LiveStatus>("/v1/events/live-status", {
    params: location ? { lat: location.lat, lng: location.lng } : { lat: 0, lng: 0, hasLocation: "false" },
  });
  return data;
}
export async function syncDance(input: { eventId: string; stepsCount: number; startTime: string; endTime: string; lat: number; lng: number }): Promise<void> {
  await api.post("/v1/dance/sync", input);
}

/** Una fiesta terminada hace poco en la que estuviste (GET /v1/dance/catch-up). Ver src/lib/nativeLiveStatus.ts. */
export interface PendingDanceCatchUp {
  eventId: string;
  title?: string;
  /** RFC 3339: desde cuándo cuentan tus pasos. */
  countFrom: string;
  /** RFC 3339: fin de la fiesta. */
  endsAt: string;
  /** Pasos que ya tiene guardados el backend. */
  steps: number;
}

export async function fetchPendingCatchUps(): Promise<PendingDanceCatchUp[]> {
  const { data } = await api.get<{ data?: PendingDanceCatchUp[] }>("/v1/dance/catch-up");
  return Array.isArray(data?.data) ? data.data : [];
}

export interface DanceCatchUpInput {
  eventId: string;
  totalSteps: number;
  to: string;
  /** Lo que sigue es para saber qué leyó cada teléfono (dance_step_reports en el backend): no cambia lo que se guarda. */
  from?: string;
  healthSteps?: number;
  sensorSteps?: number;
  platform?: string;
}

/** Manda el TOTAL de pasos del sensor en la fiesta (no un delta): reintentarlo no duplica. */
export async function sendDanceCatchUp(input: DanceCatchUpInput): Promise<{ steps: number }> {
  const { data } = await api.post<{ steps: number }>("/v1/dance/catch-up", input);
  return data;
}
