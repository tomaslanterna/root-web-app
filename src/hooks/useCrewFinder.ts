"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useMutation } from "@/hooks/useMutation";
import { crewFinderApi } from "@/services/crewFinder";
import { watchAppVisibility, isDocumentHidden } from "@/lib/appVisibility";
import { PERMISSIONS_CHANGED } from "@/lib/nativePermissions";
import { useAuth } from "@/context/AuthContext";
import { AUTO_SHARE_CHANGED } from "@/hooks/useCrewFinderAutoShare";
import { rememberAutoShare, rememberAutoShareAll } from "@/lib/crewFinderAutoShare";
import {
  TREND_SAMPLES,
  UWB_FRESH_MS,
  describeSuspension,
  distanceTrend,
  finderReading,
  smoothAngle,
  type DistanceSample,
  type FinderFix,
  type FinderReading,
  type UwbDiagnostics,
  type UwbReading,
  shouldResetStalledUwb,
  UWB_ARROW_FRESH_MS,
  distanceMeters,
  gpsUncertainty,
  type UwbArrow,
  freshestToken,
  nearbyPayload,
  NEARBY_SEEN_TTL_MS,
  DIRECT_TOKEN_TTL_MS,
  type TimedToken,
  cameraStalled,
  formatConnectionLog,
  pickUwbPeers,
  type ConnectionEvent,
  UWB_PREWARM_KEEP_M,
  UWB_CUT_MS,
  UWB_CUTS_KEPT,
  formatCompass,
  formatUwbCut,
  suspendedRecovery,
  type UwbCut,
} from "@/lib/crewFinder";
import {
  RootFinder,
  checkFinderBluetooth,
  checkFinderCamera,
  finderCapabilities,
  requestFinderBluetooth,
  requestFinderCamera,
  requestCompassPermission,
  rootFinderAvailable,
  startFinderNearby,
  stopFinderNearby,
  watchHeading,
  type CameraPermission,
  type FinderBluetooth,
  type RootFinderCapabilities,
  type RootFinderNearbyStateEvent,
} from "@/lib/rootFinder";
import { NativePedometer } from "@/hooks/usePedometer";
import type { CrewFinderMember, CrewFinderState } from "@/types/crewFinder";

/**
 * "Buscar a la crew" en la fiesta (`/crews/[id]/find`). Ver `src/lib/crewFinder.ts`.
 *
 * Con la pantalla abierta y en primer plano: GPS continuo, brújula, un PUT cada FINDER_POLL_MS que manda tu ubicación y
 * tus tokens UWB y trae los de la crew (una sola request), y una sesión de Nearby Interaction por amigo que también
 * tenga la pantalla abierta. En segundo plano no se manda nada (iOS además suspende UWB).
 */

/** Una request cada 4 s por persona con la pantalla abierta (solo crews, máximo 10 personas). */
export const FINDER_POLL_MS = 4000;
/** Una lectura nueva mucho peor que una de hace menos de esto no la pisa. */
const FIX_MAX_AGE_MS = 30_000;
/**
 * Hasta cuánto se sigue mandando la última lectura, con su hora real (el backend acepta 10 min y el error del GPS crece
 * con la edad). Antes era 30 s: con el teléfono quieto adentro iOS casi no manda lecturas nuevas y la crew lo veía como
 * "Comparte, sin señal de GPS todavía" para siempre (iPhone 11 de Mathi, 18/12).
 */
const FIX_SEND_MAX_AGE_MS = 9 * 60_000;
/**
 * Si la última lectura tiene más que esto, se pide una puntual para tener una de ahora (teléfono quieto). Cada 5 s
 * (Mathi, 18/12): es GPS del teléfono, no suma pedidos al backend (el PUT sigue cada 4 s).
 */
const FIX_REFRESH_AFTER_MS = 5000;
const FIX_REFRESH_EVERY_MS = 5000;
const CONSENT_KEY = "root.crewFinder.consent";
const PING_COOLDOWN_MS = 3 * 60_000;
/**
 * Mientras buscás a alguien y UWB todavía no conectó, el PUT va cada 1,5 s (el intercambio de tokens necesita dos o
 * tres idas y vueltas). Solo el primer minuto después de elegir a quién buscar: una persona, una crew, un rato.
 */
const FINDER_FAST_POLL_MS = 1500;
const FINDER_FAST_WINDOW_MS = 60_000;
/** Una sesión con cámara que falla dos veces seguidas se reintenta sin cámara (distancia exacta, sin flecha). */
const CAMERA_MAX_FAILURES = 2;
/**
 * Sesión UWB "corriendo", con los dos tokens, pero sin ninguna lectura: iOS no avisa nada si los tokens no coinciden o
 * si la cámara (ARKit) no arranca. Pasado este tiempo sin lecturas se rearma sola: primero sin cámara, después con
 * sesión y token nuevos (dic 2026: a menos de 1 m, "running" y "última lectura: nunca").
 */
const UWB_STALL_MS = 15_000;
/**
 * "suspended" con la app abierta: iOS no la retoma sola (visto en un iPhone 15, dic 2026). Pasado esto se vuelve a
 * correr con el mismo token si ese par ya midió, o se rearma si nunca midió (`suspendedRecovery`).
 */
const UWB_SUSPENDED_RESET_MS = 6_000;
/**
 * Pausada por iOS apenas arranca (`systemSuspended`): se deja quieta hasta este tiempo para ver si iOS la retoma sola
 * (`sessionSuspensionEnded`). Antes se rearmaba cada 30 s y, si iOS tardaba más, nunca llegaba a retomarla (17/12,
 * iPhone 15 con iOS 27.2.1, también después de reiniciarlo).
 */
const UWB_SYSTEM_PAUSE_WAIT_MS = 120_000;
/**
 * Cuando alguien te manda su token por primera vez (te está buscando), el PUT va cada 1,5 s este rato para mandarle el
 * tuyo y que conecten antes (antes, del lado del buscado, iba cada 4 s).
 */
const FINDER_FAST_INCOMING_MS = 20_000;
/** La flecha del nativo (20 por segundo) se pasa a React como mucho cada tanto: el dibujo la lee directo (`liveArrow`). */
const ARROW_STATE_MS = 150;
/** "Visto por Bluetooth" se pasa a React como mucho cada tanto (el nativo avisa cada 15 s y con cada token). */
const NEARBY_STATE_MS = 5000;
/** Cuántos eventos del plugin se guardan por amigo para el diagnóstico. */
const UWB_HISTORY = 6;
/** Pasos de la conexión que se guardan por amigo para el diagnóstico ("Conexión"). */
const CONNECTION_LOG = 10;
/**
 * Conexión anticipada sin ninguna lectura: se rearma más despacio que la de quien buscás (puede estar fuera de alcance,
 * y cada rearmado le cambia el token al otro).
 */
const UWB_PREWARM_STALL_MS = 45_000;
/**
 * Al cerrar Localizar, la sesión hacia esa persona sigue con la cámara este rato: prenderla o apagarla obliga a iOS a
 * reiniciar la sesión, así que si la volvés a abrir enseguida no hay que esperar que conecte de nuevo.
 */
const CAMERA_LINGER_MS = 30_000;
/**
 * Si el otro cerró la pantalla (peerEnded) con un par que ya medía, se pide el estado en el acto y unos segundos
 * rápido, para que su token nuevo llegue apenas vuelva. Como mucho una vez por minuto por persona.
 */
const PEER_ENDED_FAST_EVERY_MS = 60_000;
/** Al volver a primer plano, cuánto se le da a iOS para retomar solo una sesión que ya medía antes de correrla root. */
const UWB_RESUME_AFTER_VISIBLE_MS = 1500;

/** Distancia por GPS menos su error, o null si alguno de los dos no tiene ubicación. */
function gpsMinDistance(me: FinderFix | null, member: CrewFinderMember, nowMs: number): number | null {
  if (!me || !member.location) return null;
  const friend = {
    lat: member.location.lat,
    lng: member.location.lng,
    accuracy: member.location.accuracy,
    at: Date.parse(member.location.at),
  };
  return distanceMeters(me, friend) - gpsUncertainty(me, friend, nowMs);
}
/** Si el plugin nativo no responde, no trabar el ciclo: se reintenta en el próximo pedido. */
const NATIVE_CALL_TIMEOUT_MS = 5000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no respondió")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export type LocationPermission = "unknown" | "granted" | "denied";

function readConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Si en este teléfono ya se aceptó compartir la ubicación con la crew (para entrar directo desde la home). */
export function hasFinderConsent(): boolean {
  return readConsent();
}

function writeConsent(value: boolean) {
  try {
    if (value) localStorage.setItem(CONSENT_KEY, "1");
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    // modo privado
  }
}

