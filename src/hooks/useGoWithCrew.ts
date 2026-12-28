"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { matchApi, type PermanentCrew } from "@/services/match";
import { chatApi } from "@/services/chat";
import { eventPath } from "@/lib/eventPath";
import { appUrl } from "@/lib/share";
import { showToast } from "@/lib/toast";
import { generateUUID } from "@/lib/uuid";
import type { Event } from "@/types/events";

type CrewsStatus = "idle" | "loading" | "ready" | "error";

interface GoVariables {
  event: Event;
  crew: PermanentCrew;
}

/**
 * "Voy con mi crew" del menú de mantener apretado: marca Voy (lo hace quien llama), suma el evento a la crew, manda un
 * mensaje al chat de la crew (eso es lo que avisa a sus integrantes, con el push de chat de siempre) y abre ese chat.
 */
export function useGoWithCrew() {
  const router = useRouter();
  const { user } = useAuth();
  const [crews, setCrews] = useState<PermanentCrew[]>([]);
  const [status, setStatus] = useState<CrewsStatus>("idle");
  const loadedFor = useRef<string | null>(null);

  const { mutate: fetchCrews } = useMutation(matchApi.getPermanentCrews);

  const loadCrews = useCallback(() => {
    if (!user || loadedFor.current === user.id) return;
    loadedFor.current = user.id;
    setStatus("loading");
    fetchCrews(undefined)
      .then((list) => {
        setCrews(list.filter((crew) => crew.status !== "deleted"));
        setStatus("ready");
      })
      .catch(() => {
        loadedFor.current = null;
        setStatus("error");
      });
  }, [user, fetchCrews]);

  const { mutate: announce, isLoading: isSending } = useMutation<void, GoVariables>(async ({ event, crew }) => {
    // Sumar el evento a la crew es un extra: si ya estaba o falla, igual se avisa por el chat.
    await matchApi.addCrewEvent(crew.id, event.id).catch(() => undefined);
    const chatId = crew.chatRoomId || (await matchApi.ensureSquadChat(crew.id));
    await chatApi.sendMessage(chatId, {
      type: "text",
      content: `Voy a ${event.title} 🙌 ¿Quién se suma? ${appUrl(eventPath(event))}`,
      client_message_id: generateUUID(),
      event_id: event.id,
    });
  });

  const goWithCrew = useCallback(
    async (event: Event, crew: PermanentCrew) => {
      try {
        await announce({ event, crew });
        router.push(`/chat/squad/${crew.id}`);
      } catch {
        showToast(`No pudimos avisarle a ${crew.name}. Probá de nuevo.`);
      }
    },
    [announce, router],
  );

  return { crews, status, loadCrews, goWithCrew, isSending };
}
