/**
 * Permisos de "Buscar a la crew" (lógica pura; tests en finderPermissions.test.mjs). La pantalla los junta en una sola
 * hoja, "Se necesitan estos permisos", con un botón que muestra los diálogos del sistema de a uno (Mathi, dic 2026).
 */

export type FinderPermissionKind = "location" | "nearby" | "bluetooth" | "camera" | "notifications";

/**
 * "unavailable": no aplica a este teléfono (web, Android, iPhone sin cámara para UWB) o no se puede saber.
 * Solo para el Bluetooth: "off" está apagado; "check" no se puede saber (sin permiso de Bluetooth o build viejo), pero
 * iOS está pausando UWB apenas arranca, que es lo que pasa con el Bluetooth apagado.
 */
export type FinderPermissionState = "granted" | "prompt" | "denied" | "off" | "check" | "unavailable";

export type FinderPermissionStates = Record<FinderPermissionKind, FinderPermissionState>;

export interface MissingFinderPermission {
  kind: FinderPermissionKind;
  /** "prompt": el botón muestra el diálogo del sistema; "denied": se activa en Ajustes; "off"/"check": prender el Bluetooth. */
  state: "prompt" | "denied" | "off" | "check";
}

/** Orden de la hoja y de los diálogos: lo imprescindible primero. */
export const FINDER_PERMISSION_ORDER: FinderPermissionKind[] = ["location", "nearby", "bluetooth", "camera", "notifications"];

export const FINDER_PERMISSION_COPY: Record<FinderPermissionKind, { title: string; body: string }> = {
  location: { title: "Ubicación", body: "Para verlos en el radar. Solo mientras usás root, nunca en segundo plano." },
  nearby: { title: "Dispositivos cercanos", body: "Para la flecha exacta cuando están a pocos metros." },
  bluetooth: { title: "Bluetooth", body: "Para saber si está prendido: con el Bluetooth apagado, iOS apaga la flecha exacta." },
  camera: { title: "Cámara", body: "Tu iPhone la usa para saber hacia dónde apuntar la flecha. No sacamos fotos." },
  notifications: { title: "Notificaciones", body: "Para enterarte cuando alguien de tu crew te está buscando." },
};

/**
 * Con el Bluetooth apagado iOS suspende la sesión UWB en el mismo instante en que arranca, sin decir por qué (iPhone 15
 * con iOS 27.2.1, dic 2026: era eso). El botón del Centro de control solo desconecta accesorios; apagado del todo se
 * prende ahí mismo o en Ajustes.
 */
export const BLUETOOTH_OFF_BODY =
  "Prendelo desde el Centro de control o en Ajustes → Bluetooth: con el Bluetooth apagado, iOS apaga la flecha exacta.";

export function finderPermissionBody(item: MissingFinderPermission): string {
  if (item.kind === "bluetooth" && (item.state === "off" || item.state === "check")) return BLUETOOTH_OFF_BODY;
  return FINDER_PERMISSION_COPY[item.kind].body;
}

export function finderPermissionBadge(state: MissingFinderPermission["state"]): string {
  if (state === "denied") return "Negado";
  if (state === "off") return "Apagado";
  if (state === "check") return "Revisar";
  return "Falta";
}

/**
 * Estado del Bluetooth para la hoja. `bluetooth` es lo que dice el plugin (null mientras no respondió) y `uwbPaused`
 * si iOS está suspendiendo alguna sesión UWB apenas arranca. Sin el permiso de Bluetooth negado UWB igual anda: solo se
 * insiste ("check") si iOS está pausando UWB.
 */
export function bluetoothPermissionState(
  bluetooth: "on" | "off" | "prompt" | "denied" | "unknown" | null,
  uwbPaused: boolean,
): FinderPermissionState {
  if (bluetooth === "on") return "granted";
  if (bluetooth === "off") return "off";
  if (bluetooth === "prompt") return "prompt";
  return uwbPaused ? "check" : "unavailable";
}

export function missingFinderPermissions(states: FinderPermissionStates): MissingFinderPermission[] {
  const missing: MissingFinderPermission[] = [];
  for (const kind of FINDER_PERMISSION_ORDER) {
    const state = states[kind];
    if (state === "prompt" || state === "denied" || state === "off" || state === "check") missing.push({ kind, state });
  }
  return missing;
}

/**
 * Qué hace el botón: "request" si alguno se puede pedir con el diálogo del sistema (se piden esos primero), "settings"
 * si quedan negados (en iOS solo se activan en Ajustes), "bluetooth" si solo falta prender el Bluetooth, null si no
 * falta nada.
 */
export function finderPermissionsAction(missing: MissingFinderPermission[]): "request" | "settings" | "bluetooth" | null {
  if (missing.some((m) => m.state === "prompt")) return "request";
  if (missing.some((m) => m.state === "denied")) return "settings";
  if (missing.length) return "bluetooth";
  return null;
}

/**
 * Firma de lo que falta, para volver a abrir la hoja si después de cerrarla aparece algo nuevo (por ejemplo, el
 * Bluetooth cuando iOS empieza a pausar UWB).
 */
export function missingKey(missing: MissingFinderPermission[]): string[] {
  return missing.map((m) => `${m.kind}:${m.state}`);
}
