/**
 * Permisos que la app nativa necesita para la fiesta en vivo: ubicación (detectar que llegaste), actividad física
 * (Motion & Fitness en iOS, ACTIVITY_RECOGNITION en Android: contar pasos) y salud (HealthKit / Health Connect: pasos
 * del reloj o de otras apps). Se piden la primera vez que se abre la app, con una hoja que explica para qué es cada uno
 * (PermissionsPrompt). Este archivo es la lógica pura (sin plugins), así se puede testear; los plugins están en
 * src/lib/nativePermissions.ts.
 */

export type AppPermissionKind = "location" | "motion" | "health";

/**
 * - granted: concedido (en HealthKit, "ya se le mostró la hoja": Apple no dice si se concedió la lectura).
 * - denied: negado; no se vuelve a pedir desde la app (solo se puede activar desde Ajustes).
 * - prompt: todavía no respondió (o en Android se puede volver a preguntar).
 * - unavailable: no aplica en este dispositivo/build (sin sensor, sin Health Connect, build viejo sin el método).
 */
export type AppPermissionState = "granted" | "denied" | "prompt" | "unavailable";

export type AppPermissions = Record<AppPermissionKind, AppPermissionState>;

/** Orden en que se piden: primero ubicación, después contar pasos y por último salud (pantalla más pesada en Android). */
export const PERMISSION_ORDER: AppPermissionKind[] = ["location", "motion", "health"];

/**
 * Marca local: la hoja ya se mostró en esta instalación (no por cuenta: los permisos son del teléfono). Si se borra la
 * app, el sistema también olvida los permisos, así que quedan alineados. Subir la versión vuelve a mostrarla.
 */
export const PERMISSIONS_PROMPT_KEY = "root_permissions_prompt_v1";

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

/** La hoja se muestra una sola vez por instalación y solo si falta responder alguno. */
export function shouldShowPermissionsPrompt(permissions: AppPermissions | null, alreadyPrompted: boolean): boolean {
  if (alreadyPrompted || !permissions) return false;
  return pendingPermissions(permissions).length > 0;
}

/**
 * Para el aviso en la fiesta: los que faltan para contar pasos. Después de pasar por la hoja, lo que sigue sin
 * conceder cuenta como negado (en Android un "no" deja el permiso en "prompt-with-rationale", y Health Connect no
 * distingue). En iOS, Salud figura como concedida apenas se mostró la hoja de HealthKit, así que nunca se avisa por ella.
 */
export function missingPermissions(permissions: AppPermissions | null, alreadyPrompted: boolean): AppPermissionKind[] {
  if (!permissions) return [];
  return PERMISSION_ORDER.filter(
    (kind) => permissions[kind] === "denied" || (alreadyPrompted && permissions[kind] === "prompt"),
  );
}

const LABELS: Record<AppPermissionKind, string> = {
  location: "la ubicación",
  motion: "la actividad física",
  health: "Salud",
};

/** "la ubicación", "la ubicación y la actividad física", "la ubicación, la actividad física y Salud". */
export function permissionsLabel(kinds: AppPermissionKind[]): string {
  const labels = kinds.map((kind) => LABELS[kind]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} y ${labels[labels.length - 1]}`;
}
