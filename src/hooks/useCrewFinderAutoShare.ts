"use client";

import { useEffect } from "react";
import { Geolocation } from "@capacitor/geolocation";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { crewFinderApi } from "@/services/crewFinder";
import { isDocumentHidden, watchAppVisibility } from "@/lib/appVisibility";
import { PERMISSIONS_CHANGED, isPermissionsPromptPending } from "@/lib/nativePermissions";
import {
  AUTO_SHARE_MAX_ACCURACY_M,
  nextAutoShareDelay,
  shouldAutoShare,
  shouldSendOnResume,
} from "@/lib/crewFinderAutoShare";

/** Lo dispara el interruptor de la crew para mandar en el acto (sin esperar al próximo ciclo). */
export const AUTO_SHARE_CHANGED = "root:crew-finder-auto-share";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

async function locationGranted(): Promise<boolean> {
  try {
    return (await Geolocation.checkPermissions()).location === "granted";
  } catch {
    return false;
  }
}

/**
 * "Compartir en las fiestas": con la app abierta manda tu ubicación a tus crews (todas, si diste el sí para todas, o
 * las que activaste). El backend la
 * guarda solo durante una fiesta con "voy" (2 h antes del inicio a 1 h después del fin). Ver `src/lib/crewFinderAutoShare.ts`.
 *
 * Al abrir, al volver a primer plano y cada 2 min con la app abierta si hay fiesta (cada 10 min si no). Una lectura
 * puntual, solo si el permiso de ubicación ya está dado: nunca lo pide ni corre en segundo plano.
 */
export function useCrewFinderAutoShare() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { mutate } = useMutation(crewFinderApi.autoShare);

  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let lastSentAt: number | null = null;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!disposed) timer = setTimeout(() => void send(), ms);
    };

    const send = async () => {
      if (disposed || inFlight || isDocumentHidden()) return;
      if (!shouldAutoShare(storage(), userId)) return;
      // Mientras la hoja de permisos del primer inicio está abierta, nada de GPS.
      if (!(await locationGranted()) || (await isPermissionsPromptPending())) return;
      inFlight = true;
      clearTimeout(timer);
      try {
        const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 });
        if (disposed) return;
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(accuracy) || accuracy > AUTO_SHARE_MAX_ACCURACY_M) {
          schedule(nextAutoShareDelay("no-fix"));
          return;
        }
        lastSentAt = Date.now();
        const crews = await mutate({
          lat: latitude,
          lng: longitude,
          accuracy,
          observedAt: new Date(position.timestamp || Date.now()).toISOString(),
        });
        schedule(nextAutoShareDelay({ crews }));
      } catch {
        schedule(nextAutoShareDelay("error"));
      } finally {
        inFlight = false;
      }
    };

    // Un poco después de abrir, para no competir con la carga de la página.
    const first = setTimeout(() => void send(), 4000);
    const stopVisibility = watchAppVisibility((visible) => {
      if (!visible) clearTimeout(timer);
      else if (shouldSendOnResume(lastSentAt, Date.now())) void send();
      else schedule(nextAutoShareDelay({ crews: 1 }));
    });
    const kick = () => void send();
    window.addEventListener(AUTO_SHARE_CHANGED, kick);
    window.addEventListener(PERMISSIONS_CHANGED, kick);
    return () => {
      disposed = true;
      clearTimeout(first);
      clearTimeout(timer);
      stopVisibility();
      window.removeEventListener(AUTO_SHARE_CHANGED, kick);
      window.removeEventListener(PERMISSIONS_CHANGED, kick);
    };
  }, [userId, mutate]);
}
