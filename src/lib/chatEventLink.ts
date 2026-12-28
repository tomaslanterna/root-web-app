/**
 * El link a un evento de root adentro de un mensaje de chat, para mostrarlo como tarjeta (`MessageEventCard`). Lógica
 * pura, sin React: tests en `chatEventLink.test.mjs`.
 */

const URL_PATTERN = /(?:https?:\/\/|root:\/\/)[^\s]+/gi;
const TRAILING_PUNCTUATION = /[).,;:!?¿¡"'»]+$/;
const ROOT_HOSTS = new Set(["estoesroot.com", "www.estoesroot.com", "root-web-app.vercel.app"]);
/** Rutas de `/events/…` que no son un evento. */
const RESERVED = new Set(["submit", "submissions"]);

export interface ChatEventLink {
  /** Slug o id que venía en el link. */
  slug: string;
  /** Query y hash del link, tal cual: ahí viaja el `?rp=` del RRPP. */
  suffix: string;
  /** El mensaje sin la URL; vacío si el mensaje era solo el link. */
  text: string;
}

/**
 * El primer link a un evento del mensaje, o null. Solo `/events/<slug>`: una subpágina (`/events/x/afters`) sigue
 * siendo un link común. `currentHost`: el dominio donde corre la app (vistas previas, desarrollo).
 */
export function findEventLink(content: string, currentHost?: string): ChatEventLink | null {
  for (const match of content.matchAll(URL_PATTERN)) {
    const url = match[0].replace(TRAILING_PUNCTUATION, "");
    const parsed = parseEventUrl(url, currentHost);
    if (parsed) return { ...parsed, text: withoutRange(content, match.index, match.index + url.length) };
  }
  return null;
}

function parseEventUrl(raw: string, currentHost?: string): { slug: string; suffix: string } | null {
  try {
    const url = new URL(raw);
    const host = url.host.toLowerCase();
    let path = url.pathname;
    if (url.protocol === "root:") path = `/${host}${path}`;
    else if (!ROOT_HOSTS.has(host) && host !== currentHost?.toLowerCase()) return null;
    const slug = /^\/(?:open\/)?events\/([^/]+)\/?$/i.exec(path)?.[1];
    if (!slug) return null;
    const decoded = decodeURIComponent(slug);
    return RESERVED.has(decoded.toLowerCase()) ? null : { slug: decoded, suffix: `${url.search}${url.hash}` };
  } catch {
    return null;
  }
}

/** Saca la URL sin dejar un espacio doble ni un renglón vacío donde estaba. */
function withoutRange(content: string, start: number, end: number): string {
  const before = content.slice(0, start).replace(/[ \t]+$/, "");
  const after = content.slice(end).replace(/^[ \t]+/, "");
  const glue = !before || !after || /\n$/.test(before) || /^[\n).,;:!?"'»]/.test(after) ? "" : " ";
  return `${before}${glue}${after}`.replace(/\n{3,}/g, "\n\n").trim();
}

/** El `eventId` que se guardó al compartir desde la app (`metadata.eventId`), si es un UUID. */
export function messageEventId(metadata: unknown): string | null {
  const id = metadata && typeof metadata === "object" ? (metadata as { eventId?: unknown }).eventId : null;
  return typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

const weekdayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "short", timeZone: "America/Montevideo" });
const dayFormat = new Intl.DateTimeFormat("es-AR", { day: "numeric", timeZone: "America/Montevideo" });

/** "Mar 29": el día de la semana y el número, en hora de Uruguay, como en las tarjetas de eventos. */
export function cardDay(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  const weekday = weekdayFormat.format(date).replace(".", "");
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${dayFormat.format(date)}`;
}
