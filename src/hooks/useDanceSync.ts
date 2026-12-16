import { useState, useCallback, useRef, useEffect, useLayoutEffect } from "react";
import { debugLog } from "@/lib/debugLog";
import { Capacitor } from "@capacitor/core";
import { useLocation } from "./useLocation";
import { usePedometer } from "./usePedometer";
import { syncDance } from "@/services/presence";
import type { LiveEvent } from "@/services/presence";
import { useMutation } from "./useMutation";
import { isClearlyOutside, loadDeparture, saveDeparture } from "@/lib/venuePresence";
import { catchUpDelta, planCatchUp } from "@/lib/danceCatchUp";
import { watchAppVisibility } from "@/lib/appVisibility";
import { EVENT_DEFAULT_DURATION_MS } from "@/lib/eventEnd";

/**
 * Convierte la fecha del evento guardada en la DB a su instante real en -03:00.
 * En la DB las horas nominales (ej. 23:00:00Z) representan la hora real local (-03:00),
 * por lo que si se interpretaran como UTC puro restarían 3 horas (20:00 hs).
 */
export function parseEventRealDate(raw: string | Date): Date {
  if (raw instanceof Date) return raw;
  const trimmed = String(raw).trim().replace(" ", "T");
  const withOffset = trimmed.replace(/(?:Z|[+-]00(?::?00)?)$/i, "-03:00");
  const finalStr = /[+-]\d{2}:?\d{2}$/.test(withOffset)
    ? withOffset
    : `${withOffset}-03:00`;
  return new Date(finalStr);
}

const DB_FORCE_SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutos
/**
 * Cada cuánto se mandan al backend los pasos acumulados (POST /v1/dance/sync). El sensor sigue contando en local y el
 * contador en pantalla y la Live Activity muestran esos pasos al instante; acá solo se decide cada cuánto se avisa.
 * El backend suma deltas (con tope por ritmo desde tu llegada a la fiesta), así que mandar 30 s juntos da lo mismo
 * que mandar seis veces 5 s. No bajarlo sin pensar en la carga: con una fiesta grande son miles de teléfonos.
 */
export const DANCE_SYNC_INTERVAL_MS = 30 * 1000;
/** Al volver a la app llegan juntos visibilitychange, focus y appStateChange: un solo sync. */
const RESUME_SYNC_DEBOUNCE_MS = 1000;

/**
 * @param userId la cuenta con la sesión iniciada. Los pasos pendientes y el conteo en curso son de una sola cuenta: si
 *   cambia (cerrar sesión y entrar con otra en el mismo teléfono), se descartan sin mandarlos, para que no viajen con el
 *   token de la otra cuenta ni le queden como base. Los de la primera siguen en el sensor y se recuperan cuando vuelva.
 */
