/**
 * "Estás en la fiesta" sin parpadeos.
 *
 * El backend decide si estás en el lugar con cada ubicación que le mandamos (geocerca del evento). Adentro de un
 * boliche el GPS falla seguido (timeout, sin señal, una lectura que salta 400 m) y con la app en segundo plano iOS
 * puede no dar ubicación: antes, un solo chequeo así bastaba para pasar de "EN VIVO" a "¡No te lo pierdas!", cortar
 * el conteo de pasos y frenar los pasos en la pantalla de bloqueo.
 *
 * Ahora:
 *  - Si el GPS falla, se usa la última ubicación buena si tiene menos de `LAST_FIX_MAX_AGE_MS`.
 *  - Una vez que el backend te dio por adentro, se recuerda (en localStorage, sobrevive a que se recargue la app) y
 *    solo se sale si pasan `VENUE_GRACE_MS` sin que te vuelva a dar por adentro, o si una ubicación fresca te pone
 *    claramente afuera (más allá del radio + margen, descontando la precisión de la lectura).
 */

export interface GeoFix {
  lat: number;
  lng: number;
  /** Precisión en metros que informa el sistema (0 si no vino). */
  accuracy: number;
  /** ms epoch de la lectura. */
  at: number;
}

export interface VenueMemory {
  eventId: string;
  /** Última vez (ms epoch) que el backend confirmó que estabas en el lugar. */
  at: number;
  /** Pasos que tenía el backend en ese momento (para no arrancar de 0 si se recarga la app). */
  steps: number;
}

export interface VenueGeofence {
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadiusMeters?: number | null;
}

export const LAST_FIX_MAX_AGE_MS = 10 * 60 * 1000;
export const VENUE_GRACE_MS = 15 * 60 * 1000;
export const OUTSIDE_MARGIN_METERS = 150;
export const DEFAULT_GEOFENCE_METERS = 300;

const FIX_KEY = "root.dance.lastFix";
const VENUE_KEY = "root.dance.venue";
const DEPARTURE_KEY = "root.dance.departure";
const ARRIVAL_KEY = "root.dance.arrival";
/** De qué cuenta son la memoria del lugar, la salida y la llegada guardadas (no llevan el usuario adentro). */
const OWNER_KEY = "root.dance.owner";

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** true solo si la lectura te pone afuera con seguridad: aun sumando su margen de error quedás lejos del radio. */
export function isClearlyOutside(fix: Pick<GeoFix, "lat" | "lng" | "accuracy">, event: VenueGeofence): boolean {
  if (event.latitude == null || event.longitude == null) return false;
  const radius = event.geofenceRadiusMeters && event.geofenceRadiusMeters > 0 ? event.geofenceRadiusMeters : DEFAULT_GEOFENCE_METERS;
  const distance = haversineMeters(fix.lat, fix.lng, event.latitude, event.longitude);
  const accuracy = Number.isFinite(fix.accuracy) && fix.accuracy > 0 ? fix.accuracy : 0;
  return distance - accuracy > radius + OUTSIDE_MARGIN_METERS;
}

/** La ubicación a mandar: la fresca, o la última buena si no es muy vieja. null si no hay ninguna usable. */
export function pickFix(fresh: GeoFix | null, last: GeoFix | null, now: number): { fix: GeoFix; fresh: boolean } | null {
  if (fresh) return { fix: fresh, fresh: true };
  if (last && now - last.at <= LAST_FIX_MAX_AGE_MS) return { fix: last, fresh: false };
  return null;
}

/**
 * Si el backend dice que no estás en el lugar, ¿se te sigue dando por adentro? Sí mientras no pase el período de
 * gracia desde la última confirmación de este mismo evento, salvo que una lectura fresca te ponga claramente afuera.
 */
export function stillAtVenue(input: {
  memory: VenueMemory | null;
  eventId: string;
  now: number;
  fix: GeoFix | null;
  fixIsFresh: boolean;
  event: VenueGeofence;
}): boolean {
  const { memory, eventId, now, fix, fixIsFresh, event } = input;
  if (!memory || memory.eventId !== eventId) return false;
  if (now - memory.at > VENUE_GRACE_MS) return false;
  if (fix && fixIsFresh && isClearlyOutside(fix, event)) return false;
  return true;
}

