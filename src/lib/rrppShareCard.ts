/**
 * Imágenes para compartir de RRPP (evento y perfil). Lógica pura: tamaños, textos y cortes de línea. El dibujo con
 * canvas está en `src/services/rrppShare.ts`.
 */
import { parseEventDate } from "@/lib/eventDays";

export type ShareCardFormat = "story" | "post";

/** Historia de Instagram 9:16 y posteo 4:5. */
export const SHARE_CARD_SIZES: Record<ShareCardFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
};

const WEEKDAYS = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

/** "SÁB 20 DIC · 23:59" en hora de Montevideo, como el resto de la app. "" si la fecha no es válida. */
export function shareDateLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const date = parseEventDate(raw);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Montevideo",
      weekday: "short",
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const weekday = WEEKDAYS[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday)] ?? "";
  const month = MONTHS[Number(parts.month) - 1] ?? "";
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `${weekday} ${parts.day} ${month} · ${hour}:${parts.minute}`;
}

/**
 * Corta un texto en líneas que entran en `maxWidth` según `measure`. Si no entra en `maxLines`, la última termina
 * en "…". Una palabra más larga que el ancho se corta por letras.
 */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: (value: string) => number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  const push = (line: string) => lines.push(line);
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) push(current);
    if (measure(word) <= maxWidth) {
      current = word;
      continue;
    }
    let piece = "";
    for (const char of word) {
      if (measure(piece + char) > maxWidth && piece) {
        push(piece);
        piece = char;
      } else piece += char;
    }
    current = piece;
  }
  if (current) push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

/** Las próximas `limit` fechas (las que todavía no terminaron), de la más cercana a la más lejana. */
export function upcomingShareEvents<T extends { date: string; endDate?: string | null }>(events: readonly T[], now: Date, limit = 3): T[] {
  const sevenHours = 7 * 60 * 60 * 1000;
  return events
    .map((event) => ({ event, start: parseEventDate(event.date).getTime() }))
    .filter(({ event, start }) => {
      if (Number.isNaN(start)) return false;
      const end = event.endDate ? parseEventDate(event.endDate).getTime() : start + sevenHours;
      return (Number.isNaN(end) ? start + sevenHours : end) > now.getTime();
    })
    .sort((a, b) => a.start - b.start)
    .slice(0, limit)
    .map(({ event }) => event);
}

/** Texto que acompaña la imagen al compartir: el link también va en el portapapeles para el sticker de Instagram. */
export function shareCaption(kind: "event" | "profile", title: string, link: string): string {
  return kind === "event" ? `${title} · Sumate desde root: ${link}` : `Mis próximas fechas en root: ${link}`;
}