export function useDanceSync(userId: string | null = null) {
  const { requestLocation } = useLocation();
  const {
    steps,
    startTracking,
    stopTracking,
    resetSession,
    isTracking,
    setSteps,
    pollHealthSteps,
    querySensorTotal,
    pendingStepsRef,
  } = usePedometer();
  const { mutate: syncSteps, isLoading: isSyncing } = useMutation(syncDance);
  const [totalSessionSteps, setTotalSessionSteps] = useState(0);
  const syncInterval = useRef<NodeJS.Timeout | null>(null);
  const dbForceSyncInterval = useRef<NodeJS.Timeout | null>(null);
  const isSyncingRef = useRef(false);
  const lastKnownCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const initializedEventsRef = useRef<Set<string>>(new Set());
  const currentEventIdRef = useRef<string | null>(null);
  const currentEventRef = useRef<LiveEvent | null>(null);
  /** Desde cuándo cuentan los pasos de la fiesta actual (tu llegada, ms epoch). */
  const countingStartRef = useRef<number | null>(null);
  /** Una sola puesta al día a la vez: dos juntas leerían los mismos pasos del backend y los mandarían dos veces. */
  const catchUpInFlightRef = useRef(false);
  /**
   * La cuenta actual. Se actualiza en un layout effect, que corre antes que las limpiezas de los efectos comunes: la
   * limpieza de DanceContext que corta el conteo al cambiar la sesión ya ve la cuenta nueva y no manda nada.
   */
  const userIdRef = useRef(userId);
  useLayoutEffect(() => {
    userIdRef.current = userId;
  }, [userId]);
  /** De qué cuenta son el conteo en curso y los pasos pendientes (null si no hay conteo). */
  const ownerRef = useRef<string | null>(null);

  // Los pasos pendientes se leen SIEMPRE de `pendingStepsRef`, que se actualiza en el momento (usePedometer). Antes se
  // tomaba también una copia de `steps` que se ponía al día recién en el render siguiente: justo después de un envío
  // exitoso todavía tenía el valor viejo y `stopDanceSession` volvía a mandar los mismos pasos.
  const isTrackingRef = useRef(isTracking);
  useEffect(() => {
    isTrackingRef.current = isTracking;
  }, [isTracking]);

  /** Corta y olvida el conteo de otra cuenta sin mandar nada (ver `userId`). */
  const discardOtherAccount = useCallback(() => {
    stopTracking();
    isTrackingRef.current = false;
    if (syncInterval.current) {
      clearInterval(syncInterval.current);
      syncInterval.current = null;
    }
    if (dbForceSyncInterval.current) {
      clearInterval(dbForceSyncInterval.current);
      dbForceSyncInterval.current = null;
    }
    resetSession();
    currentEventRef.current = null;
    currentEventIdRef.current = null;
    countingStartRef.current = null;
    initializedEventsRef.current.clear();
    setTotalSessionSteps(0);
    ownerRef.current = null;
  }, [resetSession, stopTracking]);

  /** Antes de contar o mandar algo: si el conteo en curso es de otra cuenta, se descarta y pasa a ser de la actual. */
  const claimForCurrentAccount = useCallback(() => {
    if (ownerRef.current != null && ownerRef.current !== userIdRef.current) discardOtherAccount();
    ownerRef.current = userIdRef.current;
  }, [discardOtherAccount]);

  useEffect(() => {
    if (ownerRef.current != null && ownerRef.current !== userId) discardOtherAccount();
  }, [userId, discardOtherAccount]);

  const syncToBackend = useCallback(
    /** true si el backend recibió los pasos; false si no se mandó nada o falló (quedan pendientes). */
    async (event: LiveEvent, currentSteps: number, allowZero = false): Promise<boolean> => {
      if (currentSteps === 0 && !allowZero) {
        return false; // No steps, do nothing quietly
      }
      // Fuera de la app nativa solo se crea la sesión (0 pasos): la web no tiene sensor y no suma al ranking.
      if (currentSteps > 0 && !Capacitor.isNativePlatform()) {
        return false;
      }
      // Pasos de otra cuenta (cambió la sesión): no se mandan con el token de la actual.
      if (ownerRef.current != null && ownerRef.current !== userIdRef.current) {
        discardOtherAccount();
        return false;
      }
      if (isSyncingRef.current) {
        return false;
      }
      isSyncingRef.current = true;
      try {
        debugLog(
          `USE_DANCESYNC: Enviando ${currentSteps} pasos al servidor...`,
        );
        const pos = await requestLocation();
        // Sin ubicación real se manda 0,0: los pasos se guardan pero el backend no los valida (no suman a
        // medallas ni ranking). Antes se mandaban las coordenadas del propio evento y quedaban validados los
        // pasos de cualquiera, estuviera donde estuviera.
        const lat = pos?.coords.latitude ?? lastKnownCoordsRef.current?.lat ?? 0;
        const lng = pos?.coords.longitude ?? lastKnownCoordsRef.current?.lng ?? 0;

        if (pos) {
          lastKnownCoordsRef.current = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 0,
          };
        }

        // El backend ignora estas horas (usa tu llegada y la hora del pedido): van por compatibilidad.
        const eventStart = parseEventRealDate(event.date);
        const countingStart =
          currentEventIdRef.current === event.id && countingStartRef.current != null
            ? new Date(countingStartRef.current)
            : eventStart;
        const startTimeISO = !Number.isNaN(countingStart.getTime())
          ? countingStart.toISOString()
          : new Date(Date.now() - 5 * 1000).toISOString();

        await syncSteps({
          eventId: event.id,
          stepsCount: currentSteps,
          startTime: startTimeISO,
          endTime: new Date().toISOString(),
          lat,
          lng,
        });

        debugLog(
          `USE_DANCESYNC: ${currentSteps} pasos registrados en el servidor exitosamente.`,
        );
        if (currentSteps > 0) {
          setTotalSessionSteps((prev) => prev + currentSteps);
          setSteps((prev) => Math.max(0, prev - currentSteps));
        }
        return true;
      } catch (e) {
        console.error("USE_DANCESYNC: Error syncing steps", e);
        return false;
      } finally {
        isSyncingRef.current = false;
      }
    },
    [discardOtherAccount, requestLocation, setSteps, syncSteps],
  );


  const stopDanceSession = useCallback(() => {
    const remaining = pendingStepsRef.current;
    if (currentEventRef.current && remaining > 0) {
      void syncToBackend(currentEventRef.current, remaining);
    }
    stopTracking();
    if (syncInterval.current) {
      clearInterval(syncInterval.current);
      syncInterval.current = null;
    }
    if (dbForceSyncInterval.current) {
      clearInterval(dbForceSyncInterval.current);
      dbForceSyncInterval.current = null;
    }
  }, [pendingStepsRef, stopTracking, syncToBackend]);

  const forceValidateAndSync = useCallback(async () => {
    const ev = currentEventRef.current;
    if (!ev || !isTrackingRef.current) return;
    const latestPending = await pollHealthSteps();
    const toSync = latestPending;
    if (toSync > 0) {
      await syncToBackend(ev, toSync);
    }
  }, [pollHealthSteps, syncToBackend]);

  // Forzar validación de HealthKit y sincronización a la DB al volver a la app (y cada 5 minutos, más abajo).
  useEffect(
    () =>
      watchAppVisibility(
        (visible) => {
          if (visible) void forceValidateAndSync();
        },
        { debounceMs: RESUME_SYNC_DEBOUNCE_MS },
      ),
    [forceValidateAndSync],
  );

  const startDanceSession = useCallback(
    async (
      event: LiveEvent,
      initialSteps: any,
      knownCoords?: { lat: number; lng: number },
      /** Desde cuándo cuentan tus pasos (tu llegada, ms epoch). Sin él, desde el inicio de la fiesta. */
      countingStartMs?: number | null,
    ) => {
      debugLog(
        "USE_DANCESYNC: startDanceSession ejecutado para el evento",
        event?.id,
      );
      claimForCurrentAccount();
      currentEventRef.current = event;
      if (knownCoords) {
        lastKnownCoordsRef.current = knownCoords;
      }
      const baselineSteps = Math.max(0, Math.round(Number(initialSteps) || 0));

      // Si ya estamos trackeando este mismo evento, solo actualizamos referencias sin reiniciar los intervalos
      const isDifferentEvent = currentEventIdRef.current !== event?.id;
      currentEventIdRef.current = event?.id || null;

      if (isDifferentEvent) {
        setTotalSessionSteps(baselineSteps);
      } else {
        setTotalSessionSteps((prev) => Math.max(prev, baselineSteps));
        if (isTrackingRef.current && syncInterval.current) {
          return;
        }
      }

      if (syncInterval.current) clearInterval(syncInterval.current);
      if (dbForceSyncInterval.current) clearInterval(dbForceSyncInterval.current);

      const eventStart = parseEventRealDate(event.date);
      // Los pasos cuentan desde tu llegada, no desde el inicio de la fiesta (ver src/lib/danceCatchUp.ts).
      const countingStart =
        countingStartMs != null && !Number.isNaN(countingStartMs) ? new Date(countingStartMs) : eventStart;
      countingStartRef.current = countingStart.getTime();

      // Asegurar que la dance_session quede creada en el backend para este usuario y evento
      if (event?.id && !initializedEventsRef.current.has(event.id)) {
        initializedEventsRef.current.add(event.id);
        void syncToBackend(event, 0, true);
      }

      const checkAndToggleTracking = async () => {
        try {
          const now = new Date();

          // Usar endDate real (-03:00) si existe y es posterior al inicio, de lo contrario +7 horas
          let eventEnd = new Date(eventStart.getTime() + EVENT_DEFAULT_DURATION_MS);
          if (event.endDate) {
            const parsedEnd = parseEventRealDate(event.endDate);
            if (parsedEnd.getTime() > eventStart.getTime()) {
              eventEnd = parsedEnd;
            }
          }

          // Verificar si estamos dentro del horario del evento (con margen de 2h antes para activar sesión,
          // pero usePedometer solo contabiliza pasos desde countingStart: tu llegada, o el inicio si llegaste antes)
          const eventStartMargin = new Date(
            eventStart.getTime() - 2 * 60 * 60 * 1000,
          );
          const isDuringEvent = now >= eventStartMargin && now <= eventEnd;

          // Se corta solo si la última ubicación lo pone claramente afuera (radio + margen, descontando la precisión):
          // adentro de un boliche el GPS salta seguido y una lectura mala no tiene que frenar el conteo.
          // Ver src/lib/venuePresence.ts.
          const lastCoords = lastKnownCoordsRef.current;
          const isInsideRange = !(lastCoords && isClearlyOutside({ ...lastCoords, accuracy: lastCoords.accuracy ?? 0 }, event));

          if (isDuringEvent && isInsideRange) {
            if (!isTrackingRef.current) {
              await startTracking(countingStart, baselineSteps);
            } else {
              await pollHealthSteps();
            }
            const toSync = pendingStepsRef.current;
            await syncToBackend(event, toSync);
          } else {
            // Si terminó el horario del evento o el usuario salió del rango, finalizar la dance session
            if (isTrackingRef.current) {
              stopDanceSession();
            }
          }
        } catch (error) {
          console.error(
            "USE_DANCESYNC: Error fatal en checkAndToggleTracking:",
            error,
          );
        }
      };

      void checkAndToggleTracking();
      syncInterval.current = setInterval(checkAndToggleTracking, DANCE_SYNC_INTERVAL_MS);
      dbForceSyncInterval.current = setInterval(() => {
        void forceValidateAndSync();
      }, DB_FORCE_SYNC_INTERVAL_MS);
    },
    [
      claimForCurrentAccount,
      forceValidateAndSync,
      pendingStepsRef,
      pollHealthSteps,
      startTracking,
      stopDanceSession,
      syncToBackend,
    ],
  );

  /**
   * Ya habías llegado y ahora la app te ve afuera (por ejemplo, la volviste a abrir después de que iOS la frenara o la
   * cerrara con el teléfono bloqueado): una sola puesta al día con los pasos que contó el teléfono desde tu llegada
   * hasta la primera vez que la app te vio afuera, y se corta el conteo. Ver src/lib/danceCatchUp.ts.
   */
  const catchUpAndStop = useCallback(
    async (event: LiveEvent, opts: { countingStartMs: number; serverSteps: number; holdSensors?: boolean }) => {
      if (catchUpInFlightRef.current) return;
      claimForCurrentAccount();
      catchUpInFlightRef.current = true;
      try {
        const plan = planCatchUp({
          eventId: event.id,
          countingStartMs: opts.countingStartMs,
          now: Date.now(),
          departure: loadDeparture(),
        });
        saveDeparture(plan.departure);
        // Hoja de permisos sin responder: queda anotada la salida y los pasos se leen en el próximo chequeo.
        if (opts.holdSensors) return;
        if (!plan.shouldQuery || !Capacitor.isNativePlatform()) return;

        let sent: boolean;
        if (isTrackingRef.current && currentEventIdRef.current === event.id) {
          // En caliente: el conteo en vivo sigue andando; se lee el sensor hasta ahora y se manda lo pendiente.
          const pending = await pollHealthSteps();
          const toSync = pending;
          sent = toSync > 0 ? await syncToBackend(event, toSync) : true;
        } else {
          // En frío (iOS cerró la app): se lee el sensor desde tu llegada hasta que te vio afuera.
          const total = await querySensorTotal(new Date(opts.countingStartMs), new Date(plan.departure.leftAt));
          const delta = catchUpDelta(total, opts.serverSteps);
          debugLog("USE_DANCESYNC: puesta al día al reabrir afuera", {
            total,
            serverSteps: opts.serverSteps,
            delta,
          });
          // El total en pantalla parte de lo que ya tiene el backend (syncToBackend le suma lo que se mande).
          setTotalSessionSteps(Math.max(0, Math.round(opts.serverSteps)));
          sent = delta > 0 ? await syncToBackend(event, delta) : true;
        }
        // Si falló, se reintenta en el próximo chequeo de live-status (con los pasos del backend ya actualizados).
        if (sent) saveDeparture({ ...plan.departure, synced: true });
      } catch (error) {
        console.error("USE_DANCESYNC: Error en la puesta al día", error);
      } finally {
        catchUpInFlightRef.current = false;
        stopDanceSession();
      }
    },
    [claimForCurrentAccount, pollHealthSteps, querySensorTotal, stopDanceSession, syncToBackend],
  );

  // Estables para que el value de DanceContext no cambie en cada render.
  const simulateSteps = useCallback(() => setSteps((prev) => prev + 10), [setSteps]);
  const forceStartNative = useCallback(() => startTracking(), [startTracking]);

  return {
    isTracking,
    isSyncing,
    steps,
    totalSessionSteps: totalSessionSteps + steps,
    startDanceSession,
    stopDanceSession,
    catchUpAndStop,
    /** Pasos del sensor entre dos horas (la puesta al día después de la fiesta, en DanceContext). */
    querySensorTotal,
    syncToBackend,
    simulateSteps,
    forceStartNative,
  };
}
