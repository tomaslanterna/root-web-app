"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { addHiddenEvent, hiddenEventsKey, parseHiddenEvents, removeHiddenEvent } from "@/lib/eventDays";
import { readLocal, subscribeLocal, writeLocal } from "@/lib/localStore";

/**
 * Eventos que la persona marcó "No me interesa" en la home. El backend todavía no guarda esa señal: por ahora queda en
 * este teléfono, por cuenta (`localStorage`). Sin sesión se ocultan solo mientras la pantalla está abierta.
 */
export function useHiddenEvents() {
  const { user } = useAuth();
  const key = user?.id ? hiddenEventsKey(user.id) : null;
  const raw = useSyncExternalStore(
    subscribeLocal,
    () => (key ? readLocal(key) : null),
    () => null,
  );
  const [session, setSession] = useState<ReadonlySet<string>>(() => new Set());
  const hidden = useMemo(() => new Set([...parseHiddenEvents(raw), ...session]), [raw, session]);

  const hide = useCallback(
    (eventId: string) => {
      setSession((current) => new Set(current).add(eventId));
      if (key) writeLocal(key, JSON.stringify(addHiddenEvent(parseHiddenEvents(readLocal(key)), eventId)));
    },
    [key],
  );

  /** "Deshacer": vuelve a mostrarlo. */
  const unhide = useCallback(
    (eventId: string) => {
      setSession((current) => {
        const next = new Set(current);
        next.delete(eventId);
        return next;
      });
      if (key) writeLocal(key, JSON.stringify(removeHiddenEvent(parseHiddenEvents(readLocal(key)), eventId)));
    },
    [key],
  );

  return { hidden: hidden as ReadonlySet<string>, hide, unhide };
}
