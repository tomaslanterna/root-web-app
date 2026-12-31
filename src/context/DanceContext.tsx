"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { debugLog } from "@/lib/debugLog";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useMutation } from "@/hooks/useMutation";
import { fetchLiveStatus, type LiveEvent, type LiveStatus } from "@/services/presence";
import { useAuth } from "@/context/AuthContext";
import { useDanceSync, parseEventRealDate } from "@/hooks/useDanceSync";
import { usePostEventCatchUp, type RereadResult } from "@/hooks/usePostEventCatchUp";
import { stopLiveActivity } from "@/lib/liveActivity";
import { randomDelay } from "@/lib/backoff";
import { isDocumentHidden, watchAppVisibility } from "@/lib/appVisibility";
import { countingWindow } from "@/lib/danceCatchUp";
import { resolveCountingStart } from "@/lib/arrivalEstimate";
import { PERMISSIONS_CHANGED, isPermissionsPromptPending } from "@/lib/nativePermissions";
import {
  armNativeEvent,
  listenNativeLiveStatus,
  loadCatchUpHint,
  noteOwnLiveStatus,
  saveCatchUpHint,
  takeNativeLiveStatus,
  type NativeAnswer,
} from "@/lib/nativeSession";
import { updateCatchUpHint, type PendingCatchUp } from "@/lib/nativeLiveStatus";
import {
  hasLeftVenue,
  loadDeparture,
  loadLastFix,
  loadVenueMemory,
  pickFix,
  saveArrival,
  saveDeparture,
  saveLastFix,
  saveVenueMemory,
  claimDanceMemory,
  stillAtVenue,
  type GeoFix,
} from "@/lib/venuePresence";
import { EVENT_DEFAULT_DURATION_MS } from "@/lib/eventEnd";
import { loadPartyPreview, savePartyPreview, type PartyPreview } from "@/lib/partyPreview";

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
/** Cada cuánto se guardan en el teléfono los pasos que muestra el banner (src/lib/partyPreview.ts). */
const PREVIEW_STEPS_SAVE_MS = 10 * 1000;

interface DanceContextProps {
  liveEvent: LiveEvent | null;
  isAtVenue: boolean;
  attendanceConfirmed: boolean;
  steps: number;
  totalSessionSteps: number;
  isTracking: boolean;
  /** Desde cuándo cuentan tus pasos en la fiesta (tu llegada, ms epoch); null sin fiesta. Lo usa la Live Activity. */
  countingStartMs: number | null;
  /**
   * Si la página ya sabe si hay fiesta en vivo para esta cuenta (live-status respondió, o no hay sesión). Hasta entonces
   * `liveEvent` es null porque todavía no se preguntó, no porque no haya fiesta: no hay que apagar la Live Activity,
   * que al abrir la app puede haber arrancado el nativo (RootNativeSession) con los pasos del sensor.
   */
  liveStatusResolved: boolean;
  /**
   * Lo último que se supo de la fiesta de hoy la vez anterior que se abrió la app (src/lib/partyPreview.ts). Es para
   * mostrar el banner sin esperar al GPS mientras `liveStatusResolved` es false: no sirve para contar pasos ni para la
   * Live Activity. Después queda solo para que los pasos que se ven no bajen.
   */
  partyPreview: PartyPreview | null;
  /** Vuelve a leer Salud para las fiestas de los últimos 30 días y guarda lo que falte (solo app nativa). */
  rereadSteps: () => Promise<RereadResult>;
  /** Lo mismo sin tocar nada, con una lista ya pedida y solo lo que toque leer. */
  catchUpPending: (items: PendingCatchUp[]) => Promise<RereadResult>;
  /** Sube cada vez que la puesta al día sumó pasos: quien los muestra vuelve a pedirlos. */
  stepsRevision: number;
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
  liveStatusResolved: false,
  partyPreview: null,
  rereadSteps: async () => ({ outcome: "failed", gained: 0 }),
  catchUpPending: async () => ({ outcome: "failed", gained: 0 }),
  stepsRevision: 0,
});

