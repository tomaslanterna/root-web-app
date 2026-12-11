/**
 * Links a la pantalla de eventos ya filtrada: /events?city=punta-del-este&when=weekend&going=1&afters=1&country=uy
 *
 * Todo llega de afuera: lo que no se reconoce se ignora y la pantalla abre como siempre. Los nombres de los parámetros
 * están en links ya compartidos: se pueden sumar otros, pero no cambiar estos (tabla en AGENTS.md).
 * La pantalla los aplica con useEventsLink (src/hooks/useEventsLink.ts).
 */
import type { EventCountry } from "./eventCountry";

export type TemporalPreset = "all" | "weekend" | "week" | "month";
export type LinkWhen = "today" | "tomorrow" | "weekend" | "week" | "month";

export interface EventsLink {
  /** Como viene en la URL, en forma de slug ("punta-del-este"). */
  city: string | null;
  country: EventCountry | null;
  when: LinkWhen | null;
  /** Días exactos (AAAA-MM-DD), cuando no hay `when`. */
  from: string;
  until: string;
  going: boolean;
  afters: boolean;
}

/** Filtros de la pantalla que se pueden poner desde un link. */
export interface LinkedFilters {
  location: string;
  startDate: string;
  endDate: string;
  going: boolean;
  afters: boolean;
}

const WHEN: Record<string, LinkWhen> = {
  today: "today",
  tonight: "today",
  tomorrow: "tomorrow",
  weekend: "weekend",
  week: "week",
  month: "month",
};

const COUNTRY: Record<string, EventCountry> = { uy: "UY", uruguay: "UY", ar: "AR", argentina: "AR" };

/** Otras formas de escribir una zona de la lista del backend. */
const CITY_ALIASES: Record<string, string> = {
  maldonado: "punta-del-este",
  punta: "punta-del-este",
  pde: "punta-del-este",
  "buenos-aires": "caba-y-gba",
  "capital-federal": "caba-y-gba",
  gba: "caba-y-gba",
};

const MAX_CITY_LENGTH = 60;

/** "Córdoba" → "cordoba", "Punta del Este" → "punta-del-este". */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// --- Fechas: días del calendario del teléfono, sin horas. ---

export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Desde y hasta de los atajos de "¿Cuándo?". El finde va de viernes a domingo. */
export function temporalRange(preset: TemporalPreset, now: Date): { startDate: string; endDate: string } {
  if (preset === "weekend") {
    const day = now.getDay();
    const friday = addDays(now, day === 0 ? -2 : 5 - day);
    return { startDate: localDay(friday), endDate: localDay(addDays(friday, 2)) };
  }
  if (preset === "week") return { startDate: localDay(now), endDate: localDay(addDays(now, 7)) };
  if (preset === "month") {
    return { startDate: localDay(now), endDate: localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  return { startDate: "", endDate: "" };
}

/** Un día que existe de verdad, o "". */
function validDay(value: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? "");
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return localDay(date) === match[0] ? match[0] : "";
}

/** Las fechas del link como filtros de la pantalla. */
export function linkDates(link: EventsLink, now: Date): { preset: TemporalPreset; startDate: string; endDate: string } {
  if (link.when === "today" || link.when === "tomorrow") {
    const day = localDay(addDays(now, link.when === "today" ? 0 : 1));
    return { preset: "all", startDate: day, endDate: day };
  }
  if (link.when) {
    return { preset: link.when, ...temporalRange(link.when, now) };
  }
  return { preset: "all", startDate: link.from, endDate: link.until };
}

// --- URL ---

/** ?going, ?going=1, ?going=true */
function isOn(value: string | null): boolean {
  return value !== null && ["", "1", "true", "yes"].includes(slugify(value));
}

/** null si la URL no trae ningún filtro válido. */
export function parseEventsLink(search: string, now: Date): EventsLink | null {
  const params = new URLSearchParams(search);
  const city = slugify(params.get("city") ?? "").slice(0, MAX_CITY_LENGTH);
  const rawWhen = params.get("when") ?? "";
  const when = WHEN[slugify(rawWhen)] ?? null;

  let from = "";
  let until = "";
  if (!when) {
    const day = validDay(rawWhen);
    from = day || validDay(params.get("from"));
    until = day || validDay(params.get("to"));
    // Un rango al revés o que ya pasó no muestra nada útil: se abre sin filtro de fecha.
    if ((from && until && from > until) || (until && until < localDay(now))) from = until = "";
  }

  const link: EventsLink = {
    city: city || null,
    country: COUNTRY[slugify(params.get("country") ?? "")] ?? null,
    when,
    from,
    until,
    going: isOn(params.get("going")),
    afters: isOn(params.get("afters")),
  };
  const isEmpty = !link.city && !link.country && !link.when && !link.from && !link.until && !link.going && !link.afters;
  return isEmpty ? null : link;
}

/** El link, siempre en el mismo orden y forma. */
export function eventsLinkPath(link: EventsLink): string {
  const params = new URLSearchParams();
  if (link.city) params.set("city", link.city);
  if (link.when) params.set("when", link.when);
  else if (link.from && link.from === link.until) params.set("when", link.from);
  else {
    if (link.from) params.set("from", link.from);
    if (link.until) params.set("to", link.until);
  }
  if (link.going) params.set("going", "1");
  if (link.afters) params.set("afters", "1");
  if (link.country) params.set("country", link.country.toLowerCase());
  const query = params.toString();
  return query ? `/events?${query}` : "/events";
}

/** Link a lo que se está viendo (para volver después de ingresar). */
export function pathForFilters(filters: LinkedFilters, preset: TemporalPreset, country: EventCountry | null): string {
  return eventsLinkPath({
    city: slugify(filters.location).slice(0, MAX_CITY_LENGTH) || null,
    country,
    when: preset === "all" ? null : preset,
    from: filters.startDate,
    until: filters.endDate,
    going: filters.going,
    afters: filters.afters,
  });
}

// --- Ciudad ---

/** La zona de la lista que corresponde a la ciudad del link: exacta o, si hay una sola, la que empieza igual. */
export function matchZone(city: string, zones: readonly string[]): string | null {
  const wanted = CITY_ALIASES[city] ?? city;
  const exact = zones.find((name) => slugify(name) === wanted);
  if (exact) return exact;
  const similar = zones.filter((name) => slugify(name).startsWith(`${wanted}-`));
  return similar.length === 1 ? similar[0] : null;
}

const LOWERCASE_WORDS = new Set(["de", "del", "y", "la", "las", "los", "el"]);

/** Sin una zona que coincida se busca como texto: "villa-del-parque" → "Villa del Parque". */
export function cityText(city: string): string {
  return (CITY_ALIASES[city] ?? city)
    .split("-")
    .map((word, index) => (index > 0 && LOWERCASE_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}
