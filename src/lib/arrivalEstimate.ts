import { Capacitor } from "@capacitor/core";
import { NativePedometer } from "@/hooks/usePedometer";
import {
  type CountingWindow,
  VEHICLE_QUERY_MARGIN_MS,
  parseArrival,
  pickCountingStart,
  reuseEstimate,
} from "@/lib/danceCatchUp";
import { loadArrival, saveArrival } from "@/lib/venuePresence";

/** Cuánto se espera al historial de movimiento antes de seguir con la ventana entera. */
const VEHICLE_QUERY_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * Desde cuándo contar tus pasos en esta fiesta (ms epoch), dentro de la ventana que manda live-status.
 *
 * En iOS mira el historial de movimiento (Motion & Fitness, sin ubicación): si llegaste en vehículo, cuenta desde que
 * te bajaste. Si no hay dato (llegaste caminando, Android, web, un build de iOS sin el método o el permiso negado),
 * desde el principio de la ventana. La estimación se guarda por fiesta y llegada: se calcula una sola vez y la app y
 * la Live Activity cuentan siempre desde el mismo punto.
 */
export async function resolveCountingStart(eventId: string, window: CountingWindow): Promise<number> {
  if (window.arrivedAtMs == null || window.fromMs >= window.arrivedAtMs) return window.fromMs;

  const stored = reuseEstimate(loadArrival(), eventId, window);
  if (stored != null) return stored;

  let vehicleEndMs: number | null = null;
  if (Capacitor.getPlatform() === "ios") {
    try {
      const res = await withTimeout(
        NativePedometer.queryLastVehicleEnd({
          startDate: new Date(window.fromMs - VEHICLE_QUERY_MARGIN_MS).toISOString(),
          endDate: new Date(window.arrivedAtMs).toISOString(),
        }),
        VEHICLE_QUERY_TIMEOUT_MS,
      );
      if (res?.available) vehicleEndMs = parseArrival(res.vehicleEndDate);
    } catch {
      // Build viejo sin el método o sin permiso: la ventana entera.
    }
  }

  const start = pickCountingStart(window, vehicleEndMs);
  saveArrival({ eventId, arrivedAtMs: window.arrivedAtMs, countingStartMs: start });
  return start;
}
