"use client";

import React, { createContext, useCallback, useContext, useMemo, useState, useEffect } from "react";
import { DEFAULT_CURRENT_VIBE_PROFILE, type UserVibeProfile } from "@/lib/mocks";
import type { EventSquad } from "@/types/match";
import type { Event } from "@/types/events";
import { matchApi, type SwipeDirection } from "@/services/match";
import { useAuth } from "@/context/AuthContext";
import { useChatRealtime } from "@/context/ChatRealtimeContext";
import { useMutation } from "@/hooks/useMutation";

interface MatchContextType {
  vibeProfile: UserVibeProfile;
  updateVibeProfile: (updates: Partial<UserVibeProfile>) => void;
  swipedEventIds: Record<string, SwipeDirection>;
  swipeEvent: (event: Event, direction: SwipeDirection) => Promise<void>;
  resetSwipes: () => void;
  squads: EventSquad[];
  isLoadingSquads: boolean;
  squadsError: string | undefined;
  refreshSquads: () => Promise<void>;
  activeMatchedSquad: EventSquad | null;
  setActiveMatchedSquad: React.Dispatch<React.SetStateAction<EventSquad | null>>;
  matchedEvent: Event | null;
  isMatchModalOpen: boolean;
  closeMatchModal: () => void;
  isPreferencesOpen: boolean;
  setIsPreferencesOpen: (open: boolean) => void;
}

const MatchContext = createContext<MatchContextType | undefined>(undefined);
const STORAGE_KEYS = { VIBE_PROFILE: "root_vibe_profile", SWIPES: "root_event_swipes" };
const NO_SWIPES: Record<string, SwipeDirection> = {};
const NO_SQUADS: EventSquad[] = [];
/** Un `ready` del WebSocket que llega a menos de esto de una carga exitosa (o con una en curso) no vuelve a pedir. */
const READY_DEDUPE_MS = 5_000;

