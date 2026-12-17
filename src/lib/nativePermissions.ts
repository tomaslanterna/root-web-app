import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { PushNotifications } from "@capacitor/push-notifications";
import { Health } from "@capgo/capacitor-health";
import { NativePedometer } from "@/hooks/usePedometer";
import { AndroidLiveActivity } from "@/lib/androidLiveActivity";
import { enablePushAfterSystemPermission } from "@/services/notifications";
import {
  HEALTH_CONNECT_PLAY_URL,
  PERMISSIONS_PROMPT_KEY,
  androidNeedsActivityPermission,
  fromCapacitorState,
  fromHealthAuthorization,
  fromHealthAvailability,
  parsePromptedMark,
  serializePromptedMark,
  fromMotionAuthStatus,
  holdPartyPermissionRequests,
  mergePromptedMark,
  type AppPermissionKind,
  type AppPermissionState,
  type AppPermissions,
} from "@/lib/permissionsPrompt";

/**
 * Consulta y pedido de los permisos de la fiesta con los plugins nativos. La lógica de cuándo mostrar la hoja está en
 * src/lib/permissionsPrompt.ts. Fuera de la app nativa todo es "unavailable": la web no cuenta pasos.
 *
 * iOS: la ubicación siempre "Cuando se usa la app" (el plugin pide `.whenInUse`); nunca "Siempre" (AGENTS.md).
 */

const STEPS_ONLY = { read: ["steps" as const], write: [] };

/** Avisa a quien escuche (la hoja, la fiesta, el país de los eventos) que los permisos cambiaron. */
export const PERMISSIONS_CHANGED = "root:permissions-changed";

export function platform(): "ios" | "android" | "web" {
  if (!Capacitor.isNativePlatform()) return "web";
  const value = Capacitor.getPlatform();
  return value === "ios" || value === "android" ? value : "web";
}

export function supportsAppPermissions(): boolean {
  return platform() !== "web";
}

async function locationState(): Promise<AppPermissionState> {
  try {
    return fromCapacitorState((await Geolocation.checkPermissions()).location);
  } catch {
    // Servicios de ubicación apagados en el teléfono: no hay diálogo que mostrar desde la app.
    return "unavailable";
  }
}

async function motionState(): Promise<AppPermissionState> {
  try {
    if (platform() === "ios") {
      const res = await NativePedometer.checkMotionPermission();
      return fromMotionAuthStatus(res.status, res.available);
    }
    if (!androidNeedsActivityPermission(navigator.userAgent)) return "unavailable";
    return fromCapacitorState((await AndroidLiveActivity.checkPermissions()).activity);
  } catch {
    // Build nativo viejo sin el método: se sigue pidiendo en la fiesta, como antes.
    return "unavailable";
  }
}

async function healthState(): Promise<AppPermissionState> {
  try {
    const notAvailable = fromHealthAvailability(await Health.isAvailable(), platform());
    if (notAvailable) return notAvailable;
    return fromHealthAuthorization((await Health.checkAuthorization(STEPS_ONLY)).readAuthorized);
  } catch {
    return "unavailable";
  }
}

/** Solo el permiso del sistema: en Android 12 o anterior no hay diálogo y ya figura concedido. */
async function notificationsState(): Promise<AppPermissionState> {
  try {
    if (!Capacitor.isPluginAvailable("PushNotifications")) return "unavailable";
    return fromCapacitorState((await PushNotifications.checkPermissions()).receive);
  } catch {
    return "unavailable";
  }
}

const UNAVAILABLE: AppPermissions = {
  location: "unavailable",
  motion: "unavailable",
  health: "unavailable",
  notifications: "unavailable",
};

export async function checkAppPermissions(): Promise<AppPermissions> {
  if (!supportsAppPermissions()) return UNAVAILABLE;
  const [location, motion, health, notifications] = await Promise.all([
    locationState(),
    motionState(),
    healthState(),
    notificationsState(),
  ]);
  return { location, motion, health, notifications };
}

async function requestNotifications(): Promise<AppPermissionState> {
  const state = fromCapacitorState((await PushNotifications.requestPermissions()).receive);
  // Con el permiso dado, registra este teléfono en el backend (lo mismo que "Activar notificaciones" en Ajustes). No
  // se espera: el registro puede tardar y la hoja sigue con el próximo permiso.
  if (state === "granted") void enablePushAfterSystemPermission().catch(() => undefined);
  return state;
}

