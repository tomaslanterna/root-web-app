/**
 * Destacados patrocinados (dic 2026). Un evento con `sponsoredPosition` tiene un lugar fijo en Destacados: el backend
 * ya lo manda en ese lugar (`domain.ArrangeFeatured`), para todos y aunque lo hayan marcado "No me interesa". Acá solo
 * se decide qué se muestra: los patrocinados no se esconden ni se pueden descartar del carrusel, y llevan la etiqueta
 * "Patrocinado".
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

/** Saca del carrusel lo que la persona marcó "No me interesa" en este teléfono, menos los patrocinados. */
export function visibleFeatured<T extends SponsorableEvent>(events: T[], hidden: ReadonlySet<string>): T[] {
  return events.filter((event) => isSponsored(event) || !hidden.has(event.id));
}
