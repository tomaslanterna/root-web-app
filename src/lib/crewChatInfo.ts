/**
 * Encabezado e info del chat de una crew, al estilo de un grupo de WhatsApp: la línea con los nombres
 * ("Tomás, Agustina, Tú") y los links y eventos que se mandaron en el chat. Lógica pura (tests en `.test.mjs`).
 */

export interface CrewChatPerson {
  id: string;
  name: string;
}

export interface CrewChatMessageLike {
  id: string;
  sender_id: string;
  content: string;
  type: string;
  timestamp: string;
}

export interface SharedLink {
  /** Id del mensaje donde se mandó (para no repetir keys de React). */
  messageId: string;
  url: string;
  senderId: string;
  timestamp: string;
  /** Ruta interna si el link es de root (`/events/...`, `/crews/...`), si no `null`. */
  internalPath: string | null;
  kind: "event" | "root" | "web";
  /** Lo que se muestra: el nombre del evento sacado del slug, o el dominio y la ruta. */
  label: string;
}

const URL_PATTERN = /(?:https?:\/\/|root:\/\/)[^\s]+/gi;
const ROOT_HOSTS = new Set(["estoesroot.com", "www.estoesroot.com", "root-web-app.vercel.app"]);

/** Primer nombre de cada integrante, quien mira al final como "Tú", como WhatsApp. */
export function memberNamesLine(people: CrewChatPerson[], meId: string | undefined): string {
  const others = people.filter((person) => person.id !== meId).map((person) => firstName(person.name)).filter(Boolean);
  const hasMe = !!meId && people.some((person) => person.id === meId);
  return [...others, ...(hasMe ? ["Tú"] : [])].join(", ");
}

/** Integrantes para la lista de la info: quien mira primero (como "Tú" en WhatsApp), después por nombre. */
export function sortMembers<T extends CrewChatPerson>(people: T[], meId: string | undefined): T[] {
  return [...people].sort((a, b) => {
    if (a.id === meId) return -1;
    if (b.id === meId) return 1;
    return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
  });
}

/** Hasta tres integrantes para la foto del grupo (sin quien mira, salvo que esté solo). */
export function avatarPeople<T extends CrewChatPerson>(people: T[], meId: string | undefined, max = 3): T[] {
  const others = people.filter((person) => person.id !== meId);
  return (others.length ? others : people).slice(0, max);
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/**
 * Links que se mandaron en el chat, del más nuevo al más viejo, sin repetir el mismo link. `toInternal` convierte
 * un link de root en su ruta (`resolveDeepLinkPath`); se pasa desde afuera para que esto quede sin imports.
 */
export function sharedLinks(
  messages: CrewChatMessageLike[],
  toInternal: (url: string) => string | null,
): SharedLink[] {
  const seen = new Set<string>();
  const out: SharedLink[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.type !== "text") continue;
    const found = message.content.match(URL_PATTERN) ?? [];
    for (const raw of found) {
      const url = raw.replace(/[).,;:!?¿¡"'»]+$/, "");
      const key = url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const internalPath = chatLinkPath(url, toInternal);
      const eventSlug = internalPath?.match(/^\/events\/([^/?#]+)/)?.[1];
      out.push({
        messageId: message.id,
        url,
        senderId: message.sender_id,
        timestamp: message.timestamp,
        internalPath,
        kind: eventSlug ? "event" : internalPath ? "root" : "web",
        label: eventSlug ? slugTitle(eventSlug) : linkLabel(url),
      });
    }
  }
  return out;
}

/**
 * Pantalla de la app a la que lleva un link del chat, o `null` si es de otro sitio (se abre afuera). Sin mirar el
 * dominio, `https://otrositio.com/x` abría `/x` en root.
 */
export function chatLinkPath(url: string, toInternal: (url: string) => string | null): string | null {
  return isRootUrl(url) ? toInternal(url) : null;
}

function isRootUrl(url: string): boolean {
  if (/^root:\/\//i.test(url)) return true;
  try {
    return ROOT_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** "danzeria-presenta-greggio-28-nov" → "Danzeria presenta greggio 28 nov". Un UUID queda como "Evento". */
export function slugTitle(slug: string): string {
  let text = slug;
  try {
    text = decodeURIComponent(slug);
  } catch {
    // Slug mal codificado: se usa tal cual.
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return "Evento";
  const words = text.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Evento";
}

function linkLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}
