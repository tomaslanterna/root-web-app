import { api } from "@/lib/api";
import type { CreateTestEventInput, Event } from "@/types/events";

/**
 * Eventos de prueba ocultos (solo testers, `event_testers` en el backend). Un usuario que no es tester recibe 403
 * en los tres. No salen en ninguna lista pública; `GET /v1/events/{id}` los devuelve a los testers con `testOnly`.
 */

/** En curso, próximos y terminados hace 7 días como mucho. */
export async function listTestEvents(): Promise<Event[]> {
  const { data } = await api.get<{ events?: Event[] | null }>("/v1/test-events");
  return data.events ?? [];
}

/** El backend ya marca "voy" de quien lo crea. 400 con `error` en español si algo no está bien. */
export async function createTestEvent(input: CreateTestEventInput): Promise<Event> {
  const { data } = await api.post<Event>("/v1/test-events", input);
  return data;
}

/** 404 si el evento no es de prueba (o ya no existe). */
export async function deleteTestEvent(id: string): Promise<void> {
  await api.delete(`/v1/test-events/${encodeURIComponent(id)}`);
}
