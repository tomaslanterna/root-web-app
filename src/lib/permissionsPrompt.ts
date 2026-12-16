/**
 * Permisos que la app nativa necesita para la fiesta en vivo: ubicación (detectar que llegaste), actividad física
 * (Motion & Fitness en iOS, ACTIVITY_RECOGNITION en Android: contar pasos) y salud (HealthKit / Health Connect: pasos
 * del reloj o de otras apps). Se piden la primera vez que se abre la app, con una hoja que explica para qué es cada uno
 * (PermissionsPrompt). Este archivo es la lógica pura (sin plugins), así se puede testear; los plugins están en
 * src/lib/nativePermissions.ts.
 */

export type AppPermissionKind = "location" | "motion" | "health" | "notifications";

/**
 * - granted: concedido (en HealthKit, "ya se le mostró la hoja": Apple no dice si se concedió la lectura).
 * - denied: negado; no se vuelve a pedir desde la app (solo se puede activar desde Ajustes).
 * - prompt: todavía no respondió (o en Android se puede volver a preguntar).
 * - install: solo Salud en Android. Falta instalar o actualizar la app Health Connect de Google (Android 13 o
 *   anterior). No se puede pedir hasta que esté: la hoja lo avisa con un link a Play Store.
 * - unavailable: no aplica en este dispositivo/build (sin sensor, Health Connect no soportado, build viejo sin el
 *   método).
 */
export type AppPermissionState = "granted" | "denied" | "prompt" | "install" | "unavailable";

export type AppPermissions = Record<AppPermissionKind, AppPermissionState>;

/**
 * Orden en que se piden: primero ubicación, después contar pasos, salud (pantalla más pesada en Android) y por último
 * las notificaciones (avisos de la crew, chats, recordatorios de la fiesta).
 */
export const PERMISSION_ORDER: AppPermissionKind[] = ["location", "motion", "health", "notifications"];

/** Los que hacen falta para contar pasos en la fiesta (el aviso de LiveEventBanner habla solo de estos). */
export const PARTY_PERMISSIONS: AppPermissionKind[] = ["location", "motion", "health"];

/**
 * Sumados a la hoja después de que salió por primera vez (dic 2026: notificaciones; antes se activaban solo desde
 * Ajustes y casi nadie lo hacía, así que no llegaban los avisos). A quien ya pasó por la hoja se le vuelve a mostrar
 * una sola vez, solo con estos.
 */
export const LATER_PROMPT_PERMISSIONS: AppPermissionKind[] = ["notifications"];

/** Si la hoja ya salió en esta instalación y qué permisos se pidieron en ella. */
export interface PromptedMark {
  prompted: boolean;
  requested: AppPermissionKind[];
}

/**
 * Marca local: la hoja ya se mostró en esta instalación (no por cuenta: los permisos son del teléfono). Si se borra la
 * app, el sistema también olvida los permisos, así que quedan alineados. Subir la versión vuelve a mostrarla.
 * Guarda qué permisos se pidieron (JSON): así Salud se pide en la fiesta si Health Connect se instaló después.
 */
export const PERMISSIONS_PROMPT_KEY = "root_permissions_prompt_v1";

/** Play Store de Health Connect (Android 13 o anterior no lo trae instalado). */
export const HEALTH_CONNECT_PLAY_URL = "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata";

/** Lee la marca: si ya se mostró la hoja y qué permisos se pidieron ("done", de la primera versión, cuenta como todos). */
export function parsePromptedMark(raw: unknown): PromptedMark {
  if (typeof raw !== "string" || raw === "") return { prompted: false, requested: [] };
  if (raw === "done") return { prompted: true, requested: [...PARTY_PERMISSIONS] };
  try {
    const parsed: unknown = JSON.parse(raw);
    const requested = Array.isArray(parsed) ? PERMISSION_ORDER.filter((kind) => parsed.includes(kind)) : [];
    return { prompted: true, requested };
  } catch {
    return { prompted: true, requested: [] };
  }
}

/** Valor de la marca con los permisos que se pidieron en la hoja. */
export function serializePromptedMark(requested: AppPermissionKind[]): string {
  return JSON.stringify(PERMISSION_ORDER.filter((kind) => requested.includes(kind)));
}

/** Estado de un permiso de Capacitor (`checkPermissions`) al nuestro. */
export function fromCapacitorState(state: unknown): AppPermissionState {
  if (state === "granted") return "granted";
  if (state === "denied") return "denied";
  if (state === "prompt" || state === "prompt-with-rationale") return "prompt";
  return "unavailable";
}

/** CMAuthorizationStatus de iOS: 0 sin determinar, 1 restringido, 2 negado, 3 autorizado. */
export function fromMotionAuthStatus(status: unknown, available = true): AppPermissionState {
  if (!available) return "unavailable";
  if (status === 0) return "prompt";
  if (status === 1 || status === 2) return "denied";
  if (status === 3) return "granted";
  return "unavailable";
}

/**
 * Salud: capgo `checkAuthorization` devuelve en `readAuthorized` los tipos que ya no hace falta pedir.
 * En iOS eso es "ya se mostró la hoja de HealthKit" (concedido o no, Apple no lo dice): si no está, falta preguntar.
 * En Android Health Connect no distingue "nunca preguntado" de "negado": queda en "prompt" y la marca local
 * (PERMISSIONS_PROMPT_KEY) es la que evita volver a preguntar.
 */
