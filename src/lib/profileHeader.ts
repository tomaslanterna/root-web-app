import { parseEventDate } from "./eventDays.ts";
import { EVENT_DEFAULT_DURATION_MS } from "./eventEnd.ts";

/**
 * Cabecera del perfil (`rediseño-perfil/PROMPT.md` de Emil): números de fotos, seguidores y seguidos, y las fiestas a las
 * que va. Lógica pura, tests en `profileHeader.test.mjs`.
 */

/** Hasta 9.999 completo con punto ("1.478"); desde 10.000 abreviado ("12,4 mil", "1,2 M"). Corta, no redondea para arriba. */
export function formatProfileCount(value: number): string {
  const count = Math.max(0, Math.floor(value) || 0);
  if (count < 10_000) return String(count).replace(/\B(?=(\d{3})+$)/g, ".");
  const [unit, suffix] = count < 1_000_000 ? [1_000, "mil"] : [1_000_000, "M"];
  const tenths = Math.floor(count / (unit / 10));
  const whole = String(Math.floor(tenths / 10)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${whole}${tenths % 10 ? `,${tenths % 10}` : ""} ${suffix}`;
}

interface PartyDates {
  date: string;
  endDate?: string | null;
}

/** Las que todavía no terminaron, de la más cercana a la más lejana (el backend las manda al revés, con las pasadas). */
export function upcomingParties<T extends PartyDates>(events: readonly T[], now: number): T[] {
  const start = (event: T) => parseEventDate(event.date).getTime();
  const end = (event: T) => {
    const own = event.endDate ? parseEventDate(event.endDate).getTime() : NaN;
    return Number.isNaN(own) ? start(event) + EVENT_DEFAULT_DURATION_MS : own;
  };
  return events.filter((event) => end(event) > now).sort((a, b) => start(a) - start(b));
}
