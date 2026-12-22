/**
 * Destacados patrocinados (dic 2026). Un evento con `sponsoredPosition` tiene un lugar fijo en Destacados: el backend
 * ya lo manda en ese lugar (`domain.ArrangeFeatured`), para todos. Acá solo se decide qué entra al carrusel.
 */

interface SponsorableEvent {
  id: string;
  isFeatured?: boolean;
  sponsoredPosition?: number | null;
}

export function isSponsored(event: SponsorableEvent): boolean {
  return typeof event.sponsoredPosition === "number" && event.sponsoredPosition >= 1;
}

/** Lo que va al carrusel de la respuesta de `/v1/events/featured`: los destacados y los patrocinados, en ese orden. */
export function featuredFromResponse<T extends SponsorableEvent>(events: T[]): T[] {
  return events.filter((event) => event.isFeatured || isSponsored(event));
}