export function DanceProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [liveEvent, setLiveEvent] = useState<LiveEvent | null>(null);
  const [liveStatusResolved, setLiveStatusResolved] = useState(false);
  /** Lo que guardó esta apertura (no lo leído del teléfono): de acá sale lo que se vuelve a guardar al sumar pasos. */
  const savedPreviewRef = React.useRef<PartyPreview | null>(null);
  /** Hora de la respuesta de live-status que está puesta: una anterior que termina tarde no la pisa. */
  const appliedAtRef = React.useRef(0);
  const userIdRef = React.useRef<string | null>(null);
  const userId = user?.id ?? null;
  // En el mismo render en que se conoce la sesión (que se lee después de hidratar): el banner no espera ni un cuadro.
  const partyPreview = useMemo(() => (userId ? loadPartyPreview(userId) : null), [userId]);
  useEffect(() => {
    userIdRef.current = userId;
    savedPreviewRef.current = null;
    // Ya se sabe que no hay sesión (se cerró, venció o se borró la cuenta): no queda nada guardado de esa persona.
    if (!userId && !authLoading) savePartyPreview(null);
  }, [userId, authLoading]);
  const [isAtVenue, setIsAtVenue] = useState(false);
  const [attendanceConfirmed, setAttendanceConfirmed] = useState(false);
  const [countingStart, setCountingStart] = useState<number | null>(null);
  const { mutate: loadLiveStatus } = useMutation(fetchLiveStatus);
  const { rereadSteps, catchUpPending, stepsRevision } = usePostEventCatchUp(userId);

  const {
    startDanceSession,
    stopDanceSession,
    catchUpAndStop,
    isTracking,
    steps,
    totalSessionSteps,
    forceStartNative,
    simulateSteps,
  } = useDanceSync(user?.id ?? null);

  const checkLiveStatus = React.useCallback(async () => {
    if (!user) {
      setLiveEvent(null);
      setIsAtVenue(false);
      setAttendanceConfirmed(false);
      // La memoria de "en el lugar" no se borra acá: al abrir la app `user` puede venir null un instante. Por lo mismo,
      // la Live Activity se apaga solo si ya se sabe que no hay sesión (cerró sesión), no mientras carga.
      setLiveStatusResolved(!authLoading);
      if (!authLoading) void stopLiveActivity();
      return;
    }

    // La memoria de la fiesta guardada en el teléfono es de una sola cuenta: si es de otra, se borra antes de usarla.
    claimDanceMemory(user.id);

    try {
      // El nativo pide live-status apenas se abre la app, sin esperar a esta página (con mala señal puede no cargar):
      // si su respuesta es de hace menos de un minuto, se usa en vez de repetir el pedido (src/lib/nativeSession.ts).
      let native: NativeAnswer | null;
      // Ubicación: la fresca o, si el GPS falla (adentro del boliche, en segundo plano), la última buena reciente.
      // Ver src/lib/venuePresence.ts.
      const readGps = async (): Promise<GeoFix | null> => {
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
          const fix: GeoFix = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy ?? 0,
            at: Date.now(),
          };
          debugLog("DANCE_CONTEXT: Ubicación obtenida:", fix);
          return fix;
        } catch (geoErr) {
          console.warn("DANCE_CONTEXT: No se pudo obtener GPS, se usa la última ubicación buena si es reciente:", geoErr);
          return null;
        }
      };
      let fresh: GeoFix | null = null;
      // Si el nativo todavía espera su GPS, su respuesta puede llegar antes que la lectura de la página: se usa la
      // primera de las dos, y así no se pide live-status otra vez.
      const listening = listenNativeLiveStatus(user.id);
      try {
        native = await takeNativeLiveStatus(user.id);
        if (!native) {
          const first = await Promise.race([
            listening.answer.then((answer) => ({ answer, fix: null })),
            readGps().then((fix) => ({ answer: null, fix })),
          ]);
          native = first.answer;
          fresh = first.fix;
        }
      } finally {
        listening.stop();
      }
      if (native?.fix) fresh = { ...native.fix };
      if (fresh) saveLastFix(fresh);
      const picked = pickFix(fresh, loadLastFix(), Date.now());

      const status: LiveStatus = native
        ? native.status
        : await loadLiveStatus(picked ? { lat: picked.fix.lat, lng: picked.fix.lng } : null);
      debugLog("DANCE_CONTEXT: Respuesta live-status:", { status, deNativo: Boolean(native) });
      // Mientras tanto se cerró sesión o entró otra cuenta: esta respuesta no es de quien está usando la app.
      if (userIdRef.current !== user.id) return;
      const answeredAt = Date.now();
      if (!native) noteOwnLiveStatus(answeredAt);

      if (status?.isLive && status?.event) {
        const ev = status.event;
        const startMs = parseEventRealDate(ev.date).getTime();
        const endMs = ev.endDate
          ? parseEventRealDate(ev.endDate).getTime()
          : startMs + EVENT_DEFAULT_DURATION_MS;
        // El fin según el backend (end_date, o inicio + 7 h, igual que la app): la ventana en la que acepta una llegada.
        const backendEndMs = endMs;
        if (ev.latitude != null && ev.longitude != null) {
          // El nativo guarda la geocerca: si al abrir la app no hay red, registra tu llegada igual (y la manda después).
          armNativeEvent({
            eventId: ev.id,
            lat: ev.latitude,
            lng: ev.longitude,
            radiusMeters: ev.geofenceRadiusMeters,
            startMs,
            endMs: backendEndMs,
          });
        }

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
          appliedAtRef.current = answeredAt;
          savedPreviewRef.current = null;
          savePartyPreview(null);
          stopDanceSession();
          setLiveStatusResolved(true);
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

        // Para la próxima vez que se abra la app. En la misma fiesta los pasos ya mostrados no bajan: los del backend van
        // hasta 30 s atrás.
        const shown = savedPreviewRef.current?.event.id === ev.id ? (savedPreviewRef.current.steps ?? 0) : 0;
        savedPreviewRef.current = {
          userId: user.id,
          event: ev,
          confirmedAt: atVenue ? (confirmedNow ? now : (memory?.at ?? null)) : null,
          steps: atVenue ? Math.max(existingSteps, shown) : null,
        };
        savePartyPreview(savedPreviewRef.current);

        // La salida se anota solo con una ubicación fresca que te ponga claramente afuera (src/lib/venuePresence.ts).
        const left = hasLeftVenue({ atVenue, fix: picked?.fix ?? null, fixIsFresh: Boolean(picked?.fresh), event: ev });

        // Ya llegaste: hasta 30 días después del fin se pregunta por la puesta al día (usePostEventCatchUp).
        if (status.arrivedAt && !Number.isNaN(backendEndMs)) {
          saveCatchUpHint(
            updateCatchUpHint(loadCatchUpHint(), { userId: user.id, eventId: ev.id, endMs: backendEndMs, atVenue, left, now }),
          );
        }

        // Los pasos cuentan desde tu llegada, no desde el inicio: hasta 60 min antes de la confirmación (countFrom),
        // afinado en iOS con el historial de movimiento (src/lib/arrivalEstimate.ts). Backend viejo: desde el inicio.
        // Con la hoja de permisos del primer inicio sin responder no se toca ningún sensor: consultar el historial o el
        // podómetro saca el diálogo del sistema antes de "Continuar", y sin permiso se guardaría una llegada o una
        // puesta al día vacías. Al responderla se vuelve a chequear enseguida (PERMISSIONS_CHANGED).
        const arrivalWindow = countingWindow(startMs, status.arrivedAt, status.countFrom);
        const holdSensors = await isPermissionsPromptPending();
        const countFrom = holdSensors ? arrivalWindow.fromMs : await resolveCountingStart(ev.id, arrivalWindow);
        // Mientras se afinaba la llegada (hasta 3 s) respondió otro chequeo más nuevo, o cambió la cuenta: vale ese.
        if (userIdRef.current !== user.id || appliedAtRef.current > answeredAt) return;
        appliedAtRef.current = answeredAt;
        setLiveEvent(ev);
        setIsAtVenue(atVenue);
        setAttendanceConfirmed(Boolean(status?.attendanceConfirmed) || atVenue);
        setCountingStart(countFrom);
        setLiveStatusResolved(true);

        if (atVenue) {
          debugLog("DANCE_CONTEXT: ¡Usuario en la ubicación del evento!", { esperaPermisos: holdSensors });
          // De vuelta en el lugar: si después se va, se toma una salida nueva.
          saveDeparture(null);
          if (!holdSensors) startDanceSession(ev, existingSteps, picked ? { lat: picked.fix.lat, lng: picked.fix.lng } : undefined, countFrom);
        } else if (status.arrivedAt && (left || loadDeparture()?.eventId === ev.id)) {
          // Ya habías llegado y ahora estás afuera: una puesta al día con lo que contó el teléfono mientras la app
          // estaba frenada o cerrada, y se corta el conteo (src/lib/danceCatchUp.ts).
          void catchUpAndStop(ev, { countingStartMs: countFrom, serverSteps: status.userSteps || 0, holdSensors });
        } else {
          // Todavía no llegaste, o llegaste y no se sabe dónde estás (sin GPS): se frena el conteo sin anotar la salida.
          // Los pasos de ese rato se recuperan del sensor al confirmarte de nuevo o en la puesta al día del final.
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
        appliedAtRef.current = answeredAt;
        savedPreviewRef.current = null;
        savePartyPreview(null);
        stopDanceSession();
        setLiveStatusResolved(true);
        void stopLiveActivity();
      }
    } catch (error) {
      console.error("DANCE_CONTEXT: Error crítico chequeando estado:", error);
      // Preservar el estado anterior en caso de fallo transitorio de red/GPS
    }
  }, [user, authLoading, startDanceSession, stopDanceSession, catchUpAndStop, loadLiveStatus]);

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
      : startMs + EVENT_DEFAULT_DURATION_MS;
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

  // Los pasos que se van sumando en la fiesta se guardan como mucho cada PREVIEW_STEPS_SAVE_MS, para mostrarlos si se
  // cierra la app y se abre de nuevo.
  const stepsRef = React.useRef(0);
  const pendingSave = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    stepsRef.current = totalSessionSteps;
    if (!isAtVenue || !isTracking || pendingSave.current !== undefined) return;
    pendingSave.current = setTimeout(() => {
      pendingSave.current = undefined;
      const saved = savedPreviewRef.current;
      if (!saved || saved.steps == null || liveEventRef.current?.id !== saved.event.id || stepsRef.current <= saved.steps) return;
      savedPreviewRef.current = { ...saved, steps: stepsRef.current };
      savePartyPreview(savedPreviewRef.current);
    }, PREVIEW_STEPS_SAVE_MS);
  }, [totalSessionSteps, isAtVenue, isTracking]);
  useEffect(
    () => () => {
      clearTimeout(pendingSave.current);
      pendingSave.current = undefined;
    },
    [],
  );

  const value = useMemo(
    () => ({
      liveEvent,
      isAtVenue,
      attendanceConfirmed,
      steps,
      totalSessionSteps,
      isTracking,
      countingStartMs: countingStart,
      liveStatusResolved,
      partyPreview,
      rereadSteps,
      catchUpPending,
      stepsRevision,
      forceStartNative,
      simulateSteps,
      refreshLiveStatus: checkLiveStatus,
    }),
    [liveEvent, isAtVenue, attendanceConfirmed, steps, totalSessionSteps, isTracking, countingStart, liveStatusResolved, partyPreview, rereadSteps, catchUpPending, stepsRevision, forceStartNative, simulateSteps, checkLiveStatus],
  );

  return (
    <DanceContext.Provider value={value}>
      {children}
    </DanceContext.Provider>
  );
}

export const useDanceContext = () => useContext(DanceContext);
