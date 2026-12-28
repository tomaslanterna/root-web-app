"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { apiErrorStatus } from "@/lib/apiErrors";
import { loadChatEvent, readChatEvent } from "@/lib/chatEventCache";
import { eventsApi } from "@/services/events";
import type { Event } from "@/types/events";

/**
 * El evento de una tarjeta del chat, por id o slug: `undefined` mientras carga y `null` si no se encontró (o falló el
 * pedido), para mostrar el link como siempre.
 */
export function useChatEvent(idOrSlug: string): Event | null | undefined {
  const { user } = useAuth();
  const key = `${user?.id ?? ""}:${idOrSlug.toLowerCase()}`;
  const [loaded, setLoaded] = useState<{ key: string; event: Event | null | undefined }>(() => ({ key, event: readChatEvent<Event>(key) }));
  const { mutate } = useMutation((id: string) =>
    // 400: el backend no reconoce lo que venía en el link.
    loadChatEvent(key, () => eventsApi.getEventById(id), (error) => [400, 404].includes(apiErrorStatus(error) ?? 0)),
  );

  useEffect(() => {
    let active = true;
    mutate(idOrSlug).then(
      (event) => active && setLoaded({ key, event }),
      () => active && setLoaded({ key, event: null }),
    );
    return () => {
      active = false;
    };
  }, [key, idOrSlug, mutate]);

  return loaded.key === key ? loaded.event : undefined;
}