export function MatchProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const { subscribe } = useChatRealtime();
  const [preferences, setPreferences] = useState<UserVibeProfile>(DEFAULT_CURRENT_VIBE_PROFILE);
  const vibeProfile = useMemo(() => ({ ...preferences, userId: userId ?? "" }), [preferences, userId]);
  const [swipes, setSwipes] = useState<{ userId?: string; data: Record<string, SwipeDirection> }>({ data: {} });
  const swipedEventIds = swipes.userId === userId ? swipes.data : NO_SWIPES;
  const [snapshot, setSnapshot] = useState<{ userId: string; data: EventSquad[] }>();
  const squads = snapshot && snapshot.userId === userId ? snapshot.data : NO_SQUADS;
  const [activeMatchedSquad, setActiveMatchedSquad] = useState<EventSquad | null>(null);
  const [matchedEvent, setMatchedEvent] = useState<Event | null>(null);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const { mutate: getMatches, isLoading: isLoadingSquads, error: loadError } = useMutation(matchApi.getMatches);
  const { mutate: postSwipe, error: swipeError } = useMutation(
    ({ event, direction, profile }: { event: Event; direction: SwipeDirection; profile: UserVibeProfile }) =>
      matchApi.swipe(event.id, direction, profile),
  );
  const refreshSquads = useCallback(async () => {
    if (!userId) return;
    const data = await getMatches(undefined);
    setSnapshot({ userId, data });
  }, [getMatches, userId]);

  useEffect(() => {
    let active = true;
    // Only preferences/swipes are local. Squads and messages always come from the server.
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        // Por cuenta. La copia vieja era una sola para todo el teléfono (no decía de quién): se descarta.
        localStorage.removeItem(STORAGE_KEYS.VIBE_PROFILE);
        const savedProfile = userId ? localStorage.getItem(`${STORAGE_KEYS.VIBE_PROFILE}:${userId}`) : null;
        setPreferences(savedProfile ? JSON.parse(savedProfile) : DEFAULT_CURRENT_VIBE_PROFILE);
        const savedSwipes = userId ? localStorage.getItem(`${STORAGE_KEYS.SWIPES}:${userId}`) : null;
        setSwipes({ userId, data: savedSwipes ? JSON.parse(savedSwipes) : {} });
      } catch { /* Storage unavailable; keep defaults. */ }
      setActiveMatchedSquad(null);
      setIsMatchModalOpen(false);
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let running = false;
    let requested = false;
    let lastSuccessAt = 0;
    const synchronize = async () => {
      if (running) { requested = true; return; }
      running = true;
      try {
        do {
          requested = false;
          const data = await getMatches(undefined);
          lastSuccessAt = Date.now();
          if (active) setSnapshot({ userId, data });
        } while (active && requested);
      } catch { /* Exposed as squadsError, with a retry action. */ }
      finally { running = false; }
    };
    const unsubscribe = subscribe((event) => {
      // Al abrir, la carga inicial y el primer `ready` del WebSocket salían juntos: GET /v1/crews/matches ×2.
      if (event.type === "ready" && (running || Date.now() - lastSuccessAt < READY_DEDUPE_MS)) return;
      if (event.type === "ready" || event.type === "resync" || event.type === "chat.created") void synchronize();
    });
    const onVisible = () => { if (document.visibilityState === "visible") void synchronize(); };
    void synchronize();
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; unsubscribe(); document.removeEventListener("visibilitychange", onVisible); };
  }, [userId, subscribe, getMatches]);

  const updateVibeProfile = useCallback((updates: Partial<UserVibeProfile>) => {
    setPreferences((previous) => {
      const next = { ...previous, ...updates };
      try { if (userId) localStorage.setItem(`${STORAGE_KEYS.VIBE_PROFILE}:${userId}`, JSON.stringify(next)); } catch { /* Storage unavailable. */ }
      return next;
    });
  }, [userId]);

  const swipeEvent = useCallback(async (event: Event, direction: SwipeDirection) => {
    if (!userId) return;
    try {
      const response = await postSwipe({ event, direction, profile: vibeProfile });
      setSwipes((previous) => {
        const data = { ...(previous.userId === userId ? previous.data : {}), [event.id]: direction };
        try { localStorage.setItem(`${STORAGE_KEYS.SWIPES}:${userId}`, JSON.stringify(data)); } catch { /* Storage unavailable. */ }
        return { userId, data };
      });
      if (response.status === "matched") {
        const crew = response.crew;
        setSnapshot((previous) => ({ userId, data: [crew, ...(previous?.userId === userId ? previous.data : []).filter((s) => s.id !== crew.id)] }));
        setActiveMatchedSquad(crew);
        setMatchedEvent(event);
        setIsMatchModalOpen(true);
      }
    } catch { /* Report through squadsError; never create a local/mock match. */ }
  }, [userId, postSwipe, vibeProfile]);

  const resetSwipes = useCallback(() => {
    setSwipes({ userId, data: {} });
    try { localStorage.removeItem(`${STORAGE_KEYS.SWIPES}:${userId}`); } catch { /* Storage unavailable. */ }
  }, [userId]);
  const closeMatchModal = useCallback(() => {
    setIsMatchModalOpen(false);
    setActiveMatchedSquad(null);
    setMatchedEvent(null);
  }, []);

  const squadsError = loadError || swipeError ? "No pudimos cargar o actualizar tus crews. Intentá nuevamente." : undefined;
  // Estable entre renders: los consumidores solo se vuelven a dibujar cuando cambia algo de lo que exponen.
  // Solo la primera carga: cada vez que se vuelve a la app se piden de nuevo y no tiene que aparecer el esqueleto.
  const isFirstLoad = isLoadingSquads && snapshot?.userId !== userId;
  const value = useMemo(() => ({
    vibeProfile, updateVibeProfile, swipedEventIds, swipeEvent, resetSwipes, squads,
    isLoadingSquads: isFirstLoad, squadsError, refreshSquads, activeMatchedSquad, setActiveMatchedSquad, matchedEvent,
    isMatchModalOpen, closeMatchModal, isPreferencesOpen, setIsPreferencesOpen,
  }), [
    vibeProfile, updateVibeProfile, swipedEventIds, swipeEvent, resetSwipes, squads, isFirstLoad, squadsError,
    refreshSquads, activeMatchedSquad, matchedEvent, isMatchModalOpen, closeMatchModal, isPreferencesOpen,
  ]);

  return (
    <MatchContext.Provider value={value}>
      {children}
    </MatchContext.Provider>
  );
}
export function useMatch() {
  const context = useContext(MatchContext);
  if (!context) throw new Error("useMatch must be used within a MatchProvider");
  return context;
}