export function fromHealthAuthorization(readAuthorized: unknown): AppPermissionState {
  return Array.isArray(readAuthorized) && readAuthorized.includes("steps") ? "granted" : "prompt";
}

/**
 * Salud antes de consultar permisos: capgo `isAvailable`. En Android, si no está disponible porque falta instalar o
 * actualizar Health Connect ("Health Connect needs an update."), se puede resolver desde Play Store: "install".
 * Cualquier otro motivo (teléfono sin soporte, iOS sin HealthKit) no tiene arreglo: "unavailable".
 */
export function fromHealthAvailability(
  result: { available?: unknown; reason?: unknown } | null | undefined,
  platform: string,
): AppPermissionState | null {
  if (result?.available === true) return null;
  const reason = typeof result?.reason === "string" ? result.reason.toLowerCase() : "";
  if (platform === "android" && reason.includes("update")) return "install";
  return "unavailable";
}

/** Versión de Android del user agent del WebView ("... Android 13; ..."), o null si no es Android. */
export function androidMajorVersion(userAgent: unknown): number | null {
  if (typeof userAgent !== "string") return null;
  const match = /Android (\d+)/.exec(userAgent);
  return match ? Number(match[1]) : null;
}

/** ACTIVITY_RECOGNITION es un permiso que se pide en uso solo desde Android 10; antes no hay diálogo. */
export function androidNeedsActivityPermission(userAgent: unknown): boolean {
  const version = androidMajorVersion(userAgent);
  return version === null || version >= 10;
}

/** Los que todavía hay que pedir, en orden. */
export function pendingPermissions(permissions: AppPermissions): AppPermissionKind[] {
  return PERMISSION_ORDER.filter((kind) => permissions[kind] === "prompt");
}

/** `true` (forma vieja) es "ya salió la hoja con los permisos de la fiesta". */
function toMark(mark: boolean | PromptedMark): PromptedMark {
  if (typeof mark !== "boolean") return mark;
  return mark ? { prompted: true, requested: [...PARTY_PERMISSIONS] } : { prompted: false, requested: [] };
}

/**
 * Los que pide la hoja: la primera vez, todos los que faltan responder; si ya salió, solo los que se sumaron después
 * (LATER_PROMPT_PERMISSIONS) y nunca se pidieron en esta instalación.
 */
export function sheetPermissions(permissions: AppPermissions | null, mark: boolean | PromptedMark): AppPermissionKind[] {
  if (!permissions) return [];
  const { prompted, requested } = toMark(mark);
  const pending = pendingPermissions(permissions);
  if (!prompted) return pending;
  return pending.filter((kind) => LATER_PROMPT_PERMISSIONS.includes(kind) && !requested.includes(kind));
}

/** La hoja se muestra una sola vez por instalación (más una por cada permiso sumado después) y solo si falta alguno. */
export function shouldShowPermissionsPrompt(permissions: AppPermissions | null, mark: boolean | PromptedMark): boolean {
  return sheetPermissions(permissions, mark).length > 0;
}

/** Marca nueva después de pedir `requested`: se suman a los que ya se habían pedido. */
export function mergePromptedMark(previous: PromptedMark, requested: AppPermissionKind[]): AppPermissionKind[] {
  return PERMISSION_ORDER.filter((kind) => previous.requested.includes(kind) || requested.includes(kind));
}

/**
 * Mientras la hoja del primer inicio no se respondió, la fiesta no pide permisos por su cuenta: si la persona abre la
 * app ya en el lugar, arrancar el podómetro (iOS: la primera consulta a CMPedometer saca el diálogo de Motion), pedir
 * Salud de respaldo o sincronizar la Live Activity (Android pide ACTIVITY_RECOGNITION) mostraba diálogos del sistema
 * con la hoja abierta, antes de "Continuar". Sin saber todavía el estado (null) también se espera. Fuera de la app
 * nativa no hay nada que esperar.
 */
export function holdPartyPermissionRequests(
  permissions: AppPermissions | null,
  mark: boolean | PromptedMark,
  supported: boolean,
): boolean {
  if (!supported) return false;
  if (!permissions) return true;
  return shouldShowPermissionsPrompt(permissions, mark);
}

/**
 * Para el aviso en la fiesta: los que faltan para contar pasos. Después de pasar por la hoja, lo que sigue sin
 * conceder cuenta como negado (en Android un "no" deja el permiso en "prompt-with-rationale", y Health Connect no
 * distingue). En iOS, Salud figura como concedida apenas se mostró la hoja de HealthKit, así que nunca se avisa por ella.
 */
export function missingPermissions(permissions: AppPermissions | null, alreadyPrompted: boolean): AppPermissionKind[] {
  if (!permissions) return [];
  return PARTY_PERMISSIONS.filter(
    (kind) => permissions[kind] === "denied" || (alreadyPrompted && permissions[kind] === "prompt"),
  );
}

const LABELS: Record<AppPermissionKind, string> = {
  location: "la ubicación",
  motion: "la actividad física",
  health: "Salud",
  notifications: "las notificaciones",
};

/** Nombre de Salud en cada sistema: Apple Health en iOS, Health Connect (Google) en Android. */
export function healthName(platform: string): string {
  return platform === "android" ? "Health Connect" : "Salud";
}

/** "la ubicación", "la ubicación y la actividad física", "la ubicación, la actividad física y Salud". */
export function permissionsLabel(kinds: AppPermissionKind[]): string {
  const labels = kinds.map((kind) => LABELS[kind]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} y ${labels[labels.length - 1]}`;
}
