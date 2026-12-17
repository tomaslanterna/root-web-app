"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { watchAppVisibility } from "@/lib/appVisibility";
import {
  PERMISSIONS_CHANGED,
  appPermissionState,
  openPermissionSettings,
  requestAppPermission,
  supportsAppPermissions,
} from "@/lib/nativePermissions";
import type { AppPermissionState } from "@/lib/permissionsPrompt";
import type { CameraPermission } from "@/lib/rootFinder";
import {
  bluetoothPermissionState,
  finderPermissionsAction,
  missingFinderPermissions,
  type FinderPermissionState,
  type FinderPermissionStates,
  type MissingFinderPermission,
} from "@/lib/finderPermissions";
import type { CrewFinderView } from "@/hooks/useCrewFinder";

function fromApp(state: AppPermissionState): FinderPermissionState {
  return state === "granted" || state === "prompt" || state === "denied" ? state : "unavailable";
}

function fromCamera(state: CameraPermission | null): FinderPermissionState {
  return state === "granted" || state === "prompt" || state === "denied" ? state : "unavailable";
}

export interface FinderPermissionsView {
  missing: MissingFinderPermission[];
  action: "request" | "settings" | "bluetooth" | null;
  busy: boolean;
  /** Muestra los diálogos del sistema de los que todavía no se respondieron, de a uno. */
  requestMissing: () => Promise<void>;
  /** Abre los Ajustes de root (iOS) para los negados. */
  openSettings: () => Promise<void>;
  /**
   * Con el Bluetooth apagado: muestra el aviso de iOS para prenderlo (con un botón a Ajustes). Solo si el plugin sabe
   * que está apagado (`bluetoothOff`); si solo se sospecha ("check"), la hoja explica cómo prenderlo.
   */
  turnOnBluetooth: () => Promise<void>;
  bluetoothOff: boolean;
}

/**
 * Qué permisos le faltan a "Buscar a la crew" en este teléfono: ubicación, notificaciones ("te está buscando"), cámara
 * (solo iPhone 14+, para la dirección de la flecha), dispositivos cercanos (UWB; iOS no deja consultarlo antes, así
 * que solo aparece si ya se negó) y el Bluetooth prendido (iPhone con UWB: apagado, iOS no deja usar UWB; Mathi, dic
 * 2026). Solo consulta (nunca muestra diálogos) hasta que se toca el botón. En la web y sin la app nativa no falta nada.
 */
export function useFinderPermissions(finder: CrewFinderView): FinderPermissionsView {
  const [location, setLocation] = useState<FinderPermissionState>("unavailable");
  const [notifications, setNotifications] = useState<FinderPermissionState>("unavailable");
  const [busy, setBusy] = useState(false);
  const { active, capabilities, cameraPermission, uwbDenied, requestCamera, retryLocation, bluetooth, uwbPaused, requestBluetooth } =
    finder;
  const cameraForDirection = !!capabilities?.cameraAssistance && !capabilities.direction;

  const refresh = useCallback(async () => {
    if (!supportsAppPermissions()) return;
    const [loc, notif] = await Promise.all([appPermissionState("location"), appPermissionState("notifications")]);
    setLocation(fromApp(loc));
    setNotifications(fromApp(notif));
  }, []);

  useEffect(() => {
    if (!active) return;
    const check = () => void refresh().catch(() => undefined);
    check();
    const stop = watchAppVisibility((visible) => {
      if (visible) check();
    });
    window.addEventListener(PERMISSIONS_CHANGED, check);
    return () => {
      stop();
      window.removeEventListener(PERMISSIONS_CHANGED, check);
    };
  }, [active, refresh]);

  const states: FinderPermissionStates = useMemo(
    () => ({
      location,
      nearby: uwbDenied ? "denied" : "unavailable",
      bluetooth: capabilities?.supported && !uwbDenied ? bluetoothPermissionState(bluetooth, uwbPaused) : "unavailable",
      camera: cameraForDirection ? fromCamera(cameraPermission) : "unavailable",
      notifications,
    }),
    [location, uwbDenied, capabilities, bluetooth, uwbPaused, cameraForDirection, cameraPermission, notifications],
  );
  const missing = useMemo(() => missingFinderPermissions(states), [states]);
  const action = finderPermissionsAction(missing);

  const requestMissing = useCallback(async () => {
    setBusy(true);
    try {
      for (const item of missing) {
        if (item.state !== "prompt") continue;
        if (item.kind === "location") {
          const next = await requestAppPermission("location");
          window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
          if (next === "granted") retryLocation();
        } else if (item.kind === "bluetooth") {
          // Diálogo del permiso de Bluetooth y, si está apagado, el aviso de iOS para prenderlo.
          await requestBluetooth();
        } else if (item.kind === "camera") {
          await requestCamera();
        } else if (item.kind === "notifications") {
          await requestAppPermission("notifications");
        }
      }
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
    }
  }, [missing, refresh, requestBluetooth, requestCamera, retryLocation]);

  const openSettings = useCallback(async () => {
    await openPermissionSettings("location");
  }, []);

  const turnOnBluetooth = useCallback(async () => {
    setBusy(true);
    try {
      await requestBluetooth();
    } finally {
      setBusy(false);
    }
  }, [requestBluetooth]);

  return { missing, action, busy, requestMissing, openSettings, turnOnBluetooth, bluetoothOff: bluetooth === "off" };
}
