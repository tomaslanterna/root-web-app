"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useDanceContext } from "@/context/DanceContext";
import { useMutation } from "@/hooks/useMutation";
import { useReportGoingReferral } from "@/hooks/useRrpp";
import { eventsApi } from "@/services/events";
import { loginHref } from "@/lib/loginDestination";
import { showToast } from "@/lib/toast";
import type { Event, RSVPResponse } from "@/types/events";

export type RsvpPatch = Pick<Event, "userRsvp" | "goingCount">;

interface RsvpVariables {
  eventId: string;
  going: boolean;
}

/**
 * "Voy" desde las tarjetas de la home: marca o desmarca al instante (optimista) y vuelve atrás si el backend falla.
 * `onPatch` actualiza el evento en la lista de quien lo usa. Sin sesión lleva a ingresar.
 */
export function useEventRsvp(onPatch: (eventId: string, patch: RsvpPatch) => void) {
  const router = useRouter();
  const { user } = useAuth();
  const { refreshLiveStatus } = useDanceContext();
  const pending = useRef(new Set<string>());
  const reportGoingReferral = useReportGoingReferral();
  const { mutate } = useMutation<RSVPResponse, RsvpVariables>(({ eventId, going }) =>
    going ? eventsApi.rsvpEvent(eventId, "going") : eventsApi.clearRsvp(eventId),
  );

  const setGoing = useCallback(
    async (event: Event, going: boolean): Promise<boolean> => {
      if (!user) {
        router.push(loginHref());
        return false;
      }
      const wasGoing = event.userRsvp === "going";
      if (wasGoing === going) return true;
      if (pending.current.has(event.id)) return false;
      pending.current.add(event.id);
      const previous: RsvpPatch = { userRsvp: event.userRsvp ?? null, goingCount: event.goingCount };
      onPatch(event.id, {
        userRsvp: going ? "going" : null,
        goingCount: Math.max(0, (event.goingCount || 0) + (going ? 1 : -1)),
      });
      try {
        const response = await mutate({ eventId: event.id, going });
        onPatch(event.id, { userRsvp: response.userRsvp || null, goingCount: response.goingCount });
        if (going && response.userRsvp === "going") reportGoingReferral(event.id);
        void refreshLiveStatus?.().catch(() => undefined);
        return true;
      } catch {
        onPatch(event.id, previous);
        showToast("No pudimos guardar tu Voy. Probá de nuevo.");
        return false;
      } finally {
        pending.current.delete(event.id);
      }
    },
    [user, router, onPatch, mutate, refreshLiveStatus, reportGoingReferral],
  );

  return { setGoing, isLoggedIn: !!user };
}
