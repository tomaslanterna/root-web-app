import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { UwbReading } from "@/lib/crewFinder";

/**
 * Puente con `RootFinder` (ios/App/App/RootFinder.swift): Nearby Interaction (UWB) entre iPhone y brújula.
 * En Android, la web o builds de iOS sin el plugin todo esto no hace nada y la pantalla usa solo GPS.
 */

export interface RootFinderCapabilities {
  /** El iPhone tiene UWB (iPhone 11 o posterior). */
  supported: boolean;
  precise: boolean;
  /** Da dirección sin cámara (en iPhone 14 o posteriores suele ser false). */
  direction: boolean;
  /** Puede usar la cámara (ARKit) para la dirección. */
  cameraAssistance: boolean;
  heading: boolean;
}

export type RootFinderState = "running" | "suspended" | "timeout" | "peerEnded" | "invalidated";

export interface RootFinderStateEvent {
  peerId: string;
  state: RootFinderState;
  cameraAssistance?: boolean;
  /** Con "invalidated": permission (no lo permitieron), timeout, limit o error. */
  reason?: "permission" | "timeout" | "limit" | "error";
  message?: string;
  /** Con "suspended" (builds desde dic 2026): para saber por qué iOS la suspendió. */
  appState?: "active" | "inactive" | "background" | "unknown";
  thermal?: "nominal" | "fair" | "serious" | "critical" | "unknown";
  lowPower?: boolean;
  /** Cuántas sesiones UWB tiene la app (una por amigo) y cuántas corren. */
  sessions?: number;
  runningSessions?: number;
  /** Con "running": el nativo la volvió a correr después de una suspensión (intento N, builds desde dic 2026). */
  resumeAttempt?: number;
}

export interface RootFinderUpdateEvent extends UwbReading {
  peerId: string;
}

export interface RootFinderConvergenceEvent {
  peerId: string;
  converged: boolean;
  reasons: string[];
}

export interface RootFinderHeadingEvent {
  /** Grados desde el norte (verdadero si hay permiso de ubicación; si no, magnético). */
  heading: number;
  accuracy: number;
}

/**
 * Bluetooth del teléfono: con el Bluetooth apagado iOS suspende toda sesión UWB apenas arranca (iPhone 15, dic 2026).
 * "prompt": root todavía no tiene el permiso de Bluetooth y no puede saber si está prendido; "denied": lo negaron (UWB
 * igual anda, pero no se sabe si está prendido); "unknown": build sin el método o iOS no respondió.
 */
export type FinderBluetooth = "on" | "off" | "prompt" | "denied" | "unknown";

export interface RootFinderBluetoothEvent {
  bluetooth: FinderBluetooth;
}

interface RootFinderPlugin {
  getCapabilities(): Promise<RootFinderCapabilities>;
  prepare(options: { peerId: string }): Promise<{ peerId: string; token: string }>;
  start(options: { peerId: string; token: string; cameraAssistance?: boolean }): Promise<{ running: boolean; cameraAssistance?: boolean }>;
  stop(options: { peerId: string }): Promise<void>;
  stopAll(): Promise<void>;
  startHeading(): Promise<{ started: boolean }>;
  stopHeading(): Promise<void>;
  checkCameraPermission(): Promise<{ camera: CameraPermission }>;
  requestCameraPermission(): Promise<{ camera: CameraPermission }>;
  checkBluetooth(): Promise<{ bluetooth: FinderBluetooth }>;
  requestBluetooth(): Promise<{ bluetooth: FinderBluetooth }>;
  addListener(event: "finderUpdate", fn: (e: RootFinderUpdateEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderState", fn: (e: RootFinderStateEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderConvergence", fn: (e: RootFinderConvergenceEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderHeading", fn: (e: RootFinderHeadingEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: "finderBluetooth", fn: (e: RootFinderBluetoothEvent) => void): Promise<PluginListenerHandle>;
}

export const RootFinder = registerPlugin<RootFinderPlugin>("RootFinder");

export function rootFinderAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("RootFinder");
}

const NO_UWB: RootFinderCapabilities = { supported: false, precise: false, direction: false, cameraAssistance: false, heading: false };

/** Permiso de cámara para la dirección UWB en iPhone 14 y posteriores. "unknown": build sin el método. */
export type CameraPermission = "granted" | "denied" | "prompt" | "unknown";

function toCameraPermission(value: unknown): CameraPermission {
  return value === "granted" || value === "denied" || value === "prompt" ? value : "unknown";
}

/** Solo consulta, nunca muestra el diálogo. */
export async function checkFinderCamera(): Promise<CameraPermission> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toCameraPermission((await RootFinder.checkCameraPermission()).camera);
  } catch {
    return "unknown";
  }
}