/** Estado de uno solo, sin pedirlo (no muestra diálogos). */
export function appPermissionState(kind: AppPermissionKind): Promise<AppPermissionState> {
  if (kind === "location") return locationState();
  if (kind === "motion") return motionState();
  if (kind === "health") return healthState();
  return notificationsState();
}

/** Pide uno (muestra el diálogo del sistema si todavía no se respondió) y devuelve el estado nuevo. */
export async function requestAppPermission(kind: AppPermissionKind): Promise<AppPermissionState> {
  try {
    if (kind === "notifications") return await requestNotifications();
    if (kind === "location") {
      return fromCapacitorState((await Geolocation.requestPermissions({ permissions: ["location"] })).location);
    }
    if (kind === "motion") {
      if (platform() === "ios") {
        const res = await NativePedometer.requestMotionPermission();
        return fromMotionAuthStatus(res.status, res.available);
      }
      return fromCapacitorState((await AndroidLiveActivity.requestPermissions({ permissions: ["activity"] })).activity);
    }
    return fromHealthAuthorization((await Health.requestAuthorization(STEPS_ONLY)).readAuthorized);
  } catch {
    return appPermissionState(kind);
  }
}

/**
 * Si el aviso de la fiesta puede llevar a activarlo con un toque: volver a preguntar (Android lo permite una vez más),
 * abrir Ajustes de root (iOS) o los de Health Connect (Android). En Android, ubicación y actividad negadas del todo
 * solo se activan a mano desde Ajustes del teléfono.
 */
export function canFixPermission(kind: AppPermissionKind, state: AppPermissionState): boolean {
  if (state === "prompt") return true;
  return platform() === "ios" || (platform() === "android" && kind === "health");
}

/** Abre los ajustes del sistema donde se activa el permiso. false si este build no puede (iOS viejo). */
export async function openPermissionSettings(kind: AppPermissionKind): Promise<boolean> {
  try {
    if (platform() === "android" && kind === "health") {
      await Health.openHealthConnectSettings();
      return true;
    }
    if (platform() === "ios") {
      return (await NativePedometer.openAppSettings()).opened;
    }
  } catch {
    return false;
  }
  return false;
}

export function readPromptedMark() {
  try {
    return parsePromptedMark(localStorage.getItem(PERMISSIONS_PROMPT_KEY));
  } catch {
    return parsePromptedMark(null);
  }
}

export function permissionsAlreadyPrompted(): boolean {
  return readPromptedMark().prompted;
}

/** Guarda que la hoja ya se mostró y qué permisos se pidieron en ella (sumados a los de veces anteriores). */
export function markPermissionsPrompted(requested: AppPermissionKind[]): void {
  try {
    localStorage.setItem(PERMISSIONS_PROMPT_KEY, serializePromptedMark(mergePromptedMark(readPromptedMark(), requested)));
  } catch {
    // Sin almacenamiento la hoja puede volver a salir, pero el sistema no repite diálogos ya respondidos.
  }
}

/** Ya se sabe que la hoja no hace falta (se respondió o no faltaba nada): no se vuelve a consultar en esta sesión. */
let promptSettled = false;

/**
 * Si la hoja de permisos del primer inicio todavía tiene que salir. Mientras tanto la fiesta no arranca el podómetro
 * ni pide nada (ver holdPartyPermissionRequests): los diálogos del sistema salen recién con "Continuar".
 */
export async function isPermissionsPromptPending(): Promise<boolean> {
  if (promptSettled || !supportsAppPermissions()) return false;
  const pending = holdPartyPermissionRequests(await checkAppPermissions(), readPromptedMark(), true);
  if (!pending) promptSettled = true;
  return pending;
}

/**
 * Para los pedidos que siguen en la fiesta (respaldo): pedir salud solo si nunca se pidió. Evita que Health Connect se
 * abra en cada fiesta cuando la persona ya dijo que no, pero sí lo pide una vez si lo instaló después de la hoja.
 */
export async function shouldRequestHealthInParty(): Promise<boolean> {
  if (!supportsAppPermissions()) return false;
  if (readPromptedMark().requested.includes("health")) return false;
  return (await healthState()) === "prompt";
}

/** Abre Play Store en Health Connect (fuera de la app: Capacitor manda los links externos al sistema). */
export function openHealthConnectInstall(): void {
  window.open(HEALTH_CONNECT_PLAY_URL, "_blank", "noopener,noreferrer");
}
