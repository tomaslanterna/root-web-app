/**
 * Permisos de "Buscar a la crew" (lógica pura; tests en finderPermissions.test.mjs). La pantalla los junta en una sola
 * hoja, "Se necesitan estos permisos", con un botón que muestra los diálogos del sistema de a uno (Mathi, dic 2026).
 */

export type FinderPermissionKind = "location" | "nearby" | "camera" | "notifications";

/** "unavailable": no aplica a este teléfono (web, Android, iPhone sin cámara para UWB) o no se puede saber. */
export type FinderPermissionState = "granted" | "prompt" | "denied" | "unavailable";

export type FinderPermissionStates = Record<FinderPermissionKind, FinderPermissionState>;

export interface MissingFinderPermission {
  kind: FinderPermissionKind;
  /** "prompt": el botón muestra el diálogo del sistema; "denied": se activa en Ajustes. */
  state: "prompt" | "denied";
}

/** Orden de la hoja y de los diálogos: lo imprescindible primero. */
export const FINDER_PERMISSION_ORDER: FinderPermissionKind[] = ["location", "nearby", "camera", "notifications"];

export const FINDER_PERMISSION_COPY: Record<FinderPermissionKind, { title: string; body: string }> = {
  location: { title: "Ubicación", body: "Para verlos en el radar. Solo mientras usás root, nunca en segundo plano." },
  nearby: { title: "Dispositivos cercanos", body: "Para la flecha exacta cuando están a pocos metros." },
  camera: { title: "Cámara", body: "Tu iPhone la usa para saber hacia dónde apuntar la flecha. No sacamos fotos." },
  notifications: { title: "Notificaciones", body: "Para enterarte cuando alguien de tu crew te está buscando." },
};

export function missingFinderPermissions(states: FinderPermissionStates): MissingFinderPermission[] {
  const missing: MissingFinderPermission[] = [];
  for (const kind of FINDER_PERMISSION_ORDER) {
    const state = states[kind];
    if (state === "prompt" || state === "denied") missing.push({ kind, state });
  }
  return missing;
}

/**
 * Qué hace el botón: "request" si alguno se puede pedir con el diálogo del sistema (se piden esos primero), "settings"
 * si solo quedan negados (en iOS solo se activan en Ajustes), null si no falta nada.
 */
export function finderPermissionsAction(missing: MissingFinderPermission[]): "request" | "settings" | null {
  if (missing.some((m) => m.state === "prompt")) return "request";
  if (missing.length) return "settings";
  return null;
}