function localStore(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Permiso de ubicación "Cuando se usa la app" (nunca "Siempre"). En la web lo pide el navegador al leer el GPS. */
async function ensureLocationPermission(): Promise<LocationPermission> {
  if (!Capacitor.isNativePlatform()) return "unknown";
  try {
    let status = (await Geolocation.checkPermissions()).location;
    if (status !== "granted") status = (await Geolocation.requestPermissions({ permissions: ["location"] })).location;
    window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
    return status === "granted" ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

interface MyFix extends FinderFix {
  at: number;
}

export interface CrewFinderView {
  state: CrewFinderState | null;
  loading: boolean;
  error: boolean;
  /** Compartiendo y buscando (aceptó compartir en este teléfono). */
  active: boolean;
  start: () => Promise<void>;
  stopSharing: () => Promise<void>;
  isStopping: boolean;
  /** "Compartir en las fiestas" activado en esta crew. */
  autoShare: boolean;
  /** Lo activa (pide el permiso de ubicación) o lo apaga (deja de compartir en el acto). */
  setAutoShare: (enabled: boolean) => Promise<void>;
  isSavingAutoShare: boolean;
  locationPermission: LocationPermission;
  myFix: MyFix | null;
  heading: number | null;
  capabilities: RootFinderCapabilities | null;
  /** Lectura combinada (UWB o GPS) por amigo. */
  readingFor: (member: CrewFinderMember) => FinderReading;
  /**
   * La flecha del nativo hacia ese amigo (grados, positivo a la derecha) si llegó hace menos de UWB_ARROW_FRESH_MS: gira
   * con el giroscopio 20 veces por segundo. Para leer en cada cuadro del dibujo, sin re-render. null en builds viejos.
   */
  liveArrow: (userId: string) => number | null;
  /**
   * La última lectura UWB con ese amigo (distancia y cuándo llegó), aunque ya no esté fresca: Localizar la sostiene si
   * se corta la señal en vez de volver enseguida al GPS.
   */
  lastUwb: (userId: string) => { distance: number; at: number } | null;
  uwbStatus: (userId: string) => "off" | "waiting" | "running" | "denied";
  convergence: (userId: string) => string[] | null;
  /** UWB: "above"/"below" si está en otro nivel (lectura fresca). */
  uwbVertical: (userId: string) => string | null;
  /** UWB con distancia y sin dirección: si te estás acercando o alejando. */
  trend: (userId: string) => "closer" | "farther" | "steady" | null;
  /** Estado de cada paso de la conexión UWB con ese amigo (para el diagnóstico en pantalla). */
  uwbDiagnostics: (member: CrewFinderMember) => UwbDiagnostics;
  ping: (userId: string) => Promise<void>;
  pingedRecently: (userId: string) => boolean;
  now: number;
  /** Cuándo respondió el backend por última vez (epoch ms). */
  lastSyncAt: number | null;
  /** Este iPhone necesita la cámara para la flecha y no tiene el permiso. */
  cameraNeeded: boolean;
  cameraPermission: CameraPermission | null;
  /** Pide el permiso (diálogo del sistema) o abre Ajustes si se negó. */
  requestCamera: () => Promise<void>;
  /** iOS negó "Dispositivos cercanos" (UWB): solo se activa en Ajustes. */
  uwbDenied: boolean;
  /** Bluetooth de este iPhone con UWB (null mientras no se sabe o si no aplica): apagado, iOS no deja usar UWB. */
  bluetooth: FinderBluetooth | null;
  /** Pide el permiso de Bluetooth si falta y, si está apagado, muestra el aviso de iOS para prenderlo. */
  requestBluetooth: () => Promise<void>;
  /** iOS suspende alguna sesión UWB apenas arranca (por ejemplo, con el Bluetooth apagado). */
  uwbPaused: boolean;
  /** Vuelve a arrancar el GPS después de dar el permiso de ubicación desde la hoja de permisos. */
  retryLocation: () => void;
}

export function useCrewFinder(crewId: string, targetId: string | null): CrewFinderView {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<CrewFinderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(false);
  const [locationPermission, setLocationPermission] = useState<LocationPermission>("unknown");
  const [myFix, setMyFix] = useState<MyFix | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  /** El último rumbo y cuándo llegó, para el diagnóstico (sin sumar dependencias que cambian a cada rato). */
  const headingRef = useRef<number | null>(null);
  const headingAtRef = useRef<number | null>(null);
  const [capabilities, setCapabilities] = useState<RootFinderCapabilities | null>(null);
  /** iPhone 14 y posteriores: la dirección hacia otro iPhone necesita la cámara. null hasta consultarlo. */
  const [cameraPermission, setCameraPermission] = useState<CameraPermission | null>(null);
  const [uwb, setUwb] = useState<Record<string, UwbReading>>({});
  /**
   * Flechas del nativo (giroscopio): el ref tiene la última (para el dibujo), el estado una cada ARROW_STATE_MS, y
   * siempre la última de una tanda (antes, la que caía dentro de los 150 ms se perdía y React se quedaba con una
   * anterior hasta la próxima).
   */
  const arrowsRef = useRef<Map<string, UwbArrow>>(new Map());
  const [arrows, setArrows] = useState<Record<string, UwbArrow>>({});
  const arrowStateAtRef = useRef(0);
  const arrowStateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [nativeStates, setNativeStates] = useState<Record<string, string>>({});
  const [convergences, setConvergences] = useState<Record<string, string[] | null>>({});
  const [uwbDenied, setUwbDenied] = useState(false);
  const [bluetooth, setBluetooth] = useState<FinderBluetooth | null>(null);
  // Sube cuando se da el permiso de ubicación desde la hoja: el GPS se vuelve a armar.
  const [locationEpoch, setLocationEpoch] = useState(0);
  const retryLocation = useCallback(() => {
    setLocationPermission("unknown");
    setLocationEpoch((n) => n + 1);
  }, []);
  const [pings, setPings] = useState<Record<string, number>>({});
  /** Cuándo respondió el backend por última vez (para "actualizado hace N s" abajo del radar). */
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [preparedPeers, setPreparedPeers] = useState<Record<string, boolean>>({});
  const [startedPeers, setStartedPeers] = useState<Record<string, boolean>>({});
  const [nativeErrors, setNativeErrors] = useState<Record<string, string>>({});
  /** Sesiones con cámara que fallaron, por amigo: después de CAMERA_MAX_FAILURES se sigue sin cámara (solo distancia). */
  const cameraFailuresRef = useRef<Map<string, number>>(new Map());
  /** Cuándo falló la última sesión con cámara, por amigo: la próxima va sin ella hasta que UWB mida. */
  const cameraFailedAtRef = useRef<Map<string, number>>(new Map());
  const [cameraDisabled, setCameraDisabled] = useState<Record<string, boolean>>({});
  /**
   * Una sesión con cámara falló (iOS la invalidó o corrió sin ninguna lectura): la siguiente arranca sin cámara y la
   * suma recién cuando UWB mida (así se sabe si era la cámara o la distancia). A la segunda, sigue sin ella.
   */
  const noteCameraFailure = useCallback((peerId: string) => {
    const failures = (cameraFailuresRef.current.get(peerId) ?? 0) + 1;
    cameraFailuresRef.current.set(peerId, failures);
    cameraFailedAtRef.current.set(peerId, Date.now());
    if (failures >= CAMERA_MAX_FAILURES) setCameraDisabled((prev) => ({ ...prev, [peerId]: true }));
  }, []);
  const [samples, setSamples] = useState<Record<string, DistanceSample[]>>({});
  const [now, setNow] = useState(() => Date.now());

  const myFixRef = useRef<MyFix | null>(null);
  /**
   * Bluetooth directo (dic 2026): los tokens UWB también llegan por Bluetooth, sin pasar por el backend. Vale el más
   * nuevo de los dos caminos (`freshestToken`): `serverTokensRef` guarda cuándo llegó cada valor del backend.
   */
  const directTokensRef = useRef<Map<string, TimedToken>>(new Map());
  const serverTokensRef = useRef<Map<string, TimedToken>>(new Map());
  /** Cuándo se vio por última vez a cada amigo por Bluetooth (tiene root abierto y está cerca). */
  const nearbySeenRef = useRef<Map<string, number>>(new Map());
  const [nearbySeen, setNearbySeen] = useState<Record<string, number>>({});
  /** Cuándo llegó el último token por Bluetooth de cada amigo (para el diagnóstico). */
  const [directTokenAt, setDirectTokenAt] = useState<Record<string, number>>({});
  const [nearbyLink, setNearbyLink] = useState<{
    started: boolean;
    reason?: string;
    state?: RootFinderNearbyStateEvent;
  } | null>(null);
  const stateRef = useRef<CrewFinderState | null>(null);
  const syncUwbRef = useRef<((next: CrewFinderState) => Promise<void>) | null>(null);
  const tokensRef = useRef<Map<string, string>>(new Map());
  const startedRef = useRef<Map<string, string>>(new Map());
  const preparingRef = useRef<Set<string>>(new Set());
  const pollRef = useRef<(() => void) | null>(null);
  const fastUntilRef = useRef(0);
  /** Con quién se está tratando de conectar rápido (PUT cada 1,5 s): a quien buscás y quien te empezó a buscar. */
  const fastPeersRef = useRef<Set<string>>(new Set());
  const lastUwbAtRef = useRef<Map<string, number>>(new Map());
  /** Última distancia UWB de cada amigo (manda sobre el GPS para decidir con quién seguir, ver `pickUwbPeers`). */
  const lastUwbDistanceRef = useRef<Map<string, number>>(new Map());
  /** Cuándo volvió root a primer plano (una sesión suspendida en segundo plano se retoma enseguida al volver). */
  const visibleAtRef = useRef(0);
  /** Cuándo se arrancó (o rearmó) la sesión de cada amigo, para detectar las que corren sin lecturas. */
  const startedAtRef = useRef<Map<string, number>>(new Map());
  const [uwbResets, setUwbResets] = useState<Record<string, number>>({});
  /** Veces seguidas que iOS suspendió la sesión apenas arrancó: es el sistema, no la señal. */
  const quickSuspendsRef = useRef<Map<string, number>>(new Map());
  const lastRunningAtRef = useRef<Map<string, number>>(new Map());
  const [systemSuspended, setSystemSuspended] = useState<Record<string, boolean>>({});
  /** Desde cuándo está "suspended" cada sesión (se borra al volver a correr). */
  const suspendedAtRef = useRef<Map<string, number>>(new Map());
  /** Últimos eventos del plugin por amigo, para el diagnóstico ("running", "suspended"…). */
  const [uwbHistory, setUwbHistory] = useState<Record<string, { state: string; at: number }[]>>({});
  /**
   * Desde cuándo valen los tokens de cada par (se armó la sesión o llegó un token nuevo del otro). Si midió desde
   * entonces, los tokens andan y no hace falta rearmar todo (ver `shouldResetStalledUwb`, `cameraStalled`).
   */
  const pairBornAtRef = useRef<Map<string, number>>(new Map());
  /** Con quién hay sesión por la conexión anticipada (cerca y con root abierto, sin haber abierto Localizar). */
  const prewarmRef = useRef<Set<string>>(new Set());
  /**
   * Con quién UWB ya midió en esta visita: no se suelta (`pinned` en `pickUwbPeers`). Se borra al salir de la pantalla
   * o si iOS invalida la sesión.
   */
  const measuredRef = useRef<Set<string>>(new Set());
  /** Última vez que un peerEnded de un par que medía pidió el estado en el acto (ver PEER_ENDED_FAST_EVERY_MS). */
  const peerEndedFastAtRef = useRef<Map<string, number>>(new Map());
  /** A quién se dejó de buscar y hasta cuándo su sesión sigue con la cámara (CAMERA_LINGER_MS). */
  const cameraLingerRef = useRef<{ peerId: string; until: number } | null>(null);
  /**
   * Cortes de la señal (diagnóstico "Cortes"): la última lectura de cada par mientras la sesión es de root, lo que pasó
   * desde entonces y los últimos cortes terminados.
   */
  const cutBaseRef = useRef<Map<string, number>>(new Map());
  const openCutRef = useRef<Map<string, Omit<UwbCut, "at" | "durationMs">>>(new Map());
  const [cuts, setCuts] = useState<Record<string, UwbCut[]>>({});
  const cutEvent = useCallback((peerId: string, kind: "ios" | "root", label: string) => {
    if (!cutBaseRef.current.has(peerId)) return;
    const open = openCutRef.current.get(peerId) ?? { ios: [], root: [], hidden: false };
    open[kind] = [...open[kind], label].slice(-6);
    if (isDocumentHidden()) open.hidden = true;
    openCutRef.current.set(peerId, open);
  }, []);
  /** La sesión con ese par deja de ser de root (liberada o invalidada): lo que siga no es un corte. */
  const forgetCut = useCallback((peerId: string) => {
    cutBaseRef.current.delete(peerId);
    openCutRef.current.delete(peerId);
  }, []);
  /** El token propio que ya llegó al backend, por amigo (para anotar "tu token enviado" una vez). */
  const tokenSentRef = useRef<Map<string, string>>(new Map());
  /** Si ya se anotó la primera distancia y la primera dirección desde que se abrió Localizar (o se armó la sesión). */
  const firstsRef = useRef<Map<string, { distance: boolean; direction: boolean }>>(new Map());
  /** Los pasos de la conexión con cada amigo y cuándo, para ver dónde se va el tiempo (Mathi, 18/12). */
  const [connLog, setConnLog] = useState<Record<string, ConnectionEvent[]>>({});
  const logConn = useCallback((peerId: string, label: string, restart = false) => {
    const event = { label, at: Date.now() };
    setConnLog((prev) => {
      const list = restart ? [] : prev[peerId] ?? [];
      if (!restart && list.length && list[list.length - 1].label === label) return prev;
      return { ...prev, [peerId]: [...list, event].slice(-CONNECTION_LOG) };
    });
  }, []);

  const { mutate: shareMutate } = useMutation(
    (input: Parameters<typeof crewFinderApi.share>[1]) => crewFinderApi.share(crewId, input),
  );
  const { mutate: stopMutate, isLoading: isStopping } = useMutation(() => crewFinderApi.stop(crewId));
  const { mutate: pingMutate } = useMutation((peerId: string) => crewFinderApi.ping(crewId, peerId));
  const { mutate: autoShareMutate, isLoading: isSavingAutoShare } = useMutation((enabled: boolean) =>
    crewFinderApi.setAutoShare(crewId, enabled),
  );
  const { mutate: globalAutoShareMutate } = useMutation(crewFinderApi.setGlobalAutoShare);

  // Estado inicial sin compartir: quién de la crew está compartiendo.
  useEffect(() => {
    let cancelled = false;
    crewFinderApi
      .getState(crewId)
      .then((next) => {
        if (cancelled) return;
        setState(next);
        setError(false);
        if (typeof next.autoShare === "boolean") rememberAutoShare(localStore(), userId, crewId, next.autoShare);
        // Si ya aceptaste en este teléfono (o tenés "compartir en las fiestas"), entra directo al radar: no se vuelve a
        // preguntar cada vez (Mathi, dic 2026). "Dejar de compartir" borra la aceptación.
        if (next.autoShare || readConsent()) setActive(true);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [crewId, userId]);

  useEffect(() => {
    void finderCapabilities().then(setCapabilities);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  /**
   * Un solo sí (Mathi, dic 2026): aceptar acá también deja que todas tus crews te encuentren en las fiestas, sin
   * volver a preguntar. Con un backend sin el endpoint (405/404) queda como antes, solo esta crew en esta visita.
   */
  const enableEverywhere = useCallback(async () => {
    try {
      const enabled = await globalAutoShareMutate(true);
      rememberAutoShareAll(localStore(), userId, enabled);
      window.dispatchEvent(new Event(AUTO_SHARE_CHANGED));
    } catch {
      // backend viejo o sin red: no molesta
    }
  }, [globalAutoShareMutate, userId]);

  const start = useCallback(async () => {
    // Un toque: el permiso de brújula de Safari y el de ubicación ("Cuando se usa la app", nunca "Siempre").
    void requestCompassPermission();
    const permission = await ensureLocationPermission();
    if (permission !== "unknown") setLocationPermission(permission);
    writeConsent(true);
    setActive(true);
    if (permission !== "denied") void enableEverywhere();
  }, [enableEverywhere]);

  const setAutoShare = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        const permission = await ensureLocationPermission();
        if (permission !== "unknown") setLocationPermission(permission);
      }
      const next = await autoShareMutate(enabled);
      setState(next);
      rememberAutoShare(localStore(), userId, crewId, enabled);
      window.dispatchEvent(new Event(AUTO_SHARE_CHANGED));
      // Prenderlo es el mismo sí para todas las crews; apagarlo saca solo esta.
      if (enabled) void enableEverywhere();
    },
    [autoShareMutate, crewId, enableEverywhere, userId],
  );

  const stopSharing = useCallback(async () => {
    const wasAuto = !!state?.autoShare;
    setActive(false);
    writeConsent(false);
    if (rootFinderAvailable()) void RootFinder.stopAll().catch(() => undefined);
    tokensRef.current.clear();
    startedRef.current.clear();
    setUwb({});
    try {
      // "Dejar de compartir" también apaga "compartir en las fiestas": si no, se volvería a compartir al abrir la app.
      if (wasAuto) {
        await autoShareMutate(false);
        rememberAutoShare(localStore(), userId, crewId, false);
      } else {
        await stopMutate(undefined);
      }
      setState((prev) =>
        prev
          ? { ...prev, sharing: false, autoShare: false, members: prev.members.map((m) => ({ ...m, location: null, uwbToken: null })) }
          : prev,
      );
    } catch {
      // Si falló, igual deja de mandarse: el backend la oculta sola a los 30 min.
    }
  }, [autoShareMutate, crewId, state?.autoShare, stopMutate, userId]);

  // GPS continuo mientras está activo.
  useEffect(() => {
    if (!active) return;
    let watchId: string | null = null;
    let disposed = false;
    const accept = (position: { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number }) => {
      const fix: MyFix = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        at: position.timestamp || Date.now(),
      };
      const prev = myFixRef.current;
      // Una lectura más vieja o mucho peor que la que ya hay no la pisa (la rápida puede llegar después de la precisa).
      if (prev && (fix.at < prev.at || (fix.accuracy > prev.accuracy * 2 && fix.at - prev.at < FIX_MAX_AGE_MS))) return;
      myFixRef.current = fix;
      setMyFix(fix);
      // La primera ubicación sale en el momento, sin esperar al próximo envío (hasta 4 s).
      if (!prev) pollRef.current?.();
    };
    // Arranque rápido: el GPS preciso puede tardar 10–20 s en dar la primera lectura (más con mucha gente o edificios
    // alrededor). Mientras, la última ubicación que ya tiene el teléfono (wifi/antenas, hasta 2 min) ubica a la crew
    // enseguida; el radar usa su precisión, así que no promete más de lo que sabe.
    void Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 5000, maximumAge: 120_000 })
      .then((position) => {
        if (!disposed && position) {
          setLocationPermission("granted");
          accept(position);
        }
      })
      .catch(() => undefined);
    void Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 20_000, maximumAge: 3000 }, (position, err) => {
      if (disposed) return;
      if (err || !position) {
        if (err && /denied|permission/i.test(String((err as { message?: string }).message ?? err))) setLocationPermission("denied");
        return;
      }
      setLocationPermission("granted");
      accept(position);
    })
      .then((id) => {
        if (disposed) void Geolocation.clearWatch({ id });
        else watchId = id;
      })
      .catch(() => setLocationPermission("denied"));
    // Con el teléfono quieto iOS casi no llama a watchPosition: cada 5 s, si la última lectura es vieja, se pide una
    // puntual para que la crew vea una ubicación de ahora.
    let refreshing = false;
    const refresh = setInterval(() => {
      const last = myFixRef.current;
      if (disposed || refreshing || isDocumentHidden() || (last && Date.now() - last.at < FIX_REFRESH_AFTER_MS)) return;
      refreshing = true;
      void Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 })
        .then((position) => {
          if (!disposed && position) accept(position);
        })
        .catch(() => undefined)
        .finally(() => {
          refreshing = false;
        });
    }, FIX_REFRESH_EVERY_MS);
    return () => {
      disposed = true;
      clearInterval(refresh);
      if (watchId) void Geolocation.clearWatch({ id: watchId });
    };
  }, [active, locationEpoch]);

  // Brújula.
  useEffect(() => {
    if (!active) return;
    let last: number | null = null;
    return watchHeading((next) => {
      headingAtRef.current = Date.now();
      last = smoothAngle(last, next, 0.35);
      const value = ((last % 360) + 360) % 360;
      headingRef.current = value;
      setHeading(value);
    });
  }, [active]);

  // Eventos del plugin UWB.
  useEffect(() => {
    if (!active || !rootFinderAvailable()) return;
    const tokens = tokensRef.current;
    const started = startedRef.current;
    const preparing = preparingRef.current;
    const arrowMap = arrowsRef.current;
    const handles: Promise<{ remove: () => Promise<void> }>[] = [
      RootFinder.addListener("finderUpdate", (e) => {
        const at = Date.now();
        lastUwbAtRef.current.set(e.peerId, at);
        if (typeof e.distance === "number" && Number.isFinite(e.distance)) lastUwbDistanceRef.current.set(e.peerId, e.distance);
        measuredRef.current.add(e.peerId);
        // Volvió la señal después de un corte: se anota para el diagnóstico ("Cortes").
        const base = cutBaseRef.current.get(e.peerId);
        if (base !== undefined && at - base > UWB_CUT_MS) {
          const open = openCutRef.current.get(e.peerId) ?? { ios: [], root: [], hidden: false };
          const cut: UwbCut = { at: base, durationMs: at - base, ...open };
          setCuts((prev) => ({ ...prev, [e.peerId]: [cut, ...(prev[e.peerId] ?? [])].slice(0, UWB_CUTS_KEPT) }));
        }
        cutBaseRef.current.set(e.peerId, at);
        openCutRef.current.set(e.peerId, { ios: [], root: [], hidden: false });
        if (quickSuspendsRef.current.get(e.peerId)) {
          quickSuspendsRef.current.delete(e.peerId);
          setSystemSuspended((prev) => ({ ...prev, [e.peerId]: false }));
        }
        setUwb((prev) => ({ ...prev, [e.peerId]: { ...e, at } }));
        const firsts = firstsRef.current.get(e.peerId) ?? { distance: false, direction: false };
        if (!firsts.distance && typeof e.distance === "number" && Number.isFinite(e.distance)) {
          firsts.distance = true;
          logConn(e.peerId, `distancia (${e.distance.toFixed(1).replace(".", ",")} m)`);
        }
        if (!firsts.direction && (typeof e.azimuth === "number" || typeof e.horizontalAngle === "number")) {
          firsts.direction = true;
          logConn(e.peerId, "dirección");
        }
        firstsRef.current.set(e.peerId, firsts);
        if (typeof e.distance === "number" && Number.isFinite(e.distance)) {
          const sample = { distance: e.distance, at };
          setSamples((prev) => ({ ...prev, [e.peerId]: [...(prev[e.peerId] ?? []), sample].slice(-TREND_SAMPLES) }));
        }
      }),
      RootFinder.addListener("finderState", (e) => {
        setNativeStates((prev) => ({ ...prev, [e.peerId]: e.state }));
        if (e.state === "suspended") {
          if (!suspendedAtRef.current.has(e.peerId)) suspendedAtRef.current.set(e.peerId, Date.now());
          // Suspendida en el mismo instante en que arrancó, con la app abierta: lo hace iOS, no la distancia. Rearmarla
          // no sirve (17/12: el iPhone 15 se suspendía cada vez, con "Redes y conexiones inalámbricas" activado).
          if (Date.now() - (lastRunningAtRef.current.get(e.peerId) ?? 0) < 1500) {
            const count = (quickSuspendsRef.current.get(e.peerId) ?? 0) + 1;
            quickSuspendsRef.current.set(e.peerId, count);
            if (count >= 2) setSystemSuspended((prev) => ({ ...prev, [e.peerId]: true }));
          }
        } else suspendedAtRef.current.delete(e.peerId);
        if (e.state === "running") lastRunningAtRef.current.set(e.peerId, Date.now());
        // Si la página estaba visible y con foco cuando iOS la suspendió (sirve también con builds sin el dato nativo):
        // sin foco, hay algo del sistema encima de root.
        const suspension =
          e.state === "suspended"
            ? describeSuspension({ ...e, pageVisible: !isDocumentHidden(), pageFocused: document.hasFocus() })
            : null;
        const label =
          e.state === "invalidated" && e.reason
            ? `invalidated (${e.reason})`
            : suspension
              ? `suspended (${suspension})`
              : e.state === "running" && typeof e.resumeAttempt === "number"
                ? `reintento ${e.resumeAttempt}`
                : e.state === "running" && e.cameraAssistance === undefined
                  ? "retomada por iOS"
                  : `${e.state}${e.cameraAssistance ? " + cámara" : ""}${e.edm === "trying" || e.edm === "works" ? " + EDM" : e.edm === "paused" ? " sin EDM (prueba)" : ""}`;
        setUwbHistory((prev) => ({
          ...prev,
          [e.peerId]: [...(prev[e.peerId] ?? []), { state: label, at: Date.now() }].slice(-UWB_HISTORY),
        }));
        if (e.state !== "running" || e.cameraAssistance === undefined) {
          // Los reintentos del nativo los hace root; "retomada por iOS" y los avisos de iOS, el sistema.
          if (e.state === "running" && typeof e.resumeAttempt === "number") cutEvent(e.peerId, "root", `reintento ${e.resumeAttempt} (nativo)`);
          else cutEvent(e.peerId, "ios", e.state === "running" ? "retomada por iOS" : e.state === "suspended" ? "suspended" : e.state);
        }
        if (e.state === "invalidated") {
          setNativeErrors((prev) => ({ ...prev, [e.peerId]: e.message || e.reason || "error" }));
          setPreparedPeers((prev) => ({ ...prev, [e.peerId]: false }));
        }
        if (e.state === "running") setNativeErrors((prev) => ({ ...prev, [e.peerId]: "" }));
        if (e.state === "peerEnded" || e.state === "invalidated") setStartedPeers((prev) => ({ ...prev, [e.peerId]: false }));
        if (e.state === "invalidated" && startedRef.current.get(e.peerId)?.endsWith("|1")) {
          // Falló con la cámara (ARKit): ver noteCameraFailure.
          noteCameraFailure(e.peerId);
        }
        if (e.state === "peerEnded" || e.state === "invalidated") {
          // El token de cualquiera de los dos ya no sirve: se arma una sesión nueva con el próximo pedido.
          startedRef.current.delete(e.peerId);
          if (e.state === "invalidated") {
            tokensRef.current.delete(e.peerId);
            measuredRef.current.delete(e.peerId);
            forgetCut(e.peerId);
          }
        }
        // El otro cerró la pantalla con un par que medía: su token nuevo tiene que llegar apenas vuelva. Se pide el
        // estado ya y unos segundos rápido (el mismo mecanismo que cuando te empiezan a buscar), una vez por minuto.
        if (e.state === "peerEnded" && measuredRef.current.has(e.peerId)) {
          const nowMs = Date.now();
          if (nowMs - (peerEndedFastAtRef.current.get(e.peerId) ?? 0) >= PEER_ENDED_FAST_EVERY_MS) {
            peerEndedFastAtRef.current.set(e.peerId, nowMs);
            fastPeersRef.current.add(e.peerId);
            fastUntilRef.current = Math.max(fastUntilRef.current, nowMs + FINDER_FAST_INCOMING_MS);
            pollRef.current?.();
          }
        }
        if (e.state === "invalidated" && e.reason === "permission") setUwbDenied(true);
        // Se reintenta enseguida (sesión y token nuevos), sin esperar al próximo ciclo.
        if (e.state === "invalidated" && e.reason !== "permission") setTimeout(() => pollRef.current?.(), 500);
      }),
      RootFinder.addListener("finderArrow", (e) => {
        if (!Number.isFinite(e.angle)) return;
        const at = Date.now();
        arrowsRef.current.set(e.peerId, { angle: e.angle, at });
        if (arrowStateTimerRef.current) return;
        const flush = () => {
          arrowStateTimerRef.current = null;
          arrowStateAtRef.current = Date.now();
          setArrows(Object.fromEntries(arrowsRef.current));
        };
        const wait = ARROW_STATE_MS - (at - arrowStateAtRef.current);
        if (wait <= 0) flush();
        else arrowStateTimerRef.current = setTimeout(flush, wait);
      }),
      RootFinder.addListener("finderConvergence", (e) => {
        setConvergences((prev) => ({ ...prev, [e.peerId]: e.converged ? null : e.reasons }));
      }),
      // Bluetooth directo: alguien de la crew con root abierto al alcance, y los tokens que llegan sin el backend.
      RootFinder.addListener("finderNearby", (e) => {
        const at = Date.now();
        const before = nearbySeenRef.current.get(e.peerId) ?? 0;
        nearbySeenRef.current.set(e.peerId, at);
        if (at - before >= NEARBY_STATE_MS) setNearbySeen(Object.fromEntries(nearbySeenRef.current));
        // Es a quien buscás y todavía no hay sesión: se arma ya, así el nativo le pasa el token por Bluetooth.
        const current = stateRef.current;
        if (current && e.peerId === targetIdRef.current && !tokensRef.current.has(e.peerId)) {
          void syncUwbRef.current?.(current);
        }
      }),
      RootFinder.addListener("finderDirectToken", (e) => {
        if (!e.token) return;
        const at = Date.now();
        if (directTokensRef.current.get(e.peerId)?.token !== e.token) logConn(e.peerId, "su token por Bluetooth");
        directTokensRef.current.set(e.peerId, { token: e.token, at });
        nearbySeenRef.current.set(e.peerId, at);
        setNearbySeen(Object.fromEntries(nearbySeenRef.current));
        setDirectTokenAt((prev) => ({ ...prev, [e.peerId]: at }));
        const current = stateRef.current;
        if (current) void syncUwbRef.current?.(current);
      }),
      RootFinder.addListener("finderNearbyState", (e) => {
        setNearbyLink((prev) => ({ started: prev?.started ?? true, reason: prev?.reason, state: e }));
      }),
    ];
    const directTokens = directTokensRef.current;
    const nearbySeenMap = nearbySeenRef.current;
    const measured = measuredRef.current;
    const cutBase = cutBaseRef.current;
    const openCuts = openCutRef.current;
    // Si root pasa a segundo plano durante un corte, se anota ("página oculta"): iOS suspende UWB en segundo plano.
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const stopHiddenWatch = watchAppVisibility((visible) => {
      clearTimeout(resumeTimer);
      if (!visible) {
        for (const [peerId, open] of openCuts) openCuts.set(peerId, { ...open, hidden: true });
        return;
      }
      // Al volver a primer plano iOS debería retomar sola las sesiones que suspendió; si en un momento no lo hizo, las
      // que ya medían se vuelven a correr con el mismo token (ver `suspendedRecovery`), sin esperar al próximo pedido.
      visibleAtRef.current = Date.now();
      resumeTimer = setTimeout(() => {
        const current = stateRef.current;
        if (current) void syncUwbRef.current?.(current);
      }, UWB_RESUME_AFTER_VISIBLE_MS + 100);
    });
    return () => {
      clearTimeout(resumeTimer);
      stopHiddenWatch();
      // Al salir de la pantalla se sueltan todos: la próxima visita arranca de cero.
      measured.clear();
      cutBase.clear();
      openCuts.clear();
      for (const handle of handles) void handle.then((h) => h.remove());
      arrowMap.clear();
      if (arrowStateTimerRef.current) clearTimeout(arrowStateTimerRef.current);
      arrowStateTimerRef.current = null;
      directTokens.clear();
      nearbySeenMap.clear();
      // También apaga el Bluetooth directo.
      void RootFinder.stopAll().catch(() => undefined);
      tokens.clear();
      started.clear();
      preparing.clear();
    };
  }, [active, cutEvent, forgetCut, logConn, noteCameraFailure]);

  const targetIdRef = useRef(targetId);
  /** El último `searching` que llegó al backend ("" = nadie). */
  const searchingSentRef = useRef("");
  useEffect(() => {
    // Al cerrar Localizar (o cambiar de persona), la sesión hacia quien buscabas sigue un rato con la cámara.
    const previous = targetIdRef.current;
    if (previous && previous !== targetId) cameraLingerRef.current = { peerId: previous, until: Date.now() + CAMERA_LINGER_MS };
    targetIdRef.current = targetId;
    fastPeersRef.current.clear();
    if (targetId) fastPeersRef.current.add(targetId);
    fastUntilRef.current = targetId ? Date.now() + FINDER_FAST_WINDOW_MS : 0;
    // El PUT inmediato lo manda el efecto de más abajo, después de armar la sesión (así ya lleva tu token).
  }, [targetId]);

  const cameraForDirection = !!capabilities?.cameraAssistance && !capabilities.direction;

  // Solo se consulta (nunca pide): al abrir y al volver de Ajustes.
  useEffect(() => {
    if (!active || !cameraForDirection) return;
    let alive = true;
    const check = () => void checkFinderCamera().then((value) => alive && setCameraPermission(value));
    check();
    const stop = watchAppVisibility((visible) => {
      if (visible) check();
    });
    return () => {
      alive = false;
      stop();
    };
  }, [active, cameraForDirection]);

  // Bluetooth (solo iPhone con UWB): apagado, iOS suspende toda sesión UWB apenas arranca, sin decir por qué (17/12,
  // iPhone 15). Solo se consulta (nunca pide): al abrir, al volver a la app y cuando el plugin avisa que cambió.
  const uwbCapable = !!capabilities?.supported;
  useEffect(() => {
    if (!active || !uwbCapable || !rootFinderAvailable()) return;
    let alive = true;
    const check = () => void checkFinderBluetooth().then((value) => alive && setBluetooth(value));
    check();
    const stop = watchAppVisibility((visible) => {
      if (visible) check();
    });
    window.addEventListener(PERMISSIONS_CHANGED, check);
    const handle = RootFinder.addListener("finderBluetooth", (e) => {
      if (alive) setBluetooth(e.bluetooth);
    });
    return () => {
      alive = false;
      stop();
      window.removeEventListener(PERMISSIONS_CHANGED, check);
      void handle.then((h) => h.remove()).catch(() => undefined);
    };
  }, [active, uwbCapable]);

  // Al prender el Bluetooth, las sesiones que iOS pausaba se rearman ya, sin esperar los 2 minutos de "Esperando a iOS".
  const prevBluetoothRef = useRef<FinderBluetooth | null>(null);
  useEffect(() => {
    const prev = prevBluetoothRef.current;
    prevBluetoothRef.current = bluetooth;
    if (bluetooth !== "on" || prev === null || prev === "on") return;
    // Si iOS no la retoma solo (sessionSuspensionEnded), el próximo ciclo la rearma: ya lleva más de
    // UWB_SUSPENDED_RESET_MS suspendida y deja de contar como pausa del sistema.
    quickSuspendsRef.current.clear();
    setSystemSuspended({});
  }, [bluetooth]);

  const requestBluetooth = useCallback(async () => {
    setBluetooth(await requestFinderBluetooth());
  }, []);

  /**
   * Botón de la hoja de cámara: si todavía no se respondió, muestra el diálogo del sistema; si se negó, abre los
   * Ajustes de root. Con el permiso, la sesión hacia el amigo se vuelve a armar con la cámara.
   */
  const requestCamera = useCallback(async () => {
    if (cameraPermission === "denied") {
      await NativePedometer.openAppSettings().catch(() => undefined);
      return;
    }
    const value = await requestFinderCamera();
    setCameraPermission(value);
    if (value === "granted") {
      cameraFailuresRef.current.clear();
      cameraFailedAtRef.current.clear();
      setCameraDisabled({});
      pollRef.current?.();
    }
  }, [cameraPermission]);

  const wantsCamera = useCallback(
    (peerId: string) =>
      cameraForDirection &&
      // "unknown": build sin el método de permiso; se intenta como antes.
      (cameraPermission === "granted" || cameraPermission === "unknown") &&
      (peerId === targetId ||
        // Recién cerraste Localizar hacia esta persona: la cámara sigue un rato (CAMERA_LINGER_MS) por si la reabrís.
        (targetId === null &&
          cameraLingerRef.current?.peerId === peerId &&
          Date.now() < cameraLingerRef.current.until)) &&
      !cameraDisabled[peerId] &&
      // Con cámara desde que arranca y sin sacarla: prenderla o apagarla obliga a iOS a reiniciar la sesión. Antes
      // arrancaba sin cámara, la sumaba con la primera lectura y la sacaba tras 10 s sin lecturas: con una señal que
      // iba y venía quedaba en un ida y vuelta que tardaba en conectar y perdía la señal (Mathi, 18/12). Solo después
      // de una falla con cámara se espera a que UWB mida sin ella (noteCameraFailure).
      (lastUwbAtRef.current.get(peerId) ?? 0) >= (cameraFailedAtRef.current.get(peerId) ?? 0),
    [cameraForDirection, cameraPermission, targetId, cameraDisabled],
  );

  /** Suspendida por iOS apenas arrancó (dos veces seguidas) y todavía dentro de la espera para que la retome sola. */
  const waitingForIos = useCallback((peerId: string, nowMs: number) => {
    const suspendedAt = suspendedAtRef.current.get(peerId);
    return (
      (quickSuspendsRef.current.get(peerId) ?? 0) >= 2 &&
      suspendedAt !== undefined &&
      nowMs - suspendedAt < UWB_SYSTEM_PAUSE_WAIT_MS
    );
  }, []);

  /**
   * Los integrantes con lo que llegó por Bluetooth: el token más nuevo de los dos caminos y `live` también si está al
   * alcance del Bluetooth (con datos caídos el backend puede decir que no tiene root abierto).
   */
  const withNearby = useCallback((list: CrewFinderMember[], nowMs: number): CrewFinderMember[] => {
    return list.map((m) => {
      // Un token del backend que todavía no se anotó (syncUwb no corrió, por ejemplo sin UWB) cuenta como recién llegado.
      const tracked = serverTokensRef.current.get(m.userId);
      const server = m.uwbToken ? (tracked?.token === m.uwbToken ? tracked : { token: m.uwbToken, at: nowMs }) : null;
      const token = freshestToken(server, directTokensRef.current.get(m.userId) ?? null, nowMs);
      const near = nowMs - (nearbySeenRef.current.get(m.userId) ?? 0) <= NEARBY_SEEN_TTL_MS;
      // Con el teléfono bloqueado (reachable): la app de iOS sigue armando sesiones UWB en segundo plano, así que
      // cuenta como abierta para UWB. `lockedOnly` lo marca para la ficha ("con el teléfono bloqueado").
      const locked = !m.live && !near && !!m.reachable;
      if (token === m.uwbToken && (m.live || !near) && !locked) return m;
      return { ...m, uwbToken: token, live: m.live || near || locked, lockedOnly: locked };
    });
  }, []);

  /** Anota cuándo llegó cada token nuevo del backend (para compararlo con los que llegan por Bluetooth). */
  const trackServerTokens = useCallback(
    (list: CrewFinderMember[], nowMs: number) => {
      for (const m of list) {
        if (!m.uwbToken) serverTokensRef.current.delete(m.userId);
        else if (serverTokensRef.current.get(m.userId)?.token !== m.uwbToken) {
          serverTokensRef.current.set(m.userId, { token: m.uwbToken, at: nowMs });
          logConn(m.userId, "llegó su token");
        }
      }
    },
    [logConn],
  );

  /** Arma o corre las sesiones UWB según lo que dijo el backend (y lo que llegó por Bluetooth). */
  const syncUwb = useCallback(
    async (next: CrewFinderState) => {
      if (!capabilities?.supported || uwbDenied || !rootFinderAvailable() || !next.sharing) return;
      // Sesiones que corren sin ninguna lectura: se rearman (ver UWB_STALL_MS).
      const nowMs = Date.now();
      trackServerTokens(next.members, nowMs);
      const members = withNearby(next.members, nowMs);
      const me = myFixRef.current;
      const resetNow = new Set<string>();
      for (const [peerId, key] of Array.from(startedRef.current.entries())) {
        const since = startedAtRef.current.get(peerId) ?? nowMs;
        const lastReading = lastUwbAtRef.current.get(peerId) ?? 0;
        const suspendedAt = suspendedAtRef.current.get(peerId);
        const friend = members.find((m) => m.userId === peerId);
        const pairBornAt = pairBornAtRef.current.get(peerId);
        // La cámara frenó una sesión que ya medía: la misma sesión, con los mismos tokens, sigue sin ella.
        if (cameraStalled({ camera: key.endsWith("|1"), startedAt: since, lastReadingAt: lastReading, pairBornAt, nowMs })) {
          noteCameraFailure(peerId);
          startedRef.current.delete(peerId);
          logConn(peerId, "sin cámara (con ella no medía)");
          cutEvent(peerId, "root", "sin cámara");
          continue;
        }
        const searched = peerId === targetId || friend?.searchingYou === true;
        const stalled = shouldResetStalledUwb({
          startedAt: since,
          lastReadingAt: lastReading,
          nowMs,
          stallMs: searched ? UWB_STALL_MS : UWB_PREWARM_STALL_MS,
          gpsMinDistance: friend ? gpsMinDistance(me, friend, nowMs) : null,
          pairBornAt,
        });
        const systemPaused = (quickSuspendsRef.current.get(peerId) ?? 0) >= 2;
        // Ya midió con estos tokens: andan, y si iOS la suspende alcanza con volver a correrla.
        const measuredPair = lastReading > 0 && pairBornAt !== undefined && lastReading >= pairBornAt;
        // Suspendida en segundo plano: al volver se le da un momento a iOS y se retoma (no 6 s más).
        const fromBackground = suspendedAt !== undefined && visibleAtRef.current > suspendedAt;
        const recovery =
          suspendedAt === undefined
            ? "wait"
            : suspendedRecovery({
                suspendedForMs: nowMs - (fromBackground ? visibleAtRef.current : suspendedAt),
                waitMs: fromBackground && measuredPair ? UWB_RESUME_AFTER_VISIBLE_MS : UWB_SUSPENDED_RESET_MS,
                measured: measuredPair,
                visible: !isDocumentHidden(),
                systemPaused,
              });
        // Pausada por iOS: se espera a que la retome sola (UWB_SYSTEM_PAUSE_WAIT_MS); después se rearma cada 30 s como
        // mucho, no en cada ciclo.
        if (waitingForIos(peerId, nowMs)) continue;
        if (systemPaused && nowMs - since < 30_000) continue;
        if (recovery === "rerun") {
          // La misma sesión con el mismo token (lo que pide Apple para una sesión suspendida), sin repetir el
          // intercambio. Antes se rearmaba con tokens nuevos y un corte de segundos terminaba en conectar de cero.
          suspendedAtRef.current.set(peerId, nowMs);
          logConn(peerId, "retomada (mismo token)");
          cutEvent(peerId, "root", "retomada (mismo token)");
          await withTimeout(
            RootFinder.start({ peerId, token: key.slice(0, key.lastIndexOf("|")), cameraAssistance: key.endsWith("|1") }),
            NATIVE_CALL_TIMEOUT_MS,
          ).catch(() => undefined);
          continue;
        }
        const stuckSuspended = recovery === "rearm";
        if (!stalled && !stuckSuspended) continue;
        if (!friend?.live || !friend.uwbToken) continue;
        startedAtRef.current.set(peerId, nowMs);
        suspendedAtRef.current.delete(peerId);
        resetNow.add(peerId);
        setUwbResets((prev) => ({ ...prev, [peerId]: (prev[peerId] ?? 0) + 1 }));
        logConn(peerId, stuckSuspended ? "rearmada (suspendida)" : "rearmada (sin lecturas)");
        cutEvent(peerId, "root", "rearmada (tokens nuevos)");
        // Con cámara: la próxima va sin ella hasta que UWB mida (ver noteCameraFailure).
        if (key.endsWith("|1")) noteCameraFailure(peerId);
        // Siempre sesión y token nuevos: re-correr la misma sesión no la sacaba de "suspended". El otro la rearma al
        // recibir el token nuevo.
        startedRef.current.delete(peerId);
        tokensRef.current.delete(peerId);
        pairBornAtRef.current.delete(peerId);
        setPreparedPeers((prev) => ({ ...prev, [peerId]: false }));
        setStartedPeers((prev) => ({ ...prev, [peerId]: false }));
        await RootFinder.stop({ peerId }).catch(() => undefined);
      }
      // Con quién, en orden y con el tope de iOS (2 en el iPhone 11): el amigo que buscás, quien te busca y, antes de
      // abrir Localizar, quien tiene root abierto cerca (conexión anticipada: al abrirlo, UWB ya mide).
      const picked = pickUwbPeers({
        members: members.map((m) => ({
          userId: m.userId,
          live: m.live,
          lockedOnly: m.lockedOnly,
          uwbToken: m.uwbToken,
          searchingYou: m.searchingYou,
          gpsMinDistance: gpsMinDistance(me, m, nowMs),
          // Una vez que UWB midió no se suelta por el ruido del GPS ni porque el backend tarde en verlo abierto.
          pinned: measuredRef.current.has(m.userId),
          uwbDistance: lastUwbDistanceRef.current.get(m.userId) ?? null,
          uwbAgeMs: lastUwbAtRef.current.has(m.userId) ? nowMs - (lastUwbAtRef.current.get(m.userId) ?? 0) : null,
        })),
        targetId,
        current: new Set(tokensRef.current.keys()),
      });
      const wanted = new Set(picked);
      prewarmRef.current = new Set(
        picked.filter(
          (id) =>
            id !== targetId &&
            !measuredRef.current.has(id) &&
            members.find((m) => m.userId === id)?.searchingYou !== true,
        ),
      );
      // Primero se liberan las que sobran, así no se pasa el tope de sesiones de iOS al armar las nuevas.
      for (const peerId of Array.from(tokensRef.current.keys())) {
        if (wanted.has(peerId)) continue;
        tokensRef.current.delete(peerId);
        startedRef.current.delete(peerId);
        pairBornAtRef.current.delete(peerId);
        forgetCut(peerId);
        setPreparedPeers((prev) => ({ ...prev, [peerId]: false }));
        setStartedPeers((prev) => ({ ...prev, [peerId]: false }));
        await withTimeout(RootFinder.stop({ peerId }), NATIVE_CALL_TIMEOUT_MS).catch(() => undefined);
      }
      let prepared = false;
      for (const peerId of picked) {
        if (tokensRef.current.has(peerId) || preparingRef.current.has(peerId)) continue;
        preparingRef.current.add(peerId);
        try {
          const { token } = await withTimeout(RootFinder.prepare({ peerId }), NATIVE_CALL_TIMEOUT_MS);
          tokensRef.current.set(peerId, token);
          pairBornAtRef.current.set(peerId, Date.now());
          firstsRef.current.set(peerId, { distance: false, direction: false });
          logConn(peerId, prewarmRef.current.has(peerId) ? "tu token listo (anticipada)" : "tu token listo");
          setPreparedPeers((prev) => ({ ...prev, [peerId]: true }));
          prepared = true;
        } catch (err) {
          // Sin UWB o sin permiso: queda el GPS. Se anota para el diagnóstico y se reintenta en el próximo ciclo.
          setNativeErrors((prev) => ({ ...prev, [peerId]: `prepare: ${err instanceof Error ? err.message : "falló"}` }));
        } finally {
          preparingRef.current.delete(peerId);
        }
      }
      for (const member of members) {
        const token = member.uwbToken;
        // Llegó por Bluetooth: el otro ya recibe el tuyo por ahí, no hacen falta PUT rápidos.
        const direct = directTokensRef.current.get(member.userId);
        const viaBluetooth = !!direct && direct.token === token && Date.now() - direct.at <= DIRECT_TOKEN_TTL_MS;
        // Recién rearmada sin cámara: arranca en el próximo ciclo, cuando wantsCamera ya lo sabe.
        if (!token || !wanted.has(member.userId) || !tokensRef.current.has(member.userId) || resetNow.has(member.userId)) continue;
        // Esperando que iOS la retome: un token nuevo del otro la volvería a correr y reiniciaría la espera.
        if (waitingForIos(member.userId, Date.now())) continue;
        // Hacia quien buscás en iPhone 14+: se espera a saber si hay permiso de cámara (tarda milisegundos) para
        // arrancar directo con ella y no tener que reiniciar la sesión después.
        if (member.userId === targetId && cameraForDirection && cameraPermission === null) continue;
        const camera = wantsCamera(member.userId);
        const key = `${token}|${camera ? 1 : 0}`;
        const previous = startedRef.current.get(member.userId);
        if (previous === key) continue;
        const newToken = !previous?.startsWith(`${token}|`);
        // Un token nuevo de alguien que te busca (o rearmó): unos segundos de PUT rápidos para que le llegue el tuyo.
        // No por la conexión anticipada (nadie está buscando todavía; con un backend que no dice quién busca, si está
        // cerca se toma como anticipada): serían PUT de más en una fiesta llena.
        const searching =
          member.userId === targetId ||
          member.searchingYou === true ||
          (member.searchingYou === undefined && (gpsMinDistance(me, member, nowMs) ?? 0) > UWB_PREWARM_KEEP_M);
        if (!viaBluetooth && newToken && searching) {
          fastPeersRef.current.add(member.userId);
          fastUntilRef.current = Math.max(fastUntilRef.current, Date.now() + FINDER_FAST_INCOMING_MS);
        }
        try {
          await withTimeout(
            RootFinder.start({ peerId: member.userId, token, cameraAssistance: camera }),
            NATIVE_CALL_TIMEOUT_MS,
          );
          if (previous) cutEvent(member.userId, "root", newToken ? "token nuevo del otro" : camera ? "con cámara" : "sin cámara");
          startedRef.current.set(member.userId, key);
          startedAtRef.current.set(member.userId, Date.now());
          // Token nuevo del otro: el par vale desde ahora (con el anterior pudo haber medido, con este todavía no).
          if (newToken) pairBornAtRef.current.set(member.userId, Date.now());
          logConn(member.userId, camera ? "corriendo con cámara" : "corriendo");
          setStartedPeers((prev) => ({ ...prev, [member.userId]: true }));
        } catch (err) {
          startedRef.current.delete(member.userId);
          setNativeErrors((prev) => ({ ...prev, [member.userId]: err instanceof Error ? err.message : "no arrancó" }));
        }
      }
      // El otro necesita tu token cuanto antes: no se espera al próximo ciclo.
      if (prepared) pollRef.current?.();
    },
    [
      cameraForDirection,
      cameraPermission,
      capabilities,
      cutEvent,
      forgetCut,
      logConn,
      noteCameraFailure,
      targetId,
      trackServerTokens,
      uwbDenied,
      waitingForIos,
      wantsCamera,
      withNearby,
    ],
  );

  useEffect(() => {
    syncUwbRef.current = syncUwb;
  }, [syncUwb]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Al abrir Localizar se arma la sesión ya, con el último estado, sin esperar la respuesta del próximo PUT: así tu
  // token sale en ese mismo PUT (antes salía recién en el siguiente). Si la conexión anticipada ya la tenía midiendo,
  // queda anotado en el diagnóstico.
  useEffect(() => {
    if (!targetId) return;
    const measuring = Date.now() - (lastUwbAtRef.current.get(targetId) ?? 0) < 3000;
    firstsRef.current.set(targetId, { distance: false, direction: false });
    logConn(targetId, measuring ? "abriste Localizar (ya medía)" : "abriste Localizar", true);
    const current = stateRef.current;
    void (async () => {
      if (current) await syncUwbRef.current?.(current).catch(() => undefined);
      // También avisa a quién buscás (`searching`), aunque la sesión ya estuviera armada.
      pollRef.current?.();
    })();
  }, [logConn, targetId]);

  // Bluetooth directo: con tus claves y las de la crew (vienen en el estado), el nativo anuncia y busca a la crew y le
  // pasa los tokens sin el backend. Se vuelve a llamar solo si cambian las claves o quiénes están, o el Bluetooth.
  const nearby = useMemo(() => nearbyPayload(state), [state]);
  const nearbySignature = nearby?.signature ?? null;
  const nearbyRef = useRef(nearby);
  useEffect(() => {
    nearbyRef.current = nearby;
  }, [nearby]);
  const nearbyStartedRef = useRef(false);
  useEffect(() => {
    if (!active || !capabilities?.supported || !rootFinderAvailable()) return;
    const payload = nearbyRef.current;
    if (!nearbySignature || !payload) {
      if (nearbyStartedRef.current) {
        nearbyStartedRef.current = false;
        void stopFinderNearby();
      }
      return;
    }
    let cancelled = false;
    void startFinderNearby(payload.keys, payload.peers).then((result) => {
      if (cancelled) return;
      nearbyStartedRef.current = result.started;
      setNearbyLink((prev) => ({ started: result.started, reason: result.reason, state: prev?.state }));
    });
    return () => {
      cancelled = true;
    };
  }, [active, bluetooth, capabilities, nearbySignature]);

  // El ciclo: PUT cada FINDER_POLL_MS con la pantalla visible.
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let again = false;

    const tick = async () => {
      if (disposed || isDocumentHidden()) return;
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      clearTimeout(timer);
      const fix = myFixRef.current;
      const fresh = fix && Date.now() - fix.at <= FIX_SEND_MAX_AGE_MS ? fix : null;
      const uwbOffers = Array.from(tokensRef.current.entries()).map(([userId, token]) => ({ userId, token }));
      // A quién buscás: en cada envío mientras Localizar está abierto (el backend lo olvida a los 30 s), y "" una sola
      // vez al dejar de buscar. Así la app de esa persona, con el teléfono bloqueado, sabe que tiene que medir rápido.
      const searchingNow = targetIdRef.current ?? "";
      const sendSearching = searchingNow !== "" || searchingSentRef.current !== "";
      try {
        const next = await shareMutate({
          ...(fresh ? { lat: fresh.lat, lng: fresh.lng, accuracy: fresh.accuracy, observedAt: new Date(fresh.at).toISOString() } : {}),
          ...(uwbOffers.length ? { uwb: uwbOffers } : {}),
          ...(sendSearching ? { searching: searchingNow } : {}),
        });
        if (sendSearching) searchingSentRef.current = searchingNow;
        for (const offer of uwbOffers) {
          if (tokenSentRef.current.get(offer.userId) === offer.token) continue;
          tokenSentRef.current.set(offer.userId, offer.token);
          logConn(offer.userId, "tu token enviado");
        }
        if (disposed) return;
        setState(next);
        setLastSyncAt(Date.now());
        setError(false);
        void syncUwb(next);
      } catch {
        if (!disposed) setError(true);
      } finally {
        inFlight = false;
        if (!disposed) {
          if (again) {
            again = false;
            timer = setTimeout(() => void tick(), 300);
          } else {
            timer = setTimeout(() => void tick(), nextPollDelay());
          }
        }
      }
    };
    const nextPollDelay = () => {
      const nowMs = Date.now();
      if (nowMs > fastUntilRef.current || !rootFinderAvailable()) {
        fastPeersRef.current.clear();
        if (targetIdRef.current) fastPeersRef.current.add(targetIdRef.current);
        return FINDER_POLL_MS;
      }
      // Rápido mientras alguno de esos todavía no tiene lecturas UWB recientes.
      for (const peerId of fastPeersRef.current) {
        if (nowMs - (lastUwbAtRef.current.get(peerId) ?? 0) >= 3000) return FINDER_FAST_POLL_MS;
      }
      return FINDER_POLL_MS;
    };
    pollRef.current = () => void tick();
    void tick();
    const stopVisibility = watchAppVisibility((visible) => {
      if (visible) void tick();
      else clearTimeout(timer);
    });
    return () => {
      disposed = true;
      pollRef.current = null;
      clearTimeout(timer);
      stopVisibility();
    };
  }, [active, logConn, shareMutate, syncUwb]);

  const readingFor = useCallback(
    (member: CrewFinderMember): FinderReading => {
      const friend = member.location
        ? { lat: member.location.lat, lng: member.location.lng, accuracy: member.location.accuracy, at: Date.parse(member.location.at) }
        : null;
      return finderReading({
        me: myFix,
        friend,
        heading,
        uwb: uwb[member.userId] ?? null,
        arrow: arrows[member.userId] ?? null,
        nowMs: Math.max(now, arrows[member.userId]?.at ?? 0),
      });
    },
    [arrows, heading, myFix, now, uwb],
  );

  const liveArrow = useCallback((userId: string): number | null => {
    const arrow = arrowsRef.current.get(userId);
    return arrow && Date.now() - arrow.at <= UWB_ARROW_FRESH_MS ? arrow.angle : null;
  }, []);

  // Las vibraciones de la búsqueda (cambiar de lado, adelante, "Acá") las hace la pantalla Localizar (finderGuidance).

  /** Si UWB dice que está más arriba o más abajo (lectura fresca), para "Está más arriba que vos". */
  const uwbVertical = useCallback(
    (userId: string): string | null => {
      const reading = uwb[userId];
      return reading && now - reading.at <= UWB_FRESH_MS ? reading.vertical ?? null : null;
    },
    [now, uwb],
  );

  const uwbStatus = useCallback(
    (userId: string): "off" | "waiting" | "running" | "denied" => {
      if (uwbDenied) return "denied";
      if (!capabilities?.supported || !active) return "off";
      const reading = uwb[userId];
      if (reading && now - reading.at < 3000) return "running";
      if (tokensRef.current.has(userId) || nativeStates[userId] === "running") return "waiting";
      return "off";
    },
    [active, capabilities, nativeStates, now, uwb, uwbDenied],
  );

  const convergence = useCallback((userId: string) => convergences[userId] ?? null, [convergences]);

  const trend = useCallback((userId: string) => distanceTrend(samples[userId] ?? [], now), [now, samples]);

  /** Los últimos cortes de la señal con ese amigo, el que sigue abierto primero (diagnóstico "Cortes"). */
  const uwbCuts = useCallback(
    (userId: string): string[] => {
      const list = (cuts[userId] ?? []).map((cut) => formatUwbCut(cut, now));
      const base = cutBaseRef.current.get(userId);
      if (base !== undefined && now - base > UWB_CUT_MS) {
        const open = openCutRef.current.get(userId) ?? { ios: [], root: [], hidden: false };
        list.unshift(formatUwbCut({ at: base, durationMs: null, ...open }, now));
      }
      return list;
    },
    [cuts, now],
  );

  const lastUwb = useCallback(
    (userId: string): { distance: number; at: number } | null => {
      const reading = uwb[userId];
      if (!reading) return null;
      const distance = typeof reading.distance === "number" && Number.isFinite(reading.distance) ? reading.distance : lastUwbDistanceRef.current.get(userId);
      return typeof distance === "number" ? { distance, at: reading.at } : null;
    },
    [uwb],
  );

  const uwbDiagnostics = useCallback(
    (member: CrewFinderMember): UwbDiagnostics => {
      const reading = uwb[member.userId];
      return {
        plugin: rootFinderAvailable(),
        supported: !!capabilities?.supported,
        direction: !!capabilities?.direction,
        cameraAssistance: !!capabilities?.cameraAssistance,
        permissionDenied: uwbDenied,
        friendLive: member.live,
        myTokenSent: !!preparedPeers[member.userId],
        friendToken: !!member.uwbToken,
        started: !!startedPeers[member.userId],
        nativeState: nativeStates[member.userId] ?? null,
        lastReadingMs: reading ? Math.max(0, now - reading.at) : null,
        hasDirection: !!reading && (typeof reading.azimuth === "number" || typeof reading.horizontalAngle === "number"),
        convergence: convergences[member.userId] ?? null,
        error: nativeErrors[member.userId] || null,
        cameraDisabled: !!cameraDisabled[member.userId],
        cameraPermission,
        resets: uwbResets[member.userId] ?? 0,
        systemSuspended: !!systemSuspended[member.userId],
        waitingForIosMs: waitingForIos(member.userId, now) ? now - (suspendedAtRef.current.get(member.userId) ?? now) : undefined,
        appSessions: tokensRef.current.size,
        bluetooth,
        edm: reading?.edm ?? null,
        gyroArrow: !!arrows[member.userId] && now - arrows[member.userId].at <= 2000,
        azimuthSource: reading?.azimuthSource ?? null,
        azimuthFlipped: !!reading?.azimuthFlipped,
        history: (uwbHistory[member.userId] ?? []).map((h) => `${h.state} hace ${Math.max(0, Math.round((now - h.at) / 1000))} s`),
        nearby:
          now - (directTokenAt[member.userId] ?? 0) <= DIRECT_TOKEN_TTL_MS
            ? "token"
            : now - (nearbySeen[member.userId] ?? 0) <= NEARBY_SEEN_TTL_MS
              ? "seen"
              : nearbyLink?.started
                ? "on"
                : "off",
        nearbyReason: nearbyLink ? (nearbyLink.started ? null : nearbyLink.reason ?? null) : "keys",
        connection: formatConnectionLog(connLog[member.userId] ?? []),
        prewarmed: member.userId !== targetId && prewarmRef.current.has(member.userId),
        cuts: uwbCuts(member.userId),
        compass: formatCompass(
          headingRef.current,
          headingAtRef.current === null ? null : now - headingAtRef.current,
          rootFinderAvailable(),
        ),
      };
    },
    [
      arrows,
      connLog,
      uwbCuts,
      targetId,
      bluetooth,
      capabilities,
      cameraDisabled,
      cameraPermission,
      convergences,
      directTokenAt,
      nativeErrors,
      nativeStates,
      nearbyLink,
      nearbySeen,
      now,
      preparedPeers,
      startedPeers,
      uwb,
      uwbDenied,
      uwbResets,
      uwbHistory,
      systemSuspended,
      waitingForIos,
    ],
  );

  const ping = useCallback(
    async (userId: string) => {
      setPings((prev) => ({ ...prev, [userId]: Date.now() }));
      try {
        await pingMutate(userId);
      } catch {
        setPings((prev) => {
          const next = { ...prev };
          delete next[userId];
          return next;
        });
        throw new Error("ping failed");
      }
    },
    [pingMutate],
  );

  const uwbPaused = Object.values(systemSuspended).some(Boolean);

  // Buscás a alguien con el teléfono bloqueado: su app de iOS está dormida hasta que le llega un aviso. "X te está
  // buscando" la despierta (lleva content-available) y arma la sesión UWB en segundo plano. Una vez por persona y
  // visita, respetando el tope de avisos; sin lecturas UWB recientes nada más.
  const autoPingedRef = useRef<Set<string>>(new Set());
  const lockedTarget = targetId ? state?.members.find((m) => m.userId === targetId) : undefined;
  const targetLockedOnly = !!lockedTarget && !lockedTarget.live && !!lockedTarget.reachable;
  useEffect(() => {
    if (!targetId || !targetLockedOnly || autoPingedRef.current.has(targetId)) return;
    if (Date.now() - (lastUwbAtRef.current.get(targetId) ?? 0) < 10_000) return;
    if (Date.now() - (pings[targetId] ?? 0) < PING_COOLDOWN_MS) return;
    autoPingedRef.current.add(targetId);
    void ping(targetId).catch(() => undefined);
  }, [ping, pings, targetId, targetLockedOnly]);

  const pingedRecently = useCallback((userId: string) => now - (pings[userId] ?? 0) < PING_COOLDOWN_MS, [now, pings]);

  // La pantalla ve también lo que llegó por Bluetooth: con datos caídos, el amigo cerca sigue "con root abierto".
  const viewState = useMemo(
    () => (state ? { ...state, members: withNearby(state.members, now) } : null),
    [now, state, withNearby],
  );

  return useMemo(
    () => ({
      state: viewState,
      loading,
      error,
      active,
      start,
      stopSharing,
      isStopping,
      autoShare: !!state?.autoShare,
      setAutoShare,
      isSavingAutoShare,
      locationPermission,
      myFix,
      heading,
      capabilities,
      readingFor,
      liveArrow,
      lastUwb,
      uwbStatus,
      convergence,
      uwbVertical,
      trend,
      uwbDiagnostics,
      ping,
      pingedRecently,
      now,
      lastSyncAt,
      /** Este iPhone necesita la cámara para la flecha y todavía no tiene el permiso ("prompt" o "denied"). */
      cameraNeeded: cameraForDirection && (cameraPermission === "prompt" || cameraPermission === "denied"),
      cameraPermission,
      requestCamera,
      uwbDenied,
      bluetooth: uwbCapable ? bluetooth : null,
      requestBluetooth,
      uwbPaused,
      retryLocation,
    }),
    [viewState, state, loading, error, active, start, stopSharing, isStopping, setAutoShare, isSavingAutoShare, locationPermission, myFix, heading, capabilities, readingFor, liveArrow, lastUwb, uwbStatus, convergence, uwbVertical, trend, uwbDiagnostics, ping, pingedRecently, now, lastSyncAt, cameraForDirection, cameraPermission, requestCamera, uwbDenied, uwbCapable, bluetooth, requestBluetooth, uwbPaused, retryLocation],
  );
}
