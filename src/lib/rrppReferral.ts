/**
 * Links de RRPP: `?rp=<alias>` en un evento o un perfil. El teléfono guarda quién trajo a la persona durante 7 días
 * (gana el primero) y se lo cuenta al backend cuando marca "voy" o cuando inicia sesión con una cuenta nueva
 * (`POST /v1/rrpp/referrals`). Lógica pura; el guardado en `localStorage` está en las funciones `*Stored`.
 */
export const RRPP_REFERRAL_KEY = "root.rrpp.referral";
export const RRPP_REFERRAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const RRPP_LINK_ORIGIN = "https://www.estoesroot.com";

export interface RrppReferral {
  /** Alias del RRPP, en minúsculas y sin @. */
  rp: string;
  /** Evento por el que entró (id o slug), si el link era de un evento. */
  event?: string;
  /** Cuándo entró por el link (ms). La ventana de 7 días cuenta desde acá. */
  at: number;
  /** Cuentas a las que ya se les mandó el aviso de "cuenta nueva" desde este teléfono. */
  signupSent?: string[];
}

const ALIAS = /^[a-z0-9._-]{1,40}$/;

/** Saca el @ y los espacios y pasa a minúsculas; null si no es un alias válido (igual que el backend). */
export function normalizeRrppAlias(raw: string | null | undefined): string | null {
  const alias = (raw ?? "").trim().replace(/^@/, "").toLowerCase();
  return ALIAS.test(alias) ? alias : null;
}

/** El id o slug del evento si la ruta es `/events/<x>` (o una subpágina). */
export function eventFromPath(pathname: string): string | undefined {
  const match = /^\/events\/([^/?#]+)/.exec(pathname);
  if (!match) return undefined;
  const value = decodeURIComponent(match[1]);
  return value === "submit" ? undefined : value;
}

export function isActiveReferral(stored: RrppReferral | null | undefined, now: number): stored is RrppReferral {
  return Boolean(stored && stored.rp && now - stored.at >= 0 && now - stored.at < RRPP_REFERRAL_WINDOW_MS);
}

/**
 * Lo que queda guardado al entrar por un link con `rp`. Gana el primero: con uno vigente de otro RRPP no cambia nada.
 * Si es el mismo RRPP, se actualiza el evento (sin mover la fecha de entrada).
 */
export function captureReferral(
  stored: RrppReferral | null | undefined,
  rawAlias: string | null | undefined,
  pathname: string,
  now: number,
): RrppReferral | null {
  const rp = normalizeRrppAlias(rawAlias);
  if (!rp) return isActiveReferral(stored, now) ? stored : null;
  if (isActiveReferral(stored, now)) {
    if (stored.rp !== rp) return stored;
    const event = eventFromPath(pathname) ?? stored.event;
    return event === stored.event ? stored : { ...stored, event };
  }
  return { rp, event: eventFromPath(pathname), at: now };
}

/** El pedido a mandar al iniciar sesión con este usuario, o null si no hay link vigente o ya se mandó. */
export function signupClaim(stored: RrppReferral | null | undefined, userId: string | null | undefined, username: string | null | undefined, now: number) {
  if (!userId || !isActiveReferral(stored, now)) return null;
  if (stored.signupSent?.includes(userId)) return null;
  if (username && username.toLowerCase() === stored.rp) return null;
  return { rp: stored.rp, eventId: stored.event };
}

export function markSignupSent(stored: RrppReferral, userId: string): RrppReferral {
  const sent = stored.signupSent ?? [];
  return sent.includes(userId) ? stored : { ...stored, signupSent: [...sent, userId].slice(-5) };
}

/** El link para compartir: `https://www.estoesroot.com<path>?rp=<alias>`, conservando la query que ya tenga. */
export function rrppLink(path: string, alias: string, origin = RRPP_LINK_ORIGIN): string {
  const url = new URL(path, origin);
  url.searchParams.set("rp", normalizeRrppAlias(alias) ?? alias);
  return url.toString();
}

export function readStoredReferral(): RrppReferral | null {
  try {
    const raw = localStorage.getItem(RRPP_REFERRAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RrppReferral;
    return parsed && typeof parsed.rp === "string" && typeof parsed.at === "number" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeStoredReferral(value: RrppReferral | null): void {
  try {
    if (value) localStorage.setItem(RRPP_REFERRAL_KEY, JSON.stringify(value));
    else localStorage.removeItem(RRPP_REFERRAL_KEY);
  } catch {
    // Sin almacenamiento (modo privado): el link no se recuerda.
  }
}
