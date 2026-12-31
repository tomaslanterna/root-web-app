/**
 * Pasos de una fiesta terminada según Salud (HealthKit / Health Connect), sin Capacitor para poder testearla con
 * node --test. La lectura está en `readPartySteps` (src/hooks/usePedometer.ts).
 */

export interface StepSample {
  value: number;
  startDate: string;
  endDate: string;
  sourceId?: string;
}

/** Lo que leyó el teléfono; null: no se pudo leer (no es lo mismo que 0 pasos). */
export interface PartyStepsReading {
  /** Podómetro del teléfono (CMPedometer, solo iOS, últimos 7 días). */
  sensorSteps: number | null;
  /** HealthKit / Health Connect: suma también el reloj. */
  healthSteps: number | null;
}

/** En iOS, los pasos escritos a mano en la app Salud tienen esta fuente; iPhone y Watch, `com.apple.health.<UUID>`. */
const MANUAL_SOURCE = "com.apple.Health";

/** Pasos de una muestra que caen en la ventana: las que cruzan un borde cuentan en proporción. */
function stepsWithin(sample: StepSample, fromMs: number, toMs: number): number {
  if (!(sample.value > 0)) return 0;
  const start = Date.parse(sample.startDate);
  const end = Date.parse(sample.endDate);
  if (!(end > start)) return start >= fromMs && start <= toMs ? sample.value : 0;
  const overlap = Math.min(end, toMs) - Math.max(start, fromMs);
  return overlap > 0 ? sample.value * Math.min(1, overlap / (end - start)) : 0;
}

/**
 * Total de Salud en la ventana. `aggregated` es el que da el sistema, sin contar dos veces iPhone y reloj; se le restan
 * los pasos cargados a mano. Sin él, la fuente que más contó (sumarlas contaría doble). null si no se pudo leer nada.
 */
export function healthTotal(aggregated: number | null, samples: StepSample[] | null, fromMs: number, toMs: number): number | null {
  const bySource = new Map<string, number>();
  for (const sample of samples ?? []) {
    const source = sample.sourceId ?? "";
    bySource.set(source, (bySource.get(source) ?? 0) + stepsWithin(sample, fromMs, toMs));
  }
  const manual = bySource.get(MANUAL_SOURCE) ?? 0;
  bySource.delete(MANUAL_SOURCE);
  if (aggregated) return Math.max(0, Math.round(aggregated - manual));
  if (samples) return Math.round(Math.max(0, ...bySource.values()));
  return aggregated;
}
