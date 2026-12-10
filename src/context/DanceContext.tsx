"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { debugLog } from "@/lib/debugLog";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useMutation } from "@/hooks/useMutation";
import { fetchLiveStatus, type LiveEvent } from "@/services/presence";
import { useAuth } from "@/context/AuthContext";
import { useDanceSync, parseEventRealDate } from "@/hooks/useDanceSync";
import { stopLiveActivity } from "@/lib/liveActivity";
import { randomDelay } from "@/lib/backoff";
import { isDocumentHidden, watchAppVisibility } from "@/lib/appVisibility";
import { countingWindow } from "@/lib/danceCatchUp";
import { resolveCountingStart } from "@/lib/arrivalEstimate";
import { PERMISSIONS_CHANGED, isPermissionsPromptPending } from "@/lib/nativePermissions";
import {
  loadLastFix,
  loadVenueMemory,
  pickFix,
  saveArrival,
  saveDeparture,
  saveLastFix,
  saveVenueMemory,
  stillAtVenue,
  type GeoFix,
} from "@/lib/venuePresence";

/**
 * Tiempos del chequeo de live-status. Todos con azar: miles de teléfonos con la misma fiesta no tienen que pegarle al
 * backend en el mismo segundo (al empezar, al terminar o cada minuto). No bajarlos sin pensar en la carga.
 */
const LIVE_STATUS_INTERVAL_MS = 60 * 1000;
const LIVE_STATUS_INTERVAL_JITTER_MS = 10 * 1000;
/** Re-chequeo al llegar la hora de inicio o de fin de la fiesta: entre 0,5 y 20,5 s después. */
const EVENT_BOUNDARY_DELAY_MS = 500;
const EVENT_BOUNDARY_JITTER_MS = 20 * 1000;
/** Al volver a primer plano. */
const RESUME_JITTER_MS = 2 * 1000;
/**
 * En segundo plano solo se sigue chequeando si hay una fiesta en vivo hoy (en Android es lo que detecta la llegada al
 * lugar con el celular en el bolsillo y pasa la notificación a "EN VIVO"), y mucho más espaciado que a la vista.
 */
const LIVE_STATUS_BACKGROUND_INTERVAL_MS = 3 * 60 * 1000;
const LIVE_STATUS_BACKGROUND_JITTER_MS = 30 * 1000;

interface DanceContextProps {
  liveEvent: LiveEvent | null;
  isAtVenue: boolean;
  attendanceConfirmed: boolean;
  steps: number;
  totalSessionSteps: number;
  isTracking: boolean;
  /** Desde cuándo cuentan tus pasos en la fiesta (tu llegada, ms epoch); null sin fiesta. Lo usa la Live Activity. */
  countingStartMs: number | null;
  forceStartNative?: () => void;
  simulateSteps?: () => void;
  refreshLiveStatus?: () => Promise<void>;
}

const DanceContext = createContext<DanceContextProps>({
  liveEvent: null,
  isAtVenue: false,
  attendanceConfirmed: false,
  steps: 0,
  totalSessionSteps: 0,
  isTracking: false,
  countingStartMs: null,
});