/**
 * ¿Te fuiste? Solo si una lectura fresca te pone claramente afuera. Que el backend no te confirme no alcanza: sin
 * ubicación (el GPS falló adentro del boliche) responde lo mismo que si estuvieras afuera, y anotar ahí la salida
 * cortaba los pasos de la puesta al día en ese momento. Sin salida anotada se cuenta hasta el fin de la fiesta.
 */
export function hasLeftVenue(input: { atVenue: boolean; fix: GeoFix | null; fixIsFresh: boolean; event: VenueGeofence }): boolean {
  if (input.atVenue || !input.fix || !input.fixIsFresh) return false;
  return isClearlyOutside(input.fix, input.event);
}

function read<T>(key: string, valid: (value: unknown) => value is T): T | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return valid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin espacio o modo privado: se sigue con lo que hay en memoria.
  }
}

const isFix = (value: unknown): value is GeoFix =>
  !!value && typeof value === "object" && ["lat", "lng", "accuracy", "at"].every((k) => typeof (value as Record<string, unknown>)[k] === "number");

const isMemory = (value: unknown): value is VenueMemory =>
  !!value &&
  typeof value === "object" &&
  typeof (value as VenueMemory).eventId === "string" &&
  typeof (value as VenueMemory).at === "number" &&
  typeof (value as VenueMemory).steps === "number";

export const loadLastFix = () => read(FIX_KEY, isFix);
export const saveLastFix = (fix: GeoFix | null) => write(FIX_KEY, fix);
export const loadVenueMemory = () => read(VENUE_KEY, isMemory);
export const saveVenueMemory = (memory: VenueMemory | null) => write(VENUE_KEY, memory);

/** Cuándo te vio afuera la app después de llegar (ver src/lib/danceCatchUp.ts). Sobrevive a que iOS cierre la app. */
export interface StoredDeparture {
  eventId: string;
  leftAt: number;
  synced: boolean;
}

const isDeparture = (value: unknown): value is StoredDeparture =>
  !!value &&
  typeof value === "object" &&
  typeof (value as StoredDeparture).eventId === "string" &&
  typeof (value as StoredDeparture).leftAt === "number" &&
  typeof (value as StoredDeparture).synced === "boolean";

export const loadDeparture = () => read(DEPARTURE_KEY, isDeparture);
export const saveDeparture = (departure: StoredDeparture | null) => write(DEPARTURE_KEY, departure);

/** Tu llegada estimada con el historial de movimiento (ver src/lib/arrivalEstimate.ts), por fiesta. */
export interface StoredArrival {
  eventId: string;
  arrivedAtMs: number;
  countingStartMs: number;
}

const isArrival = (value: unknown): value is StoredArrival =>
  !!value &&
  typeof value === "object" &&
  typeof (value as StoredArrival).eventId === "string" &&
  typeof (value as StoredArrival).arrivedAtMs === "number" &&
  typeof (value as StoredArrival).countingStartMs === "number";

export const loadArrival = () => read(ARRIVAL_KEY, isArrival);
export const saveArrival = (arrival: StoredArrival | null) => write(ARRIVAL_KEY, arrival);

/**
 * La memoria de la fiesta (`root.dance.venue`, `departure` y `arrival`) es de una sola cuenta. Si en el mismo teléfono
 * entra otra, se borra antes de usarla: si no, la cuenta nueva heredaba los pasos de la anterior como base (y no
 * sincronizaba nada hasta superarlos) o su salida ya marcada como puesta al día. Se llama con un usuario conocido; con
 * `user` null un instante al abrir la app no se toca nada. La misma cuenta que vuelve a entrar conserva lo suyo.
 * Devuelve true si borró la memoria de otra cuenta.
 */
export function claimDanceMemory(userId: string): boolean {
  if (typeof window === "undefined" || !userId) return false;
  let owner: string | null = null;
  try {
    owner = window.localStorage.getItem(OWNER_KEY);
  } catch {
    return false;
  }
  if (owner === userId) return false;
  // Sin dueño guardado (versión anterior de la app) no se sabe de quién es: se borra igual, es solo memoria local.
  write(VENUE_KEY, null);
  write(DEPARTURE_KEY, null);
  write(ARRIVAL_KEY, null);
  try {
    window.localStorage.setItem(OWNER_KEY, userId);
  } catch {
    // Sin espacio o modo privado: se vuelve a chequear la próxima vez.
  }
  return owner !== null;
}
