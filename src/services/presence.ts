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
  userSteps?: number;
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
