import { Capacitor } from "@capacitor/core";
import { NativePedometer, type SyncLiveActivityOptions } from "@/hooks/usePedometer";
import { AndroidLiveActivity } from "@/lib/androidLiveActivity";

/** true en iOS (Live Activity) y Android (notificación en curso); false en web. */
export function supportsLiveActivity(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android";
}

export interface LiveActivityExtras {
  /**
   * Hora de fin del evento (ms epoch). En Android el servicio de pasos se apaga ahí; en iOS el banner pasa a "La fiesta
   * terminó" aunque la app esté cerrada (los builds que no la conocen la ignoran).
   */
  eventEndEpochMs?: number;
}

export function syncLiveActivity(options: SyncLiveActivityOptions, extras?: LiveActivityExtras) {
  return Capacitor.getPlatform() === "android"
    ? AndroidLiveActivity.syncLiveActivity({ ...options, ...extras })
    : NativePedometer.syncLiveActivity({ ...options, ...extras });
}

export function stopLiveActivity(): Promise<unknown> {
  if (!supportsLiveActivity()) return Promise.resolve();
  return (Capacitor.getPlatform() === "android"
    ? AndroidLiveActivity.stopLiveActivity()
    : NativePedometer.stopLiveActivity()
  ).catch(() => undefined);
}
