"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { usersApi } from "@/services/users";
import { getPendingFollowRequestCount } from "@/services/notifications";
import {
  decrementFollowRequestCount,
  getFollowRequestCount,
  setFollowRequestCount,
  subscribeFollowRequestCount,
  type FollowRequestCount,
} from "@/lib/followRequestCount";
import type { FollowListUser } from "@/types/follows";

/** Solicitudes de seguimiento pendientes (perfil privado): listar, aceptar y rechazar. */
export function useFollowRequests() {
  const { user } = useAuth();
  const userId = user?.id;
  const [requests, setRequests] = useState<FollowListUser[]>([]);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const { mutate: load, isLoading, error } = useMutation(usersApi.getFollowRequests, {
    onSuccess: (list) => {
      setRequests(list);
      // La lista viene cortada en 200: solo por debajo de eso el largo es el total.
      if (userId && list.length < 200) setFollowRequestCount(userId, list.length);
    },
  });
  const { mutate: accept } = useMutation(usersApi.acceptFollowRequest);
  const { mutate: reject } = useMutation(usersApi.rejectFollowRequest);

  useEffect(() => {
    if (!userId) return;
    void load(undefined).catch(() => undefined);
  }, [userId, load]);

  const answer = useCallback(
    async (username: string, action: "accept" | "reject") => {
      setPending((p) => ({ ...p, [username]: true }));
      try {
        await (action === "accept" ? accept(username) : reject(username));
        setRequests((prev) => prev.filter((r) => r.username !== username));
        if (userId) decrementFollowRequestCount(userId);
      } finally {
        setPending((p) => ({ ...p, [username]: false }));
      }
    },
    [accept, reject, userId],
  );

  return {
    requests,
    isLoading,
    error,
    pending,
    retry: () => void load(undefined).catch(() => undefined),
    accept: (username: string) => answer(username, "accept"),
    reject: (username: string) => answer(username, "reject"),
  };
}

/**
 * Cuántas solicitudes esperan respuesta (contador de la fila de Ajustes). Lo pide al montar si `enabled`
 * (perfil privado). `null` mientras no se sabe o con un backend viejo que no manda el dato.
 */
export function usePendingFollowRequestCount(enabled: boolean): FollowRequestCount {
  const { user } = useAuth();
  const userId = user?.id;
  const { mutate: load } = useMutation(getPendingFollowRequestCount, {
    onSuccess: (count) => {
      if (userId) setFollowRequestCount(userId, count);
    },
  });

  useEffect(() => {
    if (!userId || !enabled) return;
    void load(undefined).catch(() => undefined);
  }, [userId, enabled, load]);

  const count = useSyncExternalStore(
    subscribeFollowRequestCount,
    () => getFollowRequestCount(userId),
    () => null,
  );
  return enabled ? count : null;
}
