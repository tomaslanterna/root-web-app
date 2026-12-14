/**
 * Eventos de prueba ocultos (Ajustes → "Eventos de prueba"): sirven para probar el conteo de pasos en un lugar
 * cualquiera (la casa de quien prueba) sin que nadie más los vea. Solo los usan los testers que habilita el backend
 * (`event_testers`); al resto `GET /v1/test-events` le responde 403.
 *
 * Acá vive la lógica pura (sin React ni HTTP): parseo de coordenadas pegadas, validación del formulario (las mismas
 * reglas que el backend), el formato de hora que espera la API, el estado de cada evento y el caché en memoria de
 * "¿es tester?" para no repetir el pedido cada vez que se abre Ajustes. Tests en `testEvents.test.mjs`.
 */
import { EVENT_DEFAULT_DURATION_MS } from "@/lib/eventEnd";
import type { CreateTestEventInput } from "@/types/events";

export const TEST_EVENT_TITLE_MAX = 80;
export const TEST_EVENT_LOCATION_MAX = 120;
export const TEST_EVENT_RADIUS_MIN = 50;
export const TEST_EVENT_RADIUS_MAX = 1000;
export const TEST_EVENT_RADIUS_DEFAULT = 150;
export const TEST_EVENT_DEFAULT_TITLE = "Prueba pasos";
/** Duración que propone el formulario: inicio + 3 h. */
export const TEST_EVENT_DEFAULT_DURATION_MS = 3 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------------------------------------------
// Horas: la API recibe "YYYY-MM-DDTHH:mm" sin zona (hora de Montevideo). El formulario usa la hora del teléfono, que
// es la misma que la del lugar donde se prueba.
// ---------------------------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DDTHH:mm" en la hora local del teléfono (sirve también como valor de un `<input type="datetime-local">`). */
export function toLocalDateTimeInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** La misma hora, con los minutos redondeados hacia abajo al múltiplo de `minutes` y sin segundos. */
export function roundDownToMinutes(date: Date, minutes: number): Date {
  const rounded = new Date(date.getTime());
  rounded.setSeconds(0, 0);
  rounded.setMinutes(rounded.getMinutes() - (rounded.getMinutes() % minutes));
  return rounded;
}

/** Inicio y fin que propone el formulario: ahora (redondeado a 5 min hacia abajo) y 3 h después. */
export function defaultTestEventTimes(now: Date): { startsAt: string; endsAt: string } {
  const start = roundDownToMinutes(now, 5);
  return {
    startsAt: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(new Date(start.getTime() + TEST_EVENT_DEFAULT_DURATION_MS)),
  };
}

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Lee un "YYYY-MM-DDTHH:mm" como hora local del teléfono. null si no tiene ese formato o la fecha no existe
 * (31 de febrero, 25:00). Algunos navegadores agregan segundos al `datetime-local`: se aceptan y se descartan.
 */
export function parseLocalDateTimeInput(value: string): Date | null {
  const match = LOCAL_DATE_TIME.exec(normalizeDateTimeInput(value));
  if (!match) return null;
  const [year, month, day, hours, minutes] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hours, minutes);
  const same =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hours &&
    date.getMinutes() === minutes;
  return same ? date : null;
}

/** "2026-12-14T21:00:30" o "2026-12-14T21:00:30.000" → "2026-12-14T21:00". */
function normalizeDateTimeInput(value: string): string {
  return value.trim().replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}):\d{2}(?:\.\d+)?$/, "$1");
}

// ---------------------------------------------------------------------------------------------------------------
// Coordenadas
// ---------------------------------------------------------------------------------------------------------------

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const NUMBER = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;
/** "-34.9055, -56.1873" (lo que copia Google Maps), también sin coma, con ";" o entre paréntesis. */
const PAIR = new RegExp(String.raw`^\(?\s*(${NUMBER})\s*(?:[,;]\s*|\s+)(${NUMBER})\s*\)?$`);
/** Un link de Google Maps: ".../@-34.9055,-56.1873,17z" o "...?q=-34.9055,-56.1873". */
const MAPS_URL = new RegExp(String.raw`(?:@|[?&](?:q|query|ll)=)(${NUMBER}),\s*(${NUMBER})`);