/** Muestra el diálogo del sistema si todavía no se respondió. */
export async function requestFinderCamera(): Promise<CameraPermission> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toCameraPermission((await RootFinder.requestCameraPermission()).camera);
  } catch {
    return "unknown";
  }
}

export function toFinderBluetooth(value: unknown): FinderBluetooth {
  return value === "on" || value === "off" || value === "prompt" || value === "denied" ? value : "unknown";
}

/** Solo consulta: nunca muestra el diálogo del permiso ni el aviso de encenderlo. */
export async function checkFinderBluetooth(): Promise<FinderBluetooth> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toFinderBluetooth((await RootFinder.checkBluetooth()).bluetooth);
  } catch {
    return "unknown";
  }
}

/** Muestra el diálogo del permiso de Bluetooth si falta y, si está apagado, el aviso de iOS para prenderlo. */
export async function requestFinderBluetooth(): Promise<FinderBluetooth> {
  if (!rootFinderAvailable()) return "unknown";
  try {
    return toFinderBluetooth((await RootFinder.requestBluetooth()).bluetooth);
  } catch {
    return "unknown";
  }
}

export async function finderCapabilities(): Promise<RootFinderCapabilities> {
  if (!rootFinderAvailable()) return NO_UWB;
  try {
    return await RootFinder.getCapabilities();
  } catch {
    return NO_UWB;
  }
}

/**
 * Brújula para la flecha de GPS. En iOS nativo, la del plugin; en el navegador, `deviceorientation`
 * (`webkitCompassHeading` en Safari, `deviceorientationabsolute` en Android). Devuelve una función para cortar.
 * En iOS Safari hace falta `requestCompassPermission()` desde un toque antes.
 */
export function watchHeading(onHeading: (heading: number) => void): () => void {
  let disposed = false;
  if (rootFinderAvailable()) {
    let handle: PluginListenerHandle | undefined;
    void RootFinder.addListener("finderHeading", (e) => {
      if (Number.isFinite(e.heading)) onHeading(e.heading);
    }).then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    });
    void RootFinder.startHeading().catch(() => undefined);
    return () => {
      disposed = true;
      void handle?.remove();
      void RootFinder.stopHeading().catch(() => undefined);
    };
  }
  if (typeof window === "undefined") return () => undefined;
  const onOrientation = (event: DeviceOrientationEvent) => {
    const webkit = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    if (typeof webkit === "number" && Number.isFinite(webkit)) {
      onHeading(webkit);
      return;
    }
    if (event.absolute && typeof event.alpha === "number") onHeading((360 - event.alpha) % 360);
  };
  const absolute = "ondeviceorientationabsolute" in window;
  const name = absolute ? "deviceorientationabsolute" : "deviceorientation";
  window.addEventListener(name, onOrientation as EventListener);
  return () => {
    disposed = true;
    window.removeEventListener(name, onOrientation as EventListener);
  };
}

/** iOS Safari pide permiso para la brújula (tiene que ser desde un toque). En el resto devuelve true. */
export async function requestCompassPermission(): Promise<boolean> {
  if (rootFinderAvailable() || typeof window === "undefined") return true;
  const ctor = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<"granted" | "denied"> } | undefined;
  if (typeof ctor?.requestPermission !== "function") return true;
  try {
    return (await ctor.requestPermission()) === "granted";
  } catch {
    return false;
  }
}
