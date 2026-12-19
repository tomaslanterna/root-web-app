"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import {
  PENDING_KEY,
  SEEN_KEY,
  markSeen,
  parsePending,
  parseSeen,
  readQrCampaign,
  showsAppSheet,
  storePlatform,
  withoutUtm,
  type PendingAppDownload,
} from "@/lib/appDownload";
import { SPLASH_GONE_EVENT, hasBootMark } from "@/lib/bootSplash";

// --- Store: lo pendiente de esta pestaña (sessionStorage, así una recarga entera no lo pierde). ---

let pending: PendingAppDownload | null | undefined;
const listeners = new Set<() => void>();

function subscribePending(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getPending(): PendingAppDownload | null {
  if (pending === undefined) {
    try {
      pending = parsePending(sessionStorage.getItem(PENDING_KEY));
    } catch {
      pending = null;
    }
  }
  return pending;
}

function setPending(next: PendingAppDownload | null) {
  pending = next;
  try {
    if (next) sessionStorage.setItem(PENDING_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // sin sessionStorage: queda solo en memoria
  }
  listeners.forEach((listener) => listener());
}

function readSeen(): string[] {
  try {
    return parseSeen(localStorage.getItem(SEEN_KEY));
  } catch {
    return [];
  }
}

/** La campaña ya se mostró: no vuelve en este teléfono. */
export function markAppDownloadShown(campaign: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(markSeen(readSeen(), campaign)));
  } catch {
    // sin localStorage: al menos no vuelve en esta pestaña
  }
  setPending(null);
}

/**
 * Al abrir la web desde el QR (`?utm_source=qr`), en un iPhone o iPad (por ahora no en Android, ver
 * SHEET_PLATFORMS): deja la hoja pendiente. En cualquier navegador saca los `utm_*` de la URL (así no viajan en los
 * links que se comparten). En la app nativa no hace nada. Lee `window.location` una sola vez, sin useSearchParams:
 * dentro del Suspense del layout haría perder el prerender.
 */
export function useAppDownloadCapture() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const { pathname, search, hash } = window.location;
    const campaign = readQrCampaign(search);
    if (!campaign) return;
    // Con null el router de Next se entera del cambio (ver useCanonicalEventUrl).
    window.history.replaceState(null, "", `${pathname}${withoutUtm(search)}${hash}`);
    const platform = storePlatform(navigator.userAgent, navigator.maxTouchPoints);
    if (!showsAppSheet(platform) || readSeen().includes(campaign)) return;
    setPending({ campaign, platform });
  }, []);
}

/** La hoja pendiente de esta pestaña, o null. */
export function usePendingAppDownload(): PendingAppDownload | null {
  return useSyncExternalStore(subscribePending, getPending, () => null);
}

function subscribeSplash(listener: () => void) {
  window.addEventListener(SPLASH_GONE_EVENT, listener);
  return () => window.removeEventListener(SPLASH_GONE_EVENT, listener);
}

/** El splash de arranque ya se fue (o no salió en esta sesión). */
export function useSplashDone(): boolean {
  return useSyncExternalStore(
    subscribeSplash,
    () => hasBootMark(typeof sessionStorage === "undefined" ? undefined : sessionStorage),
    () => false,
  );
}
