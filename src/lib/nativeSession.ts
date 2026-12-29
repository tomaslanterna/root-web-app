import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { LiveStatus } from "@/services/presence";
import {
  nativeArrival,
  nativeCatchUps,
  pickNativeLiveStatus,
  settlesPageCheck,
  type CatchUpHint,
  type NativeFix,
  type NativeLiveStatusRecord,
  type PendingCatchUp,
} from "@/lib/nativeLiveStatus";

/**
 * Puente con el código nativo de la app (RootSession: ios/App/App/RootNativeSession.swift y
 * android/.../session/RootSessionPlugin.java).
 *
 * El nativo pide `GET /v1/app/bootstrap` (live-status, próximas fiestas y puestas al día) apenas se abre la app, sin
 * esperar a esta página: con mala señal la página puede no cargar y, sin ese pedido, el backend no registraba tu
 * llegada. Para eso necesita la sesión: acá se le pasan token, id, usuario y la URL del backend, nada más (iOS la
 * guarda en el Keychain; Android, cifrada con el Keystore). Al cerrar sesión se borra. En builds viejos sin el plugin
 * todo esto no hace nada.
 */

interface RootSessionPlugin {
  setSession(options: { token: string; userId: string; username?: string; apiBaseUrl: string }): Promise<{ saved: boolean }>;
  clearSession(): Promise<{ cleared: boolean }>;
  armEvent(options: { eventId: string; lat: number; lng: number; radiusMeters?: number; startMs: number; endMs: number }): Promise<{ armed: boolean }>;
  getLastLiveStatus(): Promise<NativeLiveStatusRecord<LiveStatus>>;
  addListener(event: "nativeLiveStatus", listener: (record: NativeLiveStatusRecord<LiveStatus>) => void): Promise<PluginListenerHandle>;
}

export interface NativeAnswer {
  status: LiveStatus;
  fix: NativeFix | null;
}

const RootSession = registerPlugin<RootSessionPlugin>("RootSession");

function available(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("RootSession");
}

export function syncNativeSession(input: { token: string; userId: string; username?: string; apiBaseUrl?: string }) {
  if (!available() || !input.apiBaseUrl) return;
  void RootSession.setSession({
    token: input.token,
    userId: input.userId,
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

/** Hasta qué hora ya se usó una respuesta: la del nativo no se usa dos veces, ni después de una más nueva de la página. */
let usedNativeAt: number | null = null;

/** La página acaba de recibir su propio live-status: una respuesta del nativo anterior a esta ya no sirve. */
export function noteOwnLiveStatus(at: number) {
  usedNativeAt = Math.max(usedNativeAt ?? 0, at);
}

/** El live-status que pidió el nativo hace menos de un minuto, si es de esta cuenta y no se usó; si no, null. */
export async function takeNativeLiveStatus(userId: string): Promise<NativeAnswer | null> {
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

/**
 * Escucha la respuesta del nativo mientras la página espera su GPS (los dos arrancan juntos al abrir la app). `answer` se
 * cumple solo con una que alcance para no pedir otro live-status (settlesPageCheck); en la web o en builds sin el plugin,
 * nunca. Siempre hay que llamar a `stop`.
 */
export function listenNativeLiveStatus(userId: string): { answer: Promise<NativeAnswer>; stop: () => void } {
  if (!available()) return { answer: new Promise(() => undefined), stop: () => undefined };
  let stopped = false;
  let handle: Promise<PluginListenerHandle> | undefined;
  const answer = new Promise<NativeAnswer>((resolve) => {
    handle = RootSession.addListener("nativeLiveStatus", (record) => {
      if (stopped) return;
      const now = Date.now();
      const picked = pickNativeLiveStatus(record, { userId, now, usedAt: usedNativeAt });
      if (!picked || !settlesPageCheck(picked, now)) return;
      stopped = true;
      usedNativeAt = picked.at;
      resolve({ status: picked.status, fix: picked.fix });
    });
    handle.catch(() => undefined);
  });
  return {
    answer,
    stop: () => {
      stopped = true;
      void handle?.then((h) => h.remove()).catch(() => undefined);
    },
  };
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

/** Las puestas al día pendientes que trajo el bootstrap del nativo hace menos de 1 min (null si no sirven). */
export async function readNativeCatchUps(userId: string): Promise<PendingCatchUp[] | null> {
  if (!available()) return null;
  try {
    return nativeCatchUps(await RootSession.getLastLiveStatus(), { userId, now: Date.now() });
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
