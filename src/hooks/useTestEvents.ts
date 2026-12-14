"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { createTestEvent, deleteTestEvent, listTestEvents } from "@/services/testEvents";
import { PERMISSIONS_CHANGED } from "@/lib/nativePermissions";
import {
  clearTesterAccess,
  errorStatus,
  getTesterAccess,
  setTesterAccess,
  sortTestEvents,
  subscribeTesterAccess,
  testEventErrorMessage,
  testEventStatus,
  testerAccessKey,
  type TestEventStatus,
  type TestEventsAccess,
} from "@/lib/testEvents";
import type { Event } from "@/types/events";

/** Sesión actual y lo que se sabe de su acceso a eventos de prueba (compartido entre Ajustes y la página). */
function useAccessState() {
  const { user, token, isLoading: authLoading } = useAuth();
  const key = testerAccessKey(user?.id, token);
  const access = useSyncExternalStore(
    subscribeTesterAccess,
    () => getTesterAccess(key),
    () => "unknown" as TestEventsAccess,
  );

  // Sin sesión (cerró sesión o nunca entró) se olvida lo que se sabía.
  useEffect(() => {
    if (!authLoading && !key) clearTesterAccess();
  }, [authLoading, key]);

  return { key, access, authLoading };
}

/** Sesión que ya tiene un pedido de acceso en vuelo: evita el doble pedido (StrictMode, Ajustes y la página a la vez). */
let checkingKey: string | null = null;

/**
 * Para la fila de Ajustes: ¿esta cuenta es tester? Un solo `GET /v1/test-events` por sesión; la respuesta queda en
 * memoria. Con 403 la fila no aparece; con un error de red tampoco, sin avisos (se vuelve a probar al volver a Ajustes).
 */
export function useTestEventsAccess(): TestEventsAccess {
  const { key, access, authLoading } = useAccessState();
  const { mutate: check } = useMutation(listTestEvents);

  useEffect(() => {
    if (authLoading || !key || checkingKey === key || getTesterAccess(key) !== "unknown") return;
    checkingKey = key;
    void check(undefined)
      .then(() => setTesterAccess(key, "allowed"))
      .catch((error: unknown) => {
        if (errorStatus(error) === 403) setTesterAccess(key, "forbidden");
      })
      .finally(() => {
        if (checkingKey === key) checkingKey = null;
      });
  }, [authLoading, key, check]);

  return access;
}

export interface TestEventItem {
  event: Event;
  start: Date;
  /** Sin `endDate`, null (se muestra solo el inicio). */
  end: Date | null;
  status: TestEventStatus;
}

/** Cada cuánto se recalcula Próximo / En curso / Terminado con la pantalla abierta. */
const STATUS_TICK_MS = 30_000;

