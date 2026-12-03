"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { eventsApi } from "@/services/events";
import type { EventAttendee, PaginatedResponse } from "@/types/events";

const PAGE_SIZE = 20;

/** Personas que seguís y marcaron "Voy" en un evento, paginadas. Solo pide mientras `enabled` (sheet abierta). */
export function useFollowedAttendees(eventId: string, enabled: boolean) {
  const { user } = useAuth();
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const { mutate, isLoading, error } = useMutation<PaginatedResponse<EventAttendee>, number>(
    (offset) => eventsApi.getFollowedAttendees(eventId, { limit: PAGE_SIZE, offset }),
    {
      onSuccess: (response, offset) => {
        setAttendees((current) => (offset === 0 ? response.data : [...current, ...response.data]));
        setTotal(response.meta.total);
        setHasMore(response.meta.hasMore);
        setHasLoaded(true);
      },
      onError: () => setHasLoaded(true),
    },
  );

  useEffect(() => {
    if (enabled && user) void mutate(0).catch(() => undefined);
  }, [enabled, eventId, mutate, user]);

  const reload = useCallback(() => void mutate(0).catch(() => undefined), [mutate]);
  const loadMore = useCallback(() => void mutate(attendees.length).catch(() => undefined), [mutate, attendees.length]);

  return {
    isLoggedIn: !!user,
    attendees,
    total,
    hasMore,
    isLoading,
    isFirstLoad: !hasLoaded && isLoading,
    error,
    reload,
    loadMore,
  };
}
