import { useState, useCallback, useRef } from 'react';
import { debugLog } from "@/lib/debugLog";
import { Health } from '@capgo/capacitor-health';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { listenAndroidLiveSteps } from '@/lib/androidLiveActivity';
import { shouldRequestHealthInParty } from '@/lib/nativePermissions';
import { healthTotal, type PartyStepsReading, type StepSample } from '@/lib/partySteps';

interface NativePedometerQueryResult {
  available: boolean;
  steps: number;
  distanceMeters?: number;
  startDate?: string;
  endDate?: string;
  authStatus?: number;
  reason?: string;
}

export interface SyncLiveActivityOptions {
  eventId: string;
  eventTitle: string;
  startHourLabel: string;
  venueLabel: string;
  bannerUrl?: string;
  mode: 'before_start' | 'started_away' | 'dancing';
  headerTitle: string;
  stepsCount: number;
  subtitle: string;
  footerLabel: string;
  eventStartEpochMs: number;
  eventEndEpochMs?: number;
}

interface NativePedometerPlugin {
  querySteps(options: { startDate: string; endDate: string }): Promise<NativePedometerQueryResult>;
  startLiveUpdates(options: { startDate: string }): Promise<{ available: boolean; started: boolean }>;
  stopLiveUpdates(): Promise<{ stopped: boolean }>;
  syncLiveActivity(options: SyncLiveActivityOptions): Promise<{ supported: boolean; started?: boolean; updated?: boolean; activityId?: string; reason?: string }>;
  stopLiveActivity(): Promise<{ stopped: boolean }>;
  /** Motion & Fitness (CMAuthorizationStatus). Solo en builds de iOS que ya los traen: en los viejos rechaza. */
  checkMotionPermission(): Promise<{ available: boolean; status: number }>;
  requestMotionPermission(): Promise<{ available: boolean; status: number }>;
  openAppSettings(): Promise<{ opened: boolean }>;
  /** Fin del último tramo en vehículo (historial de movimiento de iOS). Solo en builds de iOS que lo traen. */
  queryLastVehicleEnd(options: { startDate: string; endDate: string }): Promise<{ available: boolean; vehicleEndDate?: string }>;
  addListener(
    eventName: 'pedometerUpdate',
    listenerFunc: (data: { steps: number; distanceMeters: number; startDate: string; endDate: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'pedometerError',
    listenerFunc: (data: { message: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export const NativePedometer = registerPlugin<NativePedometerPlugin>('NativePedometer');

/**
 * Pasos que contó el teléfono entre `start` y `end`: CMPedometer (iOS, el coprocesador de movimiento) y HealthKit /
 * Health Connect (respaldo: reloj, o Android). Se usa para el conteo en vivo y para la puesta al día al reabrir la app
 * (src/lib/danceCatchUp.ts). En la web no hay sensor: 0.
 */
async function readSensorSteps(start: Date, end: Date): Promise<{ cmPedometerSteps: number; healthKitSteps: number }> {
  let healthKitSteps = 0;
  let cmPedometerSteps = 0;
  if (!Capacitor.isNativePlatform() || end.getTime() <= start.getTime()) {
    return { cmPedometerSteps, healthKitSteps };
  }

  // 1. CMPedometer (CoreMotion, iOS). Guarda unos 7 días de historial.
  try {
    const cmRes = await NativePedometer.querySteps({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    });
    if (cmRes.available && cmRes.steps > 0) {
      cmPedometerSteps = Math.round(cmRes.steps);
    }
  } catch (cmErr) {
    debugLog("🌉 [BRIDGE SWIFT CMPedometer]: No disponible en este dispositivo/build:", cmErr);
  }

  // 2. HealthKit / Health Connect.
  try {
    const { samples } = await Health.queryAggregated({
      dataType: 'steps',
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      bucket: 'hour',
      aggregation: 'sum',
    });
    for (const sample of samples) {
      if (sample.value) healthKitSteps += Math.round(sample.value);
    }

    if (healthKitSteps === 0) {
      try {
        const rawRes = await Health.readSamples({
          dataType: 'steps',
          startDate: start.toISOString(),
          endDate: end.toISOString(),
          limit: 500,
          ascending: true,
        });
        // Las muestras que cruzan el inicio o el fin se cuentan en proporción a la parte que cae adentro.
        const fromMs = start.getTime();
        const toMs = end.getTime();
        let proratedTotal = 0;
        for (const sample of rawRes.samples || []) {
          if (!sample.value || sample.value <= 0) continue;
          const sStart = new Date(sample.startDate).getTime();
          const sEnd = new Date(sample.endDate).getTime();
          if (sEnd <= sStart) {
            if (sStart >= fromMs && sStart <= toMs) proratedTotal += sample.value;
            continue;
          }
          const overlap = Math.min(sEnd, toMs) - Math.max(sStart, fromMs);
          if (overlap > 0) proratedTotal += sample.value * Math.min(1, overlap / (sEnd - sStart));
        }
        healthKitSteps = Math.round(proratedTotal);
      } catch {
        // Ignorar si readSamples falla
      }
    }
  } catch (e) {
    console.error("USE_PEDOMETER: Error leyendo HealthKit:", e);
  }

  return { cmPedometerSteps, healthKitSteps };
}

/** Muestras de pasos que se piden para una noche entera (iPhone y reloj escriben una cada pocos minutos). */
const PARTY_SAMPLES_LIMIT = 5000;

/**
 * Pasos de una fiesta terminada, para la puesta al día. A diferencia del conteo en vivo, dice si una fuente no se pudo
 * leer (null) y descuenta los pasos cargados a mano en Salud (src/lib/partySteps.ts).
 */
export async function readPartySteps(fromMs: number, toMs: number): Promise<PartyStepsReading> {
  const reading: PartyStepsReading = { sensorSteps: null, healthSteps: null };
  if (!Capacitor.isNativePlatform() || toMs <= fromMs) return reading;
  const range = { startDate: new Date(fromMs).toISOString(), endDate: new Date(toMs).toISOString() };

  try {
    const res = await NativePedometer.querySteps(range);
    if (res.available) reading.sensorSteps = Math.max(0, Math.round(res.steps));
  } catch (error) {
    debugLog("PUESTA AL DÍA: sin CMPedometer:", error);
  }

  let aggregated: number | null = null;
  try {
    const { samples } = await Health.queryAggregated({ dataType: 'steps', ...range, bucket: 'hour', aggregation: 'sum' });
    aggregated = samples.reduce((sum, sample) => sum + (sample.value || 0), 0);
  } catch (error) {
    debugLog("PUESTA AL DÍA: Salud no dio el total:", error);
  }
  let samples: StepSample[] | null = null;
  // En Android no hay forma de distinguir lo cargado a mano: las muestras son solo el respaldo del total.
  if (!aggregated || Capacitor.getPlatform() === 'ios') {
    try {
      samples = (await Health.readSamples({ dataType: 'steps', ...range, limit: PARTY_SAMPLES_LIMIT, ascending: true })).samples ?? [];
    } catch (error) {
      debugLog("PUESTA AL DÍA: Salud no dio las muestras:", error);
    }
  }
  reading.healthSteps = healthTotal(aggregated, samples, fromMs, toMs);
  debugLog("PUESTA AL DÍA: pasos leídos", { ...range, ...reading });
  return reading;
}

export function usePedometer() {
  const [steps, setSteps] = useState(0);
  const [isTracking, setIsTracking] = useState(false);
  const sessionStartTimeRef = useRef<Date | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastStepTotalRef = useRef<number>(0);
  const pendingStepsRef = useRef<number>(0);
  const liveListenersRef = useRef<PluginListenerHandle[]>([]);

  const updatePendingSteps = useCallback((updater: (prev: number) => number) => {
    const next = Math.max(0, updater(pendingStepsRef.current));
    pendingStepsRef.current = next;
    setSteps(next);
  }, []);

  // Aplica de forma atómica y monotónica cualquier lectura acumulada (CMPedometer o HealthKit)
  // garantizando que nunca se dupliquen ni se pisen pasos entre sensores o renders.
  const applySensorTotal = useCallback(
    (sensorTotal: number, source: string) => {
      const cleanTotal = Math.round(Number(sensorTotal) || 0);
      if (cleanTotal > lastStepTotalRef.current) {
        const delta = cleanTotal - lastStepTotalRef.current;
        lastStepTotalRef.current = cleanTotal;
        updatePendingSteps((prev) => prev + delta);
        debugLog(
          `✅ [USE_PEDOMETER - ${source}]: +${delta} pasos nuevos (Total acumulado evento: ${cleanTotal})`,
        );
      }
    },
    [updatePendingSteps],
  );

  const pollHealthSteps = useCallback(async (): Promise<number> => {
    if (!sessionStartTimeRef.current) return pendingStepsRef.current;
    const now = new Date();
    const startTime = sessionStartTimeRef.current;

    // Solo se cuentan pasos desde el inicio de la sesión: tu llegada a la fiesta (o su inicio si llegaste antes).
    if (now.getTime() < startTime.getTime()) {
      return 0;
    }

    // En la web no hay sensor de pasos: no se cuenta nada (antes se inventaban pasos al azar y se
    // mandaban al ranking). Los pasos reales salen solo de la app nativa.
    if (!Capacitor.isNativePlatform()) {
      return pendingStepsRef.current;
    }

    const { cmPedometerSteps, healthKitSteps } = await readSensorSteps(startTime, now);

    debugLog("🌉 [BRIDGE SWIFT CMPedometer vs HealthKit]:", {
      cmPedometerSteps,
      healthKitSteps,
      lastRecordedTotal: lastStepTotalRef.current,
      pendingToSync: pendingStepsRef.current,
      startDate: startTime.toISOString(),
      endDate: now.toISOString(),
    });

    const bestTotal = Math.max(cmPedometerSteps, healthKitSteps);
    const winningSource =
      cmPedometerSteps >= healthKitSteps ? 'CMPedometer' : 'HealthKit';
    applySensorTotal(bestTotal, winningSource);

    return pendingStepsRef.current;
  }, [applySensorTotal]);

  /**
   * Pasos que contó el teléfono entre `start` y `end` (el mayor entre CMPedometer y HealthKit / Health Connect), sin
   * tocar el conteo en vivo. Para la puesta al día al reabrir la app ya afuera de la fiesta.
   */
  const querySensorTotal = useCallback(async (start: Date, end: Date): Promise<number> => {
    const { cmPedometerSteps, healthKitSteps } = await readSensorSteps(start, end);
    debugLog("🌉 [PUESTA AL DÍA] pasos del sensor:", {
      cmPedometerSteps,
      healthKitSteps,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    });
    return Math.max(cmPedometerSteps, healthKitSteps);
  }, []);

  const startTracking = useCallback(async (eventStartTime?: Date, initialSyncedSteps = 0) => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    // Respaldo para quien no pasó por la hoja de permisos del primer inicio (PermissionsPrompt). Si ya pasó, no se
    // vuelve a pedir: en Android Health Connect se abría en cada fiesta aunque la persona hubiera dicho que no.
    if (await shouldRequestHealthInParty()) {
      try {
        await Health.requestAuthorization({
          read: ['steps'],
          write: [],
        });
      } catch (err) {
        console.error("USE_PEDOMETER: Error solicitando permisos de salud:", err);
      }
    }

    const nextStartTime =
      eventStartTime && !Number.isNaN(eventStartTime.getTime())
        ? eventStartTime
        : new Date();

    const isNewEventSession =
      !sessionStartTimeRef.current ||
      sessionStartTimeRef.current.getTime() !== nextStartTime.getTime();

    sessionStartTimeRef.current = nextStartTime;
    setIsTracking(true);

    const baseline = Math.max(0, Math.round(Number(initialSyncedSteps) || 0));
    if (isNewEventSession) {
      lastStepTotalRef.current = baseline;
      updatePendingSteps(() => 0);
    } else if (baseline > lastStepTotalRef.current) {
      lastStepTotalRef.current = baseline;
    }

    // Iniciar stream en vivo de CMPedometer (CoreMotion) para actualizar el contador al instante
    if (Capacitor.isNativePlatform() && sessionStartTimeRef.current) {
      try {
        for (const h of liveListenersRef.current) {
          await h.remove();
        }
        liveListenersRef.current = [];

        const updateListener = await NativePedometer.addListener('pedometerUpdate', (data) => {
          debugLog("🏃 [BRIDGE SWIFT CMPedometer LIVE UPDATE]:", data);
          if (data && typeof data.steps === 'number' && data.steps > 0) {
            applySensorTotal(data.steps, 'CMPedometer-Live');
          }
        });
        const errorListener = await NativePedometer.addListener('pedometerError', (err) => {
          console.warn("⚠️ [BRIDGE SWIFT CMPedometer LIVE ERROR]:", err);
        });
        liveListenersRef.current.push(updateListener, errorListener);

        const startRes = await NativePedometer.startLiveUpdates({
          startDate: sessionStartTimeRef.current.toISOString(),
        });
        debugLog("🚀 [BRIDGE SWIFT CMPedometer startLiveUpdates]:", startRes);
      } catch (err) {
        debugLog("🌉 [BRIDGE SWIFT CMPedometer startLiveUpdates]: No disponible aún:", err);
      }
    }

    // Android (aparte de iOS): pasos en vivo del sensor, que emite el servicio de la notificación.
    if (Capacitor.getPlatform() === 'android') {
      const androidHandle = await listenAndroidLiveSteps((liveSteps) => {
        applySensorTotal(liveSteps, 'AndroidSensor-Live');
      });
      if (androidHandle) liveListenersRef.current.push(androidHandle);
    }

    await pollHealthSteps();
    pollIntervalRef.current = setInterval(
      () => {
        void pollHealthSteps();
      },
      Capacitor.isNativePlatform() ? 5000 : 2000,
    );

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [applySensorTotal, pollHealthSteps, updatePendingSteps]);

  /**
   * Olvida el conteo en curso sin mandarlo (cambio de cuenta en el mismo teléfono): la próxima sesión arranca de cero
   * aunque tenga la misma hora de inicio. Los pasos no se pierden: siguen en el sensor del teléfono.
   */
  const resetSession = useCallback(() => {
    sessionStartTimeRef.current = null;
    lastStepTotalRef.current = 0;
    updatePendingSteps(() => 0);
  }, [updatePendingSteps]);

  const stopTracking = useCallback(() => {
    setIsTracking(false);
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    if (Capacitor.isNativePlatform()) {
      void NativePedometer.stopLiveUpdates().catch(() => {});
      for (const h of liveListenersRef.current) {
        void h.remove().catch(() => {});
      }
      liveListenersRef.current = [];
    }
  }, []);

  return {
    steps,
    isTracking,
    startTracking,
    stopTracking,
    resetSession,
    setSteps: updatePendingSteps,
    pollHealthSteps,
    querySensorTotal,
    pendingStepsRef,
  };
}
