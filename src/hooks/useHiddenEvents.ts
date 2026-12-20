"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { addHiddenEvent, hiddenEventsKey, mergeHiddenEvents, parseHiddenEvents, removeHiddenEvent } from "@/lib/eventDays";
import { readLocal, subscribeLocal, writeLocal } from "@/lib/localStore";
import { eventsApi, type EventDismissSource } from "@/services/events";

/** Cuenta + token que ya trajeron la lista del backend en esta apertura de la app (una vez por sesión). */
let syncedSession: string | null = null;

/**
 * Eventos que la persona marcó "No me interesa" en la home. Se ocultan en el acto con la copia del teléfono (por cuenta,
 * `localStorage`) y se mandan al backend (`POST /v1/events/{id}/dismiss`), que los guarda para todos sus dispositivos y
 * los usa para ordenar los destacados. Al abrir la app se suman los marcados en otros dispositivos
 * (`GET /v1/events/dismissed`). Sin sesión se ocultan solo mientras la pantalla está abierta. Si el backend falla no se
 * avisa: lo local ya alcanza para la pantalla.
 */
export function useHiddenEvents() {
  const { user, token } = useAuth();
  const key = user?.id ? hiddenEventsKey(user.id) : null;
  const raw = useSyncExternalStore(
    subscribeLocal,
    () => (key ? readLocal(key) : null),
    () => null,
  );
  const [session, setSession] = useState<ReadonlySet<string>>(() => new Set());
  const hidden = useMemo(() => new Set([...parseHiddenEvents(raw), ...session]), [raw, session]);

  const { mutate: sendDismiss } = useMutation(eventsApi.dismissEvent);
  const { mutate: sendUndo } = useMutation(eventsApi.undoDismissEvent);

  useEffect(() => {
    if (!key || !token) return;
    const sessionId = `${key}:${token}`;
    if (syncedSession === sessionId) return;
    syncedSession = sessionId;
    let cancelled = false;
    eventsApi
      .getDismissedEvents()
      .then((server) => {
        if (cancelled || server.length === 0) return;
        writeLocal(key, JSON.stringify(mergeHiddenEvents(parseHiddenEvents(readLocal(key)), server)));
      })
      .catch(() => {
        // Backend sin el endpoint o sin red: se vuelve a intentar en la próxima apertura.
        if (syncedSession === sessionId) syncedSession = null;
      });
    return () => {
      cancelled = true;
    };
  }, [key, token]);

  const hide = useCallback(
    (eventId: string, source: EventDismissSource = "menu") => {
      setSession((current) => new Set(current).add(eventId));
      if (!key) return;
      writeLocal(key, JSON.stringify(addHiddenEvent(parseHiddenEvents(readLocal(key)), eventId)));
      sendDismiss({ eventId, source }).catch(() => undefined);
    },
    [key, sendDismiss],
  );

  /** "Deshacer": vuelve a mostrarlo. */
  const unhide = useCallback(
    (eventId: string) => {
      setSession((current) => {
        const next = new Set(current);
        next.delete(eventId);
        return next;
      });
      if (!key) return;
      writeLocal(key, JSON.stringify(removeHiddenEvent(parseHiddenEvents(readLocal(key)), eventId)));
      sendUndo(eventId).catch(() => undefined);
    },
    [key, sendUndo],
  );

  return { hidden: hidden as ReadonlySet<string>, hide, unhide };
}
