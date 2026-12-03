"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { chatApi, connectChatSocket, type ChatRealtimeEvent } from "@/services/chat";
import { randomDelay } from "@/lib/backoff";

/**
 * Después de una reconexión cada suscriptor (matches, chat abierto, bandeja) se entera del `ready` con su propia espera
 * de 0–3 s: si el servidor se reinició, miles de clientes no piden todo en el mismo segundo. El primer `ready` llega
 * sin espera.
 */
const RECONNECT_REFETCH_JITTER_MS = 3_000;

type Listener = (event: ChatRealtimeEvent) => void;
const ChatRealtimeContext = createContext<{
  subscribe: (listener: Listener) => () => void;
  state: "connecting" | "connected" | "disconnected";
} | null>(null);

export function ChatRealtimeProvider({ children }: { children: ReactNode }) {
  const { token, user, logout } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<"connecting" | "connected" | "disconnected">("disconnected");
  const listeners = useRef(new Set<Listener>());
  const logoutRef = useRef(logout);
  useEffect(() => { logoutRef.current = logout; }, [logout]);
  const { mutate: acknowledge } = useMutation(({ chatId, ids }: { chatId: string; ids: string[] }) => chatApi.acknowledge(chatId, ids));
  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => { listeners.current.delete(listener); };
  }, []);
  useEffect(() => {
    if (!token || !userId) return;
    const staggered = new Set<ReturnType<typeof setTimeout>>();
    const disconnect = connectChatSocket(token, (event) => {
      if (event.type === "message.created" && event.message.sender_id !== userId) {
        void acknowledge({ chatId: event.chat_id, ids: [event.message.id] }).catch(() => undefined);
      }
      for (const listener of listeners.current) {
        if (event.type !== "ready" || !event.reconnect) { listener(event); continue; }
        const timer = setTimeout(() => {
          staggered.delete(timer);
          if (listeners.current.has(listener)) listener(event);
        }, randomDelay(RECONNECT_REFETCH_JITTER_MS));
        staggered.add(timer);
      }
    }, setState, () => { void logoutRef.current().catch(() => undefined); });
    return () => {
      staggered.forEach(clearTimeout);
      disconnect();
    };
  }, [token, userId, acknowledge]);
  const visibleState = token ? state : "disconnected";
  const value = useMemo(() => ({ subscribe, state: visibleState }), [subscribe, visibleState]);
  return <ChatRealtimeContext.Provider value={value}>{children}</ChatRealtimeContext.Provider>;
}

export function useChatRealtime() {
  const value = useContext(ChatRealtimeContext);
  if (!value) throw new Error("useChatRealtime requires ChatRealtimeProvider");
  return value;
}
