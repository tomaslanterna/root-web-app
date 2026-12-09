import { useState, useCallback, useRef, useEffect } from "react";
import { debugLog } from "@/lib/debugLog";
import { Capacitor } from "@capacitor/core";
import { useLocation } from "./useLocation";
import { usePedometer } from "./usePedometer";
import { syncDance } from "@/services/presence";
import type { LiveEvent } from "@/services/presence";
import { useMutation } from "./useMutation";
import { isClearlyOutside } from "@/lib/venuePresence";
import { watchAppVisibility } from "@/lib/appVisibility";
import { isPermissionsPromptPending } from "@/lib/nativePermissions";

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
 * El backend suma deltas (con tope por ritmo desde el inicio de la fiesta), así que mandar 30 s juntos da lo mismo
 * que mandar seis veces 5 s. No bajarlo sin pensar en la carga: con una fiesta grande son miles de teléfonos.
 */
export const DANCE_SYNC_INTERVAL_MS = 30 * 1000;
/** Al volver a la app llegan juntos visibilitychange, focus y appStateChange: un solo sync. */
const RESUME_SYNC_DEBOUNCE_MS = 1000;

export function useDanceSync() {
  const { requestLocation } = useLocation();
  const {
    steps,
    startTracking,
    stopTracking,
    isTracking,
    setSteps,
    pollHealthSteps,
    pendingStepsRef,
  } = usePedometer();
  const { mutate: syncSteps, isLoading: isSyncing } = useMutation(syncDance);
  const [totalSessionSteps, setTotalSessionSteps] = useState(0);
  const syncInterval = useRef<NodeJS.Timeout | null>(null);
  const dbForceSyncInterval = useRef<NodeJS.Timeout | null>(null);
  const isSyncingRef = useRef(false);
  const lastKnownCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const initializedEventsRef = useRef<Set<string>>(new Set());

  const stepsRef = useRef(steps);

  const isTrackingRef = useRef(isTracking);
  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);
  useEffect(() => {
    isTrackingRef.current = isTracking;
  }, [isTracking]);

  const syncToBackend = useCallback(
    async (event: LiveEvent, currentSteps: number, allowZero = false) => {
      if (currentSteps === 0 && !allowZero) {
        return; // No steps, do nothing quietly
      }
      // Fuera de la app nativa solo se crea la sesión (0 pasos): la web no tiene sensor y no suma al ranking.
      if (currentSteps > 0 && !Capacitor.isNativePlatform()) {
        return;
      }
      if (isSyncingRef.current) {
        return;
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

        const eventStart = parseEventRealDate(event.date);
        const startTimeISO = !Number.isNaN(eventStart.getTime())
          ? eventStart.toISOString()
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
      } catch (e) {
        console.error("USE_DANCESYNC: Error syncing steps", e);
      } finally {
        isSyncingRef.current = false;
      }
    },
    [requestLocation, setSteps, syncSteps],
  );

  const currentEventIdRef = useRef<string | null>(null);
  const currentEventRef = useRef<LiveEvent | null>(null);

  const stopDanceSession = useCallback(() => {
    const remaining = Math.max(stepsRef.current, pendingStepsRef.current);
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
    const toSync = Math.max(latestPending, stepsRef.current);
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
    ) => {
      debugLog(
        "USE_DANCESYNC: startDanceSession ejecutado para el evento",
        event?.id,
      );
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

      const checkAndToggleTracking = async () => {
        try {
          // Hoja de permisos del primer inicio sin responder: no se arranca nada que pida permisos (podómetro → Motion
          // en iOS, Salud de respaldo, ubicación al crear la sesión). Se reintenta en la próxima vuelta (30 s); los
          // pasos no se pierden porque el podómetro y Salud se consultan desde el inicio del evento.
          if (await isPermissionsPromptPending()) return;

          // Asegurar que la dance_session quede creada en el backend para este usuario y evento
          if (event?.id && !initializedEventsRef.current.has(event.id)) {
            initializedEventsRef.current.add(event.id);
            void syncToBackend(event, 0, true);
          }

          const now = new Date();

          // Usar endDate real (-03:00) si existe y es posterior al inicio, de lo contrario +12 horas
          let eventEnd = new Date(eventStart.getTime() + 12 * 60 * 60 * 1000);
          if (event.endDate) {
            const parsedEnd = parseEventRealDate(event.endDate);
            if (parsedEnd.getTime() > eventStart.getTime()) {
              eventEnd = parsedEnd;
            }
          }

          // Verificar si estamos dentro del horario del evento (con margen de 2h antes para activar sesión,
          // pero usePedometer solo contabiliza pasos desde eventStart real en -03:00)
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
              await startTracking(eventStart, baselineSteps);
            } else {
              await pollHealthSteps();
            }
            const toSync = Math.max(pendingStepsRef.current, stepsRef.current);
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
      forceValidateAndSync,
      pendingStepsRef,
      pollHealthSteps,
      startTracking,
      stopDanceSession,
      syncToBackend,
    ],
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
    syncToBackend,
    simulateSteps,
    forceStartNative,
  };
}