export function DanceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [liveEvent, setLiveEvent] = useState<LiveEvent | null>(null);
  const [isAtVenue, setIsAtVenue] = useState(false);
  const [attendanceConfirmed, setAttendanceConfirmed] = useState(false);
  const [countingStart, setCountingStart] = useState<number | null>(null);
  const { mutate: loadLiveStatus } = useMutation(fetchLiveStatus);

  const {
    startDanceSession,
    stopDanceSession,
    catchUpAndStop,
    isTracking,
    steps,
    totalSessionSteps,
    forceStartNative,
    simulateSteps,
  } = useDanceSync();

  const checkLiveStatus = React.useCallback(async () => {
    if (!user) {
      setLiveEvent(null);
      setIsAtVenue(false);
      setAttendanceConfirmed(false);
      // La memoria de "en el lugar" no se borra acá: al abrir la app `user` puede venir null un instante.
      void stopLiveActivity();
      return;
    }

    try {
      // Ubicación: la fresca o, si el GPS falla (adentro del boliche, en segundo plano), la última buena reciente.
      // Ver src/lib/venuePresence.ts.
      let fresh: GeoFix | null = null;
      try {
        // En la app nativa, getCurrentPosition pide el permiso solo si todavía no se respondió: acá no, eso lo hace la
        // hoja de permisos del primer inicio (PermissionsPrompt), que explica para qué es. Sin permiso se sigue con la
        // última ubicación buena (o sin ubicación), como cuando falla el GPS.
        if (Capacitor.isNativePlatform() && (await Geolocation.checkPermissions()).location !== "granted") {
          throw new Error("Permiso de ubicación sin conceder");
        }
        debugLog("DANCE_CONTEXT: getCurrentPosition...");
        const position = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          maximumAge: 60000,
          timeout: 10000,
        });
        fresh = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy ?? 0,
          at: Date.now(),
        };
        saveLastFix(fresh);
        debugLog("DANCE_CONTEXT: Ubicación obtenida:", fresh);
      } catch (geoErr) {
        console.warn("DANCE_CONTEXT: No se pudo obtener GPS, se usa la última ubicación buena si es reciente:", geoErr);
      }
      const picked = pickFix(fresh, loadLastFix(), Date.now());

      const status = await loadLiveStatus(picked ? { lat: picked.fix.lat, lng: picked.fix.lng } : null);
      debugLog("DANCE_CONTEXT: Respuesta live-status:", status);

      if (status?.isLive && status?.event) {
        const ev = status.event;
        const startMs = parseEventRealDate(ev.date).getTime();
        const endMs = ev.endDate
          ? parseEventRealDate(ev.endDate).getTime()
          : startMs + 12 * 60 * 60 * 1000;

        if (!Number.isNaN(endMs) && Date.now() > endMs) {
          debugLog(
            "DANCE_CONTEXT: El evento ya finalizó según su hora de cierre.",
          );
          setLiveEvent(null);
          setIsAtVenue(false);
          setAttendanceConfirmed(false);
          setCountingStart(null);
          saveVenueMemory(null);
          saveDeparture(null);
          saveArrival(null);
          stopDanceSession();
          void stopLiveActivity();
          return;
        }

        const confirmedNow = Boolean(status.isAtVenue ?? status.attendanceConfirmed);
        const now = Date.now();
        let atVenue = confirmedNow;
        let existingSteps = status.userSteps || 0;
        const memory = loadVenueMemory();
        if (confirmedNow) {
          saveVenueMemory({ eventId: ev.id, at: now, steps: existingSteps });
        } else if (
          stillAtVenue({ memory, eventId: ev.id, now, fix: picked?.fix ?? null, fixIsFresh: Boolean(picked?.fresh), event: ev })
        ) {
          // El backend no lo confirmó esta vez (GPS malo), pero hace poco sí: se sigue en "EN VIVO".
          atVenue = true;
          existingSteps = Math.max(existingSteps, memory?.steps ?? 0);
          debugLog("DANCE_CONTEXT: Sin confirmación esta vez; se mantiene en el lugar (período de gracia).");
        } else if (memory?.eventId === ev.id) {
          saveVenueMemory(null);
        }

        // Los pasos cuentan desde tu llegada, no desde el inicio: hasta 60 min antes de la confirmación (countFrom),
        // afinado en iOS con el historial de movimiento (src/lib/arrivalEstimate.ts). Backend viejo: desde el inicio.
        // Con la hoja de permisos del primer inicio sin responder no se toca ningún sensor: consultar el historial o el
        // podómetro saca el diálogo del sistema antes de "Continuar", y sin permiso se guardaría una llegada o una
        // puesta al día vacías. Al responderla se vuelve a chequear enseguida (PERMISSIONS_CHANGED).
        const arrivalWindow = countingWindow(startMs, status.arrivedAt, status.countFrom);
        const holdSensors = await isPermissionsPromptPending();
        const countFrom = holdSensors ? arrivalWindow.fromMs : await resolveCountingStart(ev.id, arrivalWindow);
        setLiveEvent(ev);
        setIsAtVenue(atVenue);
        setAttendanceConfirmed(Boolean(status?.attendanceConfirmed) || atVenue);
        setCountingStart(countFrom);

        if (atVenue) {
          debugLog("DANCE_CONTEXT: ¡Usuario en la ubicación del evento!", { esperaPermisos: holdSensors });
          // De vuelta en el lugar: si después se va, se toma una salida nueva.
          saveDeparture(null);
          if (!holdSensors) startDanceSession(ev, existingSteps, picked ? { lat: picked.fix.lat, lng: picked.fix.lng } : undefined, countFrom);
        } else if (status.arrivedAt) {
          // Ya habías llegado y ahora estás afuera: una puesta al día con lo que contó el teléfono mientras la app
          // estaba frenada o cerrada, y se corta el conteo (src/lib/danceCatchUp.ts).
          void catchUpAndStop(ev, { countingStartMs: countFrom, serverSteps: status.userSteps || 0, holdSensors });
        } else {
          stopDanceSession();
        }
      } else {
        debugLog(
          "DANCE_CONTEXT: No hay fiesta de hoy con RSVP going ni evento activo.",
        );
        setLiveEvent(null);
        setIsAtVenue(false);
        setAttendanceConfirmed(false);
        setCountingStart(null);
        saveVenueMemory(null);
        saveDeparture(null);
        saveArrival(null);
        stopDanceSession();
        void stopLiveActivity();
      }
    } catch (error) {
      console.error("DANCE_CONTEXT: Error crítico chequeando estado:", error);
      // Preservar el estado anterior en caso de fallo transitorio de red/GPS
    }
  }, [user, startDanceSession, stopDanceSession, catchUpAndStop, loadLiveStatus]);

  // Para decidir, sin re-crear el timer, si hay que seguir chequeando en segundo plano.
  const liveEventRef = React.useRef(liveEvent);
  useEffect(() => {
    liveEventRef.current = liveEvent;
  }, [liveEvent]);

  useEffect(() => {
    // Validar ubicación y horario cada ~1 minuto (60 s + 0–10 s de azar en cada vuelta) con la app a la vista.
    // En segundo plano: sin fiesta en vivo hoy se pausa (no se pide GPS ni /live-status); con fiesta, cada ~3 min con
    // azar, porque en Android es lo que detecta la llegada al lugar con el celular en el bolsillo. Al volver a primer
    // plano se chequea enseguida (con 0–2 s de azar). Los pasos en pantalla de bloqueo los actualiza el código nativo.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const nextDelay = () =>
      isDocumentHidden()
        ? LIVE_STATUS_BACKGROUND_INTERVAL_MS + randomDelay(LIVE_STATUS_BACKGROUND_JITTER_MS)
        : LIVE_STATUS_INTERVAL_MS + randomDelay(LIVE_STATUS_INTERVAL_JITTER_MS);
    const schedule = (delayMs: number) => {
      pause();
      timer = setTimeout(() => {
        if (isDocumentHidden() && !liveEventRef.current) {
          timer = undefined;
          return;
        }
        void checkLiveStatus();
        schedule(nextDelay());
      }, delayMs);
    };
    // Al abrir (o al cambiar la sesión), en el momento.
    if (!isDocumentHidden()) schedule(0);
    const unwatch = watchAppVisibility(
      (visible) => {
        if (visible) schedule(randomDelay(RESUME_JITTER_MS));
        else if (liveEventRef.current) schedule(nextDelay());
        else pause();
      },
      { debounceMs: 300 },
    );

    return () => {
      unwatch();
      pause();
      stopDanceSession();
    };
  }, [checkLiveStatus, stopDanceSession]);

  // Al responder la hoja de permisos (o activar uno desde el aviso) se chequea en el momento, sin esperar la vuelta.
  useEffect(() => {
    const recheck = () => void checkLiveStatus();
    window.addEventListener(PERMISSIONS_CHANGED, recheck);
    return () => window.removeEventListener(PERMISSIONS_CHANGED, recheck);
  }, [checkLiveStatus]);

  // Re-chequeo cuando llega la hora de inicio o de fin del evento, con azar para que no salgan todos juntos.
  useEffect(() => {
    if (!liveEvent) return;
    const now = Date.now();
    const startMs = parseEventRealDate(liveEvent.date).getTime();
    const endMs = liveEvent.endDate
      ? parseEventRealDate(liveEvent.endDate).getTime()
      : startMs + 12 * 60 * 60 * 1000;
    const boundaryDelay = () => EVENT_BOUNDARY_DELAY_MS + randomDelay(EVENT_BOUNDARY_JITTER_MS);

    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!Number.isNaN(startMs) && startMs > now) {
      timers.push(setTimeout(() => void checkLiveStatus(), startMs - now + boundaryDelay()));
    }
    if (!Number.isNaN(endMs) && endMs > now) {
      timers.push(setTimeout(() => void checkLiveStatus(), endMs - now + boundaryDelay()));
    }

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [liveEvent, checkLiveStatus]);

  const value = useMemo(
    () => ({
      liveEvent,
      isAtVenue,
      attendanceConfirmed,
      steps,
      totalSessionSteps,
      isTracking,
      countingStartMs: countingStart,
      forceStartNative,
      simulateSteps,
      refreshLiveStatus: checkLiveStatus,
    }),
    [liveEvent, isAtVenue, attendanceConfirmed, steps, totalSessionSteps, isTracking, countingStart, forceStartNative, simulateSteps, checkLiveStatus],
  );

  return (
    <DanceContext.Provider value={value}>
      {children}
    </DanceContext.Provider>
  );
}

export const useDanceContext = () => useContext(DanceContext);
