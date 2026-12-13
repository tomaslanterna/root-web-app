import { Capacitor, registerPlugin } from "@capacitor/core";
import type { LiveStatus } from "@/services/presence";
import {
  nativeArrival,
  pickNativeLiveStatus,
  type CatchUpHint,
  type NativeFix,
  type NativeLiveStatusRecord,
} from "@/lib/nativeLiveStatus";

/**
 * Puente con el código nativo de la app (RootSession: ios/App/App/RootNativeSession.swift y
 * android/.../session/RootSessionPlugin.java).
 *
 * El nativo pide live-status apenas se abre la app, sin esperar a esta página: con mala señal la página puede no cargar
 * y, sin ese pedido, el backend no registraba tu llegada. Para eso necesita la sesión: acá se le pasan token, id,
 * email, usuario y la URL del backend (iOS la guarda en el Keychain; Android, cifrada con el Keystore). Al cerrar
 * sesión se borra. En builds viejos sin el plugin todo esto no hace nada.
 */

interface RootSessionPlugin {
  setSession(options: { token: string; userId: string; email?: string; username?: string; apiBaseUrl: string }): Promise<{ saved: boolean }>;
  clearSession(): Promise<{ cleared: boolean }>;
  armEvent(options: { eventId: string; lat: number; lng: number; radiusMeters?: number; startMs: number; endMs: number }): Promise<{ armed: boolean }>;
  getLastLiveStatus(): Promise<NativeLiveStatusRecord<LiveStatus>>;
}

const RootSession = registerPlugin<RootSessionPlugin>("RootSession");

function available(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("RootSession");
}

export function syncNativeSession(input: { token: string; userId: string; email?: string; username?: string; apiBaseUrl?: string }) {
  if (!available() || !input.apiBaseUrl) return;
  void RootSession.setSession({
    token: input.token,
    userId: input.userId,
    email: input.email || undefined,
    username: input.username || undefined,
    apiBaseUrl: input.apiBaseUrl,
  }).catch(() => undefined);
}

export function clearNativeSession() {
  if (!available()) return;
  void RootSession.clearSession().catch(() => undefined);
}

/** La fiesta de hoy con su geocerca: el nativo la usa para registrar tu llegada aunque no haya red. */
export function armNativeEvent(input: { eventId: string; lat: number; lng: number; radiusMeters?: number | null; startMs: number; endMs: number }) {
  if (!available()) return;
  if (![input.lat, input.lng, input.startMs, input.endMs].every(Number.isFinite) || input.endMs <= input.startMs) return;
  void RootSession.armEvent({
    eventId: input.eventId,
    lat: input.lat,
    lng: input.lng,
    radiusMeters: input.radiusMeters && input.radiusMeters > 0 ? input.radiusMeters : undefined,
    startMs: input.startMs,
    endMs: input.endMs,
  }).catch(() => undefined);
}

/** `at` de la última respuesta nativa que usó la página: no se usa dos veces. */
let usedNativeAt: number | null = null;

/** El live-status que pidió el nativo hace menos de un minuto, si es de esta cuenta y no se usó; si no, null. */
export async function takeNativeLiveStatus(userId: string): Promise<{ status: LiveStatus; fix: NativeFix | null } | null> {
  if (!available()) return null;
  try {
    const record = await RootSession.getLastLiveStatus();
    const picked = pickNativeLiveStatus(record, { userId, now: Date.now(), usedAt: usedNativeAt });
    if (!picked) return null;
    usedNativeAt = picked.at;
    return { status: picked.status, fix: picked.fix };
  } catch {
    return null;
  }
}

/** La última fiesta con llegada que vio el nativo (aunque la haya subido sin conexión, después de la fiesta). */
export async function readNativeArrival(userId: string): Promise<{ eventId: string; endMs: number } | null> {
  if (!available()) return null;
  try {
    return nativeArrival(await RootSession.getLastLiveStatus(), userId);
  } catch {
    return null;
  }
}

const HINT_KEY = "root.dance.catchUpHint";

export function loadCatchUpHint(): CatchUpHint | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(HINT_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const h = parsed as CatchUpHint;
    if (typeof h.userId !== "string" || typeof h.eventId !== "string" || typeof h.endMs !== "number" || !Array.isArray(h.done)) return null;
    return h;
  } catch {
    return null;
  }
}

export function saveCatchUpHint(hint: CatchUpHint | null) {
  try {
    if (hint == null) window.localStorage.removeItem(HINT_KEY);
    else window.localStorage.setItem(HINT_KEY, JSON.stringify(hint));
  } catch {
    // sin localStorage: no hay puesta al día después de la fiesta desde la página (el nativo de iOS igual la hace)
  }
}