/**
 * Coordenadas pegadas tal cual las copia Google Maps (`-34.9055, -56.1873`) o un link de Maps con `@lat,lng`.
 * null si no se entienden, si están fuera de rango o si son (0, 0) (casi seguro un error).
 */
export function parseCoordinates(text: string): Coordinates | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const match = PAIR.exec(trimmed) ?? MAPS_URL.exec(trimmed);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

/** Texto para el campo de coordenadas: "-34.905512, -56.187301" (6 decimales ≈ 10 cm). */
export function formatCoordinates({ latitude, longitude }: Coordinates): string {
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

/** Precisión del GPS: "±12 m". */
export function formatAccuracy(meters: number | null | undefined): string | null {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  return `±${Math.max(1, Math.round(meters))} m`;
}

// ---------------------------------------------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------------------------------------------

export interface TestEventFormValues {
  title: string;
  /** "YYYY-MM-DDTHH:mm" del `datetime-local`. */
  startsAt: string;
  endsAt: string;
  /** Lo que se escribió en el campo (puede estar vacío o no ser un número). */
  radius: string;
  /** Coordenadas como texto: las que llenó "Usar mi ubicación" o las pegadas de Google Maps. */
  coordinates: string;
  location: string;
}

export type TestEventField = "title" | "startsAt" | "endsAt" | "radius" | "coordinates" | "location";

export type TestEventFormErrors = Partial<Record<TestEventField, string>>;

export type TestEventValidation =
  | { ok: true; input: CreateTestEventInput }
  | { ok: false; errors: TestEventFormErrors };

/** Las mismas reglas que `POST /v1/test-events`. Si todo está bien, devuelve el cuerpo listo para mandar. */
export function validateTestEventForm(values: TestEventFormValues): TestEventValidation {
  const errors: TestEventFormErrors = {};

  const title = values.title.trim();
  if (!title) errors.title = "Poné un título.";
  else if (title.length > TEST_EVENT_TITLE_MAX) errors.title = `Máximo ${TEST_EVENT_TITLE_MAX} caracteres.`;

  const start = parseLocalDateTimeInput(values.startsAt);
  const end = parseLocalDateTimeInput(values.endsAt);
  if (!start) errors.startsAt = "Elegí el día y la hora de inicio.";
  if (!end) errors.endsAt = "Elegí el día y la hora de fin.";
  else if (start && end.getTime() <= start.getTime()) errors.endsAt = "El fin tiene que ser después del inicio.";

  const radiusText = values.radius.trim();
  const radius = radiusText ? Number(radiusText) : TEST_EVENT_RADIUS_DEFAULT;
  if (!Number.isInteger(radius) || radius < TEST_EVENT_RADIUS_MIN || radius > TEST_EVENT_RADIUS_MAX) {
    errors.radius = `Un número entero entre ${TEST_EVENT_RADIUS_MIN} y ${TEST_EVENT_RADIUS_MAX}.`;
  }

  const coordinates = parseCoordinates(values.coordinates);
  if (!coordinates) {
    errors.coordinates = values.coordinates.trim()
      ? "No entendimos esas coordenadas. Pegalas así: -34.9055, -56.1873"
      : "Usá tu ubicación o pegá las coordenadas.";
  }

  const location = values.location.trim();
  if (location.length > TEST_EVENT_LOCATION_MAX) errors.location = `Máximo ${TEST_EVENT_LOCATION_MAX} caracteres.`;

  if (Object.keys(errors).length > 0 || !start || !end || !coordinates) return { ok: false, errors };

  const input: CreateTestEventInput = {
    title,
    startsAt: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(end),
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    geofenceRadiusMeters: radius,
  };
  if (location) input.location = location;
  return { ok: true, input };
}

// ---------------------------------------------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------------------------------------------

export type TestEventStatus = "upcoming" | "live" | "ended";

export const TEST_EVENT_STATUS_LABEL: Record<TestEventStatus, string> = {
  upcoming: "Próximo",
  live: "En curso",
  ended: "Terminado",
};

/**
 * Próximo / En curso / Terminado, con los instantes ya calculados (`parseEventRealDate`). Sin fin, el evento dura
 * lo mismo que cualquier otro sin `endDate` (`EVENT_DEFAULT_DURATION_MS`).
 */
export function testEventStatus(startMs: number, endMs: number | null, nowMs: number): TestEventStatus {
  const end = endMs != null && Number.isFinite(endMs) ? endMs : startMs + EVENT_DEFAULT_DURATION_MS;
  if (nowMs < startMs) return "upcoming";
  if (nowMs < end) return "live";
  return "ended";
}

export interface TestEventTiming {
  startMs: number;
  endMs: number | null;
}

const STATUS_ORDER: Record<TestEventStatus, number> = { live: 0, upcoming: 1, ended: 2 };

/** En curso primero, después los próximos (el más cercano arriba) y al final los terminados (el más reciente arriba). */
export function sortTestEvents<T extends TestEventTiming>(items: readonly T[], nowMs: number): T[] {
  return [...items].sort((a, b) => {
    const statusA = testEventStatus(a.startMs, a.endMs, nowMs);
    const statusB = testEventStatus(b.startMs, b.endMs, nowMs);
    if (statusA !== statusB) return STATUS_ORDER[statusA] - STATUS_ORDER[statusB];
    return statusA === "ended" ? b.startMs - a.startMs : a.startMs - b.startMs;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Errores de la API
// ---------------------------------------------------------------------------------------------------------------

interface ErrorLike {
  response?: { status?: number; data?: unknown };
}

export function errorStatus(error: unknown): number | null {
  const status = (error as ErrorLike | null)?.response?.status;
  return typeof status === "number" ? status : null;
}

/**
 * Texto para mostrar al fallar crear o borrar: el `error` (o `message`) en español que manda el backend en un 4xx;
 * con un 5xx o sin respuesta, `fallback`.
 */
export function testEventErrorMessage(error: unknown, fallback: string): string {
  const status = errorStatus(error);
  if (status === 403) return "No tenés acceso a eventos de prueba.";
  if (status === 404) return "Ese evento de prueba ya no existe.";
  const data = (error as ErrorLike | null)?.response?.data;
  if (status !== null && status < 500 && data && typeof data === "object") {
    const record = data as { error?: unknown; message?: unknown };
    const text = typeof record.error === "string" ? record.error : typeof record.message === "string" ? record.message : "";
    if (text.trim()) return text.trim();
  }
  return fallback;
}

// ---------------------------------------------------------------------------------------------------------------
// ¿Es tester? Caché en memoria por sesión (cuenta + token): Ajustes pide `GET /v1/test-events` una sola vez y la
// fila aparece o no según la respuesta. Un 403 queda guardado ("no es tester"); un error de red no, así se vuelve a
// probar la próxima vez. Otra cuenta, o la misma después de cerrar sesión y volver a entrar (otro token), pregunta
// de nuevo.
// ---------------------------------------------------------------------------------------------------------------

export type TestEventsAccess = "unknown" | "allowed" | "forbidden";

interface AccessSnapshot {
  key: string | null;
  access: TestEventsAccess;
}

let accessSnapshot: AccessSnapshot = { key: null, access: "unknown" };
const accessListeners = new Set<() => void>();

/** Clave de la sesión: cuenta + token. null sin sesión. */
export function testerAccessKey(userId: string | null | undefined, token: string | null | undefined): string | null {
  return userId && token ? `${userId}:${token}` : null;
}

export function subscribeTesterAccess(listener: () => void): () => void {
  accessListeners.add(listener);
  return () => accessListeners.delete(listener);
}

/** Lo que se sabe de esa sesión: "unknown" si todavía no se preguntó o el dato es de otra sesión. */
export function getTesterAccess(key: string | null): TestEventsAccess {
  return key && accessSnapshot.key === key ? accessSnapshot.access : "unknown";
}

export function setTesterAccess(key: string, access: TestEventsAccess) {
  if (accessSnapshot.key === key && accessSnapshot.access === access) return;
  accessSnapshot = { key, access };
  accessListeners.forEach((listener) => listener());
}

/** Cerrar sesión: se olvida lo que se sabía. */
export function clearTesterAccess() {
  if (accessSnapshot.key === null) return;
  accessSnapshot = { key: null, access: "unknown" };
  accessListeners.forEach((listener) => listener());
}