/** Página de eventos de prueba: acceso, lista, crear y borrar. */
export function useTestEvents() {
  const { key, access, authLoading } = useAccessState();
  const [events, setEvents] = useState<Event[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), STATUS_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const markForbidden = useCallback(
    (error: unknown) => {
      if (key && errorStatus(error) === 403) setTesterAccess(key, "forbidden");
    },
    [key],
  );

  const { mutate: load, isLoading, error: loadError } = useMutation(listTestEvents, {
    onSuccess: (list) => {
      setEvents(list);
      setHasLoaded(true);
      if (key) setTesterAccess(key, "allowed");
    },
    onError: (error) => {
      setHasLoaded(true);
      markForbidden(error);
    },
  });

  const { mutate: create, isLoading: isCreating, error: rawCreateError } = useMutation(createTestEvent, {
    onSuccess: (event) => setEvents((prev) => [event, ...prev.filter((e) => e.id !== event.id)]),
    onError: markForbidden,
  });

  const { mutate: remove, error: rawDeleteError } = useMutation(deleteTestEvent, {
    onSuccess: (_data, id) => setEvents((prev) => prev.filter((e) => e.id !== id)),
    onError: (error, id) => {
      // 404: ya no existe (otro tester lo borró). Se saca de la lista igual.
      if (errorStatus(error) === 404) setEvents((prev) => prev.filter((e) => e.id !== id));
      markForbidden(error);
    },
  });

  useEffect(() => {
    if (authLoading || !key) return;
    void load(undefined).catch(() => undefined);
  }, [authLoading, key, load]);

  const items = useMemo<TestEventItem[]>(() => {
    const timed = events.map((event) => {
      const start = parseEventRealDate(event.date);
      const end = event.endDate ? parseEventRealDate(event.endDate) : null;
      const endMs = end && !Number.isNaN(end.getTime()) ? end.getTime() : null;
      return { event, start, end: endMs === null ? null : end, startMs: start.getTime(), endMs };
    });
    return sortTestEvents(timed, now).map(({ event, start, end, startMs, endMs }) => ({
      event,
      start,
      end,
      status: testEventStatus(startMs, endMs, now),
    }));
  }, [events, now]);

  const deleteEvent = useCallback(
    async (id: string) => {
      setDeletingId(id);
      try {
        await remove(id);
      } finally {
        setDeletingId(null);
      }
    },
    [remove],
  );

  const status = errorStatus(loadError);
  return {
    /** "unknown" hasta la primera respuesta; "forbidden" con 403. */
    access,
    items,
    /** Primera carga (para el skeleton). */
    isLoading: !hasLoaded || (isLoading && events.length === 0),
    /** Falló la lista por otra cosa que un 403 (red, 5xx): se ofrece reintentar. */
    loadFailed: Boolean(loadError) && status !== 403,
    retry: () => void load(undefined).catch(() => undefined),
    create,
    isCreating,
    createError: rawCreateError ? testEventErrorMessage(rawCreateError, "No pudimos crear el evento. Probá de nuevo.") : null,
    deleteEvent,
    deletingId,
    deleteError: rawDeleteError && errorStatus(rawDeleteError) !== 404
      ? testEventErrorMessage(rawDeleteError, "No pudimos borrar el evento. Probá de nuevo.")
      : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// "Usar mi ubicación"
// ---------------------------------------------------------------------------------------------------------------

export interface PreciseFix {
  latitude: number;
  longitude: number;
  /** Metros. */
  accuracy: number | null;
}

const LOCATION_DENIED = "Sin permiso de ubicación. Activalo para root en los ajustes del teléfono o pegá las coordenadas.";
const LOCATION_UNAVAILABLE = "No pudimos leer tu ubicación. Probá de nuevo o pegá las coordenadas.";

async function readNativePosition(): Promise<PreciseFix> {
  let state: string;
  try {
    state = (await Geolocation.checkPermissions()).location;
  } catch {
    // Servicios de ubicación apagados en el teléfono.
    throw new Error("Activá la ubicación del teléfono y probá de nuevo.");
  }
  if (state !== "granted") {
    if (state === "denied") throw new Error(LOCATION_DENIED);
    // La persona tocó "Usar mi ubicación": acá sí se pide el permiso ("cuando se usa la app").
    const requested = (await Geolocation.requestPermissions({ permissions: ["location"] })).location;
    window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
    if (requested !== "granted") throw new Error(LOCATION_DENIED);
  }
  try {
    const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 });
    return { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy ?? null };
  } catch {
    throw new Error(LOCATION_UNAVAILABLE);
  }
}

function readWebPosition(): Promise<PreciseFix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Este navegador no da la ubicación. Pegá las coordenadas."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy ?? null }),
      (error) => reject(new Error(error.code === error.PERMISSION_DENIED ? LOCATION_DENIED : LOCATION_UNAVAILABLE)),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

/** Una lectura puntual de alta precisión, pedida a propósito por la persona (puede mostrar el diálogo de permiso). */
export function usePreciseLocation() {
  const { mutate, isLoading, error } = useMutation(() =>
    Capacitor.isNativePlatform() ? readNativePosition() : readWebPosition(),
  );
  return {
    locate: () => mutate(undefined),
    isLocating: isLoading,
    locationError: error ? error.message || LOCATION_UNAVAILABLE : null,
  };
}
