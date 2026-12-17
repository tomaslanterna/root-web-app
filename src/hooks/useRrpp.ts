"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { claimRrppReferral, getEventRrppRanking, getRrppPanel } from "@/services/rrpp";
import {
  captureReferral,
  isActiveReferral,
  markSignupSent,
  readStoredReferral,
  signupClaim,
  writeStoredReferral,
} from "@/lib/rrppReferral";
import { usersApi } from "@/services/users";
import type { Event } from "@/types/events";
import type { RrppPanel, RrppRanking } from "@/types/rrpp";

/**
 * Guarda el `?rp=` de la URL (gana el primero, 7 días) y, con la sesión iniciada, le avisa una vez al backend por
 * si la cuenta es nueva (el backend la cuenta solo si se creó hace menos de 24 h). Lo monta `RrppReferralSync`.
 */
export function useRrppReferralCapture() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const rp = searchParams.get("rp");
  const { user, isLoading } = useAuth();
  const { mutate: claim } = useMutation(claimRrppReferral);

  useEffect(() => {
    if (!rp) return;
    const stored = readStoredReferral();
    const next = captureReferral(stored, rp, pathname, Date.now());
    if (next !== stored) writeStoredReferral(next);
  }, [rp, pathname]);

  const userId = user?.id;
  const username = user?.username;
  useEffect(() => {
    if (isLoading || !userId) return;
    const stored = readStoredReferral();
    const request = signupClaim(stored, userId, username, Date.now());
    if (!stored || !request) return;
    void claim(request)
      .then(() => {
        const latest = readStoredReferral();
        if (latest && latest.rp === stored.rp) writeStoredReferral(markSignupSent(latest, userId));
      })
      .catch(() => undefined);
  }, [rp, isLoading, userId, username, claim]);
}

/**
 * Después de marcar "voy": si la persona entró por el link de un RRPP en los últimos 7 días, se lo cuenta. Nunca
 * falla hacia afuera (el "voy" ya se guardó).
 */
export function useReportGoingReferral() {
  const { mutate } = useMutation(claimRrppReferral);
  return useCallback(
    (eventId: string) => {
      const stored = readStoredReferral();
      if (!isActiveReferral(stored, Date.now())) return;
      void mutate({ rp: stored.rp, eventId }).catch(() => undefined);
    },
    [mutate],
  );
}

/** Panel del RRPP (`GET /v1/rrpp/me`). */
export function useRrppPanel(enabled: boolean) {
  const [panel, setPanel] = useState<RrppPanel | null>(null);
  const { mutate, isLoading, error } = useMutation(getRrppPanel, { onSuccess: setPanel });
  const reload = useCallback(() => mutate(undefined).catch(() => undefined), [mutate]);
  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);
  return { panel, isLoading: isLoading && !panel, isRefreshing: isLoading && Boolean(panel), error, reload };
}

/** Ranking de RRPP de un evento; se pide recién cuando hay un evento elegido. */
export function useEventRrppRanking(eventId: string | null) {
  const [rankings, setRankings] = useState<Record<string, RrppRanking>>({});
  const { mutate, isLoading, error } = useMutation(getEventRrppRanking, {
    onSuccess: (ranking, id) => setRankings((current) => ({ ...current, [id]: ranking })),
  });
  useEffect(() => {
    if (eventId) void mutate(eventId).catch(() => undefined);
  }, [eventId, mutate]);
  return { ranking: eventId ? rankings[eventId] ?? null : null, isLoading, error };
}

/** Las fechas con "voy" del RRPP, para la imagen de su perfil. Se piden recién al abrir la hoja de compartir. */
export function useRrppProfileEvents(username: string | null | undefined, enabled: boolean) {
  const [events, setEvents] = useState<Event[] | null>(null);
  const { mutate } = useMutation((name: string) => usersApi.getUserEvents(name) as Promise<Event[] | null>, {
    onSuccess: (list) => setEvents(Array.isArray(list) ? list : []),
  });
  useEffect(() => {
    if (enabled && username && events === null) void mutate(username).catch(() => setEvents([]));
  }, [enabled, username, events, mutate]);
  /** Espera la lista (si se está pidiendo) para armar la imagen con las fechas. */
  const load = useCallback(async (): Promise<Event[]> => {
    if (events) return events;
    if (!username) return [];
    try {
      const list = await mutate(username);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }, [events, username, mutate]);
  return { events, load };
}
