"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { matchApi } from "@/services/match";
import { useAuth } from "@/context/AuthContext";
import { useEventCountry } from "@/hooks/useEventCountry";
import { DEFAULT_EVENT_COUNTRY, type EventCountry } from "@/lib/eventCountry";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import Link from "next/link";
import { Check, ChevronLeft, Clock3, Link2, Lock, LogOut, MessageCircle, MessageSquare, Navigation, Plus, Share2, Trash2, UserPlus } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { ErrorState } from "@/components/ui/ErrorState";
import { isNetworkError } from "@/lib/apiErrors";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { CrewMonogram } from "@/components/match/CrewMonogram";
import { cn } from "@/lib/utils";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { AddCrewMembersModal, type FriendToInvite } from "@/components/match/AddCrewMembersModal";
import { CrewDetailSkeleton } from "@/components/match/CrewDetailSkeleton";
import { CrewInviteLinkReset, shareCrewInvite } from "@/components/match/CrewInviteLink";
import {
  CIRCLE_BUTTON,
  CrewActionsSheet,
  CrewHeading,
  CrewPodium,
  CrewRankList,
  CrewRankingEmpty,
  WalletEventStack,
  useFlip,
  GeneralContextCard,
  RankingSegmented,
  type EventOption,
} from "@/components/match/CrewRanking";
import {
  countNightsWithSteps,
  formatLongEventDate,
  formatShortEventDate,
  formatSteps,
  isUpcoming,
  nightsLabel,
  pickDefaultEventId,
  previousFinishedEventId,
  rankMovements,
  sortEventsByDate,
  sortRanking,
  totalSteps,
  type CrewRankingEvent,
} from "@/lib/crewRanking";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useMutation } from "@/hooks/useMutation";
import { useTempCrewRequests } from "@/hooks/useTempCrews";
import { tempCrewsApi } from "@/services/tempCrews";
import { isDemoTempCrewId, isTempCrewsDemo, tempCrewsDemo } from "@/services/tempCrewsDemo";
import { AdmittingPill, EventMiniCard, TempCrewRequestCard, TemporalTag, freeSpots, freeSpotsLabel } from "@/components/match/TempCrewCards";
import { JoinTempCrewSheet } from "@/components/match/TempCrewSheets";

import type { TempCrewDetailExtras, TempCrewSummary } from "@/types/tempCrews";
import { eventPath } from "@/lib/eventPath";
import { appUrl, shareLink } from "@/lib/share";
import { haptic } from "@/lib/haptics";

interface LeaderboardEntry {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string;
  role?: string;
  steps: number;
}

interface CrewData {
  id: string;
  name: string;
  inviteCode?: string;
  /** Pública: aparece en Crews y cualquiera se une. Privada: solo con el link de invitación. */
  isPublic?: boolean;
  memberCount: number;
  topSteps?: number;
  totalSteps?: number;
  members?: LeaderboardEntry[];
  leaderboardAllTime: LeaderboardEntry[];
  events?: any[];
  /** "temporary": crew armada para ir a un evento puntual (ver root-backend-service/TEMP_CREWS.md). */
  type?: string;
  tempCrew?: TempCrewDetailExtras;
}

const FALLBACK_EVENT_IMAGE =
  "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?q=80&w=1200&auto=format&fit=crop";

/** Lo que usa el ranking de un evento de GET /v1/crews/{id}/events. */
interface CrewEventLike {
  id?: string;
  title?: string;
  date?: string;
  cinematicBannerUrl?: string | null;
  crewSteps?: number;
}

function toRankingEvent(ev: CrewEventLike): CrewRankingEvent {
  return {
    id: String(ev?.id ?? ""),
    start: ev?.date ? parseEventRealDate(ev.date) : new Date(NaN),
    crewSteps: typeof ev?.crewSteps === "number" ? ev.crewSteps : undefined,
  };
}

function eventImage(ev: CrewEventLike): string {
  const raw = typeof ev?.cinematicBannerUrl === "string" ? ev.cinematicBannerUrl.trim() : "";
  return raw.startsWith("http://") || raw.startsWith("https://") ? raw : FALLBACK_EVENT_IMAGE;
}

export default function CrewDetailPage() {
  const { id } = useParams<{ id: string }>();
  const goBack = useBackNavigation("/match");
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const { user } = useAuth();
  const { country } = useEventCountry();
  // Referencia fija para separar eventos próximos de finalizados.
  const [now] = useState(() => Date.now());
  const [isAddMembersOpen, setIsAddMembersOpen] = useState(false);
  const [rankingType, setRankingType] = useState<"allTime" | "event">("allTime");
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [crew, setCrew] = useState<CrewData | null>(null);
  const [eventLeaderboard, setEventLeaderboard] = useState<LeaderboardEntry[]>([]);
  /** Evento al que corresponde eventLeaderboard (para no mezclar el total de un evento con otro). */
  const [eventLeaderboardFor, setEventLeaderboardFor] = useState("");
  const [isInviteSheetOpen, setIsInviteSheetOpen] = useState(false);
  /** Rankings por evento ya pedidos (para comparar puestos con el evento anterior: ▲/▼). */
  const [leaderboardCache, setLeaderboardCache] = useState<Record<string, LeaderboardEntry[]>>({});
  const rankingRef = useRef<HTMLDivElement>(null);
  const lastFirstRef = useRef<string>("");
  /** Totales del backend (GET /rankings), calculados con el mismo criterio que el ranking. null = backend viejo. */
  const [rankingTotals, setRankingTotals] = useState<{ nights: number | null; allTime: number | null }>({ nights: null, allTime: null });
  const [isLoadingEventRanking, setIsLoadingEventRanking] = useState(false);
  const eventRankingRequest = useRef(0);
  const [crewEvents, setCrewEvents] = useState<any[]>([]);
  const [availableEvents, setAvailableEvents] = useState<any[]>([]);
  /** País de los eventos ya cargados para elegir: si cambió, se piden de nuevo. */
  const [availableCountry, setAvailableCountry] = useState<EventCountry | null>(null);
  const [isAddEventOpen, setIsAddEventOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailedOffline, setLoadFailedOffline] = useState(false);

  const enrichCrewEventsImages = useCallback(async (eventsList: any[]) => {
    return Promise.all(
      eventsList.map(async (ev) => {
        const rawUrl = typeof ev?.cinematicBannerUrl === "string" ? ev.cinematicBannerUrl.trim() : "";
        if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
          return ev;
        }
        if (!ev?.id) return ev;
        try {
          const { data: fullEvent } = await api.get(`/v1/events/${ev.id}`);
          if (fullEvent?.cinematicBannerUrl) {
            return { ...ev, cinematicBannerUrl: fullEvent.cinematicBannerUrl };
          }
        } catch {
          // Fallback to default image if event fetch fails
        }
        return ev;
      }),
    );
  }, []);

  const loadCrewData = useCallback(async () => {
    if (!id) return;
    if (isTempCrewsDemo() && isDemoTempCrewId(String(id))) {
      try {
        const demo = await tempCrewsDemo.getCrewDetail(String(id));
        setCrew(demo as CrewData);
        setCrewEvents(demo.events);
        setEventLeaderboard(demo.leaderboardAllTime);
        setSelectedEventId(demo.events[0]?.id ?? "");
        setEventLeaderboardFor(demo.events[0]?.id ?? "");
      } catch {
        setCrew(null);
      } finally {
        setIsLoading(false);
      }
      return;
    }
    try {
      const [crewRes, rankingsRes, eventsRes] = await Promise.all([
        api.get(`/v1/crews/${id}`),
        // El ranking de una crew temporal es solo para integrantes (403 para el resto): no es motivo para no mostrar
        // la crew. Sin ranking se usa la lista de integrantes del detalle.
        api.get(`/v1/crews/${id}/rankings`).catch(() => null),
        api.get(`/v1/crews/${id}/events`),
      ]);
      const crewData: CrewData = crewRes.data;
      setLoadFailedOffline(false);
      const rawEvList: any[] = eventsRes.data?.data || crewData.events || [];
      const evList = await enrichCrewEventsImages(rawEvList);
      setCrew(crewData);
      setCrewEvents(evList);
      // "Por evento" muestra solo el ranking de ese evento; nunca el general como relleno (parecía que el
      // filtro no respondía). Sin pasos en el evento, el backend manda null: lista vacía.
      // Por defecto, el último evento finalizado (si no hay, el próximo). Si el backend mandó el ranking de
      // otro evento, se pide el del elegido.
      const backendEventId: string = rankingsRes?.data?.eventId ?? "";
      const numOrNull = (v: unknown) => (typeof v === "number" ? v : null);
      setRankingTotals({
        nights: numOrNull(rankingsRes?.data?.nightsWithSteps),
        allTime: numOrNull(rankingsRes?.data?.allTimeTotalSteps),
      });
      const defaultEventId = pickDefaultEventId(evList.map(toRankingEvent), Date.now()) || backendEventId;
      setSelectedEventId(defaultEventId);
      if (defaultEventId && defaultEventId !== backendEventId) {
        try {
          const res = await api.get(`/v1/crews/${id}/rankings?eventId=${encodeURIComponent(defaultEventId)}`);
          setEventLeaderboard(res.data?.byEvent ?? []);
        } catch {
          setEventLeaderboard([]);
        }
      } else {
        setEventLeaderboard(rankingsRes?.data?.byEvent ?? []);
      }
      setEventLeaderboardFor(defaultEventId);
    } catch (err) {
      console.error("Error fetching crew data:", err);
      setLoadFailedOffline(isNetworkError(err));
      setCrew(null);
    } finally {
      setIsLoading(false);
    }
  }, [id, enrichCrewEventsImages]);

  useEffect(() => {
    setIsLoading(true);
    void loadCrewData();
  }, [loadCrewData]);

  // Si cambió el 1º del evento, un toque háptico leve.
  useEffect(() => {
    if (!eventLeaderboardFor) return;
    const first = sortRanking(eventLeaderboard).find((e) => e.steps > 0)?.userId ?? "";
    if (lastFirstRef.current && first && first !== lastFirstRef.current) haptic("light");
    lastFirstRef.current = first;
  }, [eventLeaderboard, eventLeaderboardFor]);

  // Para ▲/▼: el ranking del evento finalizado anterior al elegido (se pide una vez, en silencio).
  const previousEventId = previousFinishedEventId(crewEvents.map(toRankingEvent), selectedEventId, now);
  useEffect(() => {
    if (!id || !previousEventId || previousEventId in leaderboardCache) return;
    let cancelled = false;
    api
      .get(`/v1/crews/${id}/rankings?eventId=${encodeURIComponent(previousEventId)}`)
      .then((res) => {
        if (!cancelled) setLeaderboardCache((prev) => ({ ...prev, [previousEventId]: res.data?.byEvent ?? [] }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, previousEventId, leaderboardCache]);

  // Las fotos del podio y la lista se acomodan animadas a su nuevo puesto al cambiar de evento o de pestaña.
  useFlip(rankingRef, `${rankingType}:${rankingType === "event" ? eventLeaderboardFor : ""}`);

  const fetchEventRanking = useCallback(async (eventId: string) => {
    if (!id || !eventId) return;
    // Solo vale la última respuesta: si se tocan dos eventos seguidos, la del primero no pisa al segundo.
    const request = ++eventRankingRequest.current;
    setIsLoadingEventRanking(true);
    try {
      const res = await api.get(`/v1/crews/${id}/rankings?eventId=${encodeURIComponent(eventId)}`);
      if (request !== eventRankingRequest.current) return;
      // Sin pasos en ese evento llega null: se muestra vacío en vez de dejar el ranking del evento anterior.
      const rows: LeaderboardEntry[] = res.data?.byEvent ?? [];
      setEventLeaderboard(rows);
      setEventLeaderboardFor(eventId);
      setLeaderboardCache((prev) => ({ ...prev, [eventId]: rows }));
    } catch (err) {
      console.error("Error fetching event ranking:", err);
    } finally {
      if (request === eventRankingRequest.current) setIsLoadingEventRanking(false);
    }
  }, [id]);

  const handleSelectEventRanking = async (eventId: string) => {
    setSelectedEventId(eventId);
    setRankingType("event");
    await fetchEventRanking(eventId);
  };

  const handleAddMembers = async (friends: FriendToInvite[]) => {
    if (!id || friends.length === 0) return;

    const newEntries: LeaderboardEntry[] = friends.map((f) => ({
      userId: f.id,
      name: f.name,
      username: f.username,
      avatarUrl: f.avatarUrl,
      role: "member",
      steps: 0,
    }));

    // Optimistic update so new members appear immediately
    setCrew((prev) => {
      if (!prev) return prev;
      const existing = prev.leaderboardAllTime || prev.members || [];
      const toAdd = newEntries.filter((ne) => !existing.some((m) => m.userId === ne.userId));
      const updatedList = [...existing, ...toAdd];
      return {
        ...prev,
        memberCount: updatedList.length,
        members: updatedList,
        leaderboardAllTime: updatedList,
      };
    });

    try {
      await matchApi.addCrewMembers(
        String(id),
        friends.map((f) => f.id),
      );
    } catch (err) {
      console.warn("No se pudo sumar a la crew:", err);
    }
    // También si falló, o si el backend no sumó a alguien: la lista vuelve a ser la real.
    await loadCrewData();
  };

  const loadAvailableEvents = async () => {
    const wanted = country ?? DEFAULT_EVENT_COUNTRY;
    if (availableEvents.length === 0 || availableCountry !== wanted) {
      try {
        const allEvs = await matchApi.getEvents(wanted);
        setAvailableEvents(allEvs);
        setAvailableCountry(wanted);
      } catch (err) {
        console.error("Error loading events:", err);
      }
    }
  };

  const handleOpenAddEvent = () => {
    setIsAddEventOpen((prev) => !prev);
    return loadAvailableEvents();
  };

  // "Asociar fiesta" de la pestaña Crews llega con ?asociar=1: abre la lista de eventos para elegir y limpia la URL.
  const canAddEvent = !isLoading && !!user && !!crew && crew.type !== "temporary";
  useEffect(() => {
    if (!canAddEvent || new URLSearchParams(window.location.search).get("asociar") !== "1") return;
    // Al volver a una crew ya abierta, los datos se vuelven a pedir en este mismo momento: se espera a que estén.
    const timer = window.setTimeout(() => {
      window.history.replaceState(null, "", window.location.pathname);
      setIsAddEventOpen(true);
      void loadAvailableEvents();
      document.getElementById("crew-events")?.scrollIntoView({ block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAddEvent]);

  const handleAssociateEvent = async (eventId: string) => {
    if (!id) return;
    try {
      const updated = await matchApi.addCrewEvent(String(id), eventId);
      const enriched = await enrichCrewEventsImages(updated);
      setCrewEvents(enriched);
      setIsAddEventOpen(false);
      await handleSelectEventRanking(eventId);
    } catch (err) {
      console.error("Error associating event:", err);
    }
  };

  const allTimeMembers: LeaderboardEntry[] =
    crew?.leaderboardAllTime || crew?.members || [];

  const leaderboard: LeaderboardEntry[] = sortRanking(rankingType === "allTime" ? allTimeMembers : eventLeaderboard);

  const totalCrewSteps =
    rankingTotals.allTime ??
    crew?.totalSteps ??
    allTimeMembers.reduce((sum, m) => sum + (Number(m.steps) || 0), 0);

  const isMember =
    !!user?.id && allTimeMembers.some((m) => m.userId === user.id);
  const isHost =
    !!user?.id && allTimeMembers.some((m) => m.userId === user.id && m.role === "host");

  // Crew temporal: atada a un evento, con cupo y solicitudes que aprueba quien la creó.
  const temp = crew?.type === "temporary" && crew.tempCrew ? crew.tempCrew : null;
  const isTempHost = !!temp && !!user?.id && (temp.hostId === user.id || isHost);
  const [joinTarget, setJoinTarget] = useState<TempCrewSummary | null>(null);
  // Pedir entrar a una crew temporal pide identidad verificada (sin sesión lleva a /login).
  const requireKyc = useRequireKyc();
  const [tempToast, setTempToast] = useState<string | null>(null);
  const reloadCrew = useCallback(() => void loadCrewData(), [loadCrewData]);
  const tempRequests = useTempCrewRequests(String(id ?? ""), isTempHost, reloadCrew);
  const { mutate: saveAdmitting, isLoading: isSavingAdmitting, error: admittingError } = useMutation(tempCrewsApi.setAdmitting, {
    onError: (_err, { isAdmitting }) =>
      setCrew((prev) => (prev?.tempCrew ? { ...prev, tempCrew: { ...prev.tempCrew, isAdmitting: !isAdmitting } } : prev)),
  });
  const { mutate: cancelRequest, isLoading: isCancellingRequest } = useMutation(tempCrewsApi.cancelMyRequest, {
    onSuccess: () => void loadCrewData(),
  });
  useEffect(() => {
    if (!tempToast) return;
    const timer = setTimeout(() => setTempToast(null), 3200);
    return () => clearTimeout(timer);
  }, [tempToast]);

  const { mutate: joinCrew, isLoading: isJoining, error: joinError } = useMutation(matchApi.joinPublicCrew, {
    onSuccess: () => void loadCrewData(),
  });
  const { mutate: saveVisibility, isLoading: isSavingVisibility, error: visibilityError } = useMutation(
    ({ crewId, isPublic }: { crewId: string; isPublic: boolean }) => matchApi.setCrewVisibility(crewId, isPublic),
    {
      // Si falla, el switch vuelve a como estaba.
      onError: (_err, { isPublic }) => setCrew((prev) => (prev ? { ...prev, isPublic: !isPublic } : prev)),
    },
  );
  // Borrar la crew (solo quien la creó): se va con su chat, como "Eliminar grupo" en WhatsApp.
  const { mutate: deleteCrew, isLoading: isDeleting, error: deleteError } = useMutation(matchApi.deleteCrew, {
    onSuccess: () => router.replace("/match"),
  });
  // Salir de la crew (quien no la creó): deja de estar en el chat y de compartir su ubicación ahí.
  const { mutate: leaveCrew, isLoading: isLeaving, error: leaveError } = useMutation(matchApi.leaveCrew, {
    onSuccess: () => router.replace("/match"),
  });
  const toggleVisibility = () => {
    if (!crew) return;
    const next = !crew.isPublic;
    setCrew((prev) => (prev ? { ...prev, isPublic: next } : prev));
    void saveVisibility({ crewId: String(id), isPublic: next }).catch(() => undefined);
  };

  if (isLoading) {
    return <CrewDetailSkeleton />;
  }

  if (!crew) {
    return (
      <ErrorState
        kind={loadFailedOffline ? "network" : "not_found"}
        notFoundTitle="No encontramos esta crew"
        notFoundText="Puede que se haya disuelto o que el link ya no sea válido."
        onRetry={() => { setIsLoading(true); void loadCrewData(); }}
        backLabel="Volver a crews"
        backHref="/match"
      />
    );
  }

  const memberCount = crew.memberCount || allTimeMembers.length;
  const rankingEvents = crewEvents.map(toRankingEvent);
  const selectedEvent = crewEvents.find((ev) => ev.id === selectedEventId) ?? null;
  const selectedRankingEvent = selectedEvent ? toRankingEvent(selectedEvent) : null;
  const selectedUpcoming = !!selectedRankingEvent && isUpcoming(selectedRankingEvent, now);
  const eventTotal = eventLeaderboardFor === selectedEventId ? totalSteps(eventLeaderboard) : 0;
  const toEventOption = (ev: CrewEventLike): EventOption => {
    const rev = toRankingEvent(ev);
    const steps = ev.id === selectedEventId && eventLeaderboardFor === ev.id ? eventTotal : rev.crewSteps ?? 0;
    return {
      id: rev.id,
      title: String(ev.title ?? ""),
      imageUrl: eventImage(ev),
      dateLabel: formatShortEventDate(rev.start),
      upcoming: isUpcoming(rev, now),
      stepsLabel: steps > 0 ? `${formatSteps(steps)} pasos de la crew` : "",
    };
  };
  // Pila ordenada por fecha (la más vieja arriba de todo; scroll hacia abajo = eventos siguientes).
  const eventOptions = sortEventsByDate(
    crewEvents.map((ev) => ({ id: String(ev.id), start: toRankingEvent(ev).start, option: toEventOption(ev) })),
  ).map((item) => item.option);
  const movements =
    rankingType === "event" && eventLeaderboardFor === selectedEventId && previousEventId
      ? rankMovements(eventLeaderboard, leaderboardCache[previousEventId])
      : {};
  const selectedOption = selectedEvent ? toEventOption(selectedEvent) : null;
  const rankingHasSteps = totalSteps(leaderboard) > 0;
  const showEventLoading = rankingType === "event" && isLoadingEventRanking;
  const podiumEntries = rankingHasSteps ? leaderboard.slice(0, 3) : [];
  const listEntries = rankingHasSteps ? leaderboard.slice(podiumEntries.length) : [];
  const emptyText =
    rankingType === "allTime"
      ? "Cuando salgan juntos, acá van a ver quién bailó más."
      : selectedUpcoming && selectedRankingEvent
        ? `El ranking arranca el ${formatLongEventDate(selectedRankingEvent.start)}. Esa noche Root cuenta los pasos de cada uno y acá ves quién bailó más.`
        : "Nadie de la crew sumó pasos en esta noche.";
  const emptyTitle = rankingType === "event" && selectedEvent && !selectedUpcoming ? "No hubo pasos" : "Todavía no hay pasos";
  const openInvite = () => (crew.inviteCode ? setIsInviteSheetOpen(true) : setIsAddMembersOpen(true));
  const timeZone = "America/Montevideo";

  const tempHost = temp ? allTimeMembers.find((m) => m.userId === temp.hostId) ?? allTimeMembers.find((m) => m.role === "host") : undefined;
  const tempMemberCount = crew.memberCount || allTimeMembers.length;
  const tempSpots = temp ? freeSpots({ capacity: temp.capacity, memberCount: tempMemberCount }) : 0;
  const tempSummary: TempCrewSummary | null =
    temp && tempHost
      ? {
          id: crew.id,
          name: crew.name,
          plan: temp.plan,
          capacity: temp.capacity,
          memberCount: tempMemberCount,
          isAdmitting: temp.isAdmitting,
          host: { userId: tempHost.userId, name: tempHost.name, username: tempHost.username, avatarUrl: tempHost.avatarUrl },
          membersPreview: allTimeMembers.slice(0, 4).map((m) => ({ userId: m.userId, name: m.name, username: m.username, avatarUrl: m.avatarUrl })),
          event: temp.event,
          viewerRole: null,
          viewerRequestStatus: temp.viewerRequestStatus,
        }
      : null;
  const toggleAdmitting = () => {
    if (!temp) return;
    const next = !temp.isAdmitting;
    setCrew((prev) => (prev?.tempCrew ? { ...prev, tempCrew: { ...prev.tempCrew, isAdmitting: next } } : prev));
    void saveAdmitting({ crewId: String(id), isAdmitting: next }).catch(() => undefined);
  };
  const shareCrew = () =>
    shareLink({ title: crew.name, text: `Sumate a ${crew.name} en root`, url: appUrl(window.location.pathname) });
  const endedNotice = temp?.eventEnded ? "El evento terminó. La crew sigue acá, con su chat y sus pasos, pero ya no admite gente." : "";
  // En escritorio la crew temporal va en dos columnas; en mobile los envoltorios no cambian nada (display: contents).
  const leftColumnClass = temp ? "contents lg:flex lg:flex-col lg:col-start-1 lg:row-start-2 lg:self-start lg:sticky lg:top-28" : "contents";
  const rightColumnClass = temp ? "contents lg:block lg:col-start-2 lg:row-start-2 lg:min-w-0" : "contents";

  return (
    <div className={cn("min-h-[100dvh] bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16", temp && !isMember && "pb-[calc(7rem+var(--root-safe-bottom))]")}>
      <div className={cn("w-full max-w-2xl mx-auto", temp ? "px-4" : "px-5", temp && "lg:max-w-none lg:px-0 lg:grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:gap-x-8 lg:items-start")}>
        {/* Header fijo: volver y chat quedan a mano mientras se scrollea el ranking. */}
        <header className={cn("sticky top-0 z-30 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 bg-bg flex items-center justify-between", temp ? "-mx-4 px-4" : "-mx-5 px-5", temp && "lg:static lg:mx-0 lg:px-0 lg:pt-2 lg:pb-6 lg:bg-transparent lg:col-span-2")}>
          <SwipeBack onBack={goBack} />
          <button
            type="button"
            onClick={goBack}
            aria-label="Volver a crews"
            className={CIRCLE_BUTTON}
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          {temp ? (
            <button
              type="button"
              onClick={() => void shareCrew()}
              aria-label="Compartir crew"
              className={CIRCLE_BUTTON}
            >
              <Share2 className="size-[18px]" aria-hidden="true" />
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              {isMember && (
                <button type="button" onClick={openInvite} aria-label="Invitar a la crew" aria-haspopup="dialog" className={CIRCLE_BUTTON}>
                  <UserPlus className="size-5" aria-hidden="true" />
                </button>
              )}
              {isMember && (
                <Link href={`/crews/${id}/find`} aria-label="Buscar a la crew en la fiesta" className={CIRCLE_BUTTON}>
                  <Navigation className="size-[18px]" aria-hidden="true" />
                </Link>
              )}
              <Link href={`/chat/squad/${id}`} aria-label="Abrir chat de la crew" className={CIRCLE_BUTTON}>
                <MessageCircle className="size-5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </header>

        <div className={leftColumnClass}>
        {!temp && (
          <div className="pt-2">
            <CrewHeading name={crew.name} isPublic={!!crew.isPublic} memberCount={memberCount} />
          </div>
        )}
        {temp && (
        <div className="pt-2 flex items-center gap-4 lg:pt-0">
          <CrewMonogram
            name={crew.name}
            imageUrl={temp.event.cinematicBannerUrl?.trim() || undefined}
            className="size-[72px] rounded-[18px] text-2xl lg:size-[96px] lg:rounded-[24px]"
          />
          <div className="min-w-0 flex flex-col gap-1.5">
            <h1 className="font-display text-[26px] m-0">{crew.name}</h1>
            <span className="text-sm text-ink-2">
              <span className="num-mono text-ink">{tempMemberCount}/{temp.capacity}</span> integrantes ·{" "}
              {isTempHost ? "creada por vos" : `de ${tempHost?.name ?? "su creador"}`}
            </span>
            <span className="flex flex-wrap gap-1.5">
              <TemporalTag />
              {temp.isAdmitting && tempSpots > 0 ? (
                <AdmittingPill small />
              ) : (
                <span className="h-6 px-2.5 rounded-full bg-surface-2 text-[11px] font-semibold text-ink-2 flex items-center">
                  {tempSpots === 0 ? "Completa" : "Cerrada"}
                </span>
              )}
            </span>
          </div>
        </div>
        )}

        {temp && (
          <>
            <EventMiniCard event={temp.event} href={eventPath(temp.event)} className="mt-4" />
            {temp.plan && <p className="mt-3 mb-0 text-sm leading-normal text-ink-2 break-words">{temp.plan}</p>}
            {isMember && (
              <Link
                href={`/chat/squad/${id}`}
                className="mt-4 h-[50px] rounded-control bg-accent text-on-accent text-[15px] font-semibold flex items-center justify-center gap-2 hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <MessageSquare className="size-[18px]" aria-hidden="true" /> Abrir chat
              </Link>
            )}
            {isMember && (
              <Link
                href={`/crews/${id}/find`}
                className="mt-2.5 h-[50px] rounded-control bg-surface-2 border border-line-strong text-[15px] font-semibold flex items-center justify-center gap-2 hover:bg-[#23272D] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Navigation className="size-[18px]" aria-hidden="true" /> Buscar a la crew en la fiesta
              </Link>
            )}
            {isTempHost && (
              <div className="mt-4 p-3.5 flex items-center gap-3 rounded-card bg-surface border border-line">
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span id="crew-admitting-label" className="text-[15px] font-semibold">Admitiendo solicitudes</span>
                  <span className="text-[13px] text-ink-2">
                    {!temp.isAdmitting
                      ? "La crew no aparece en el evento ni recibe solicitudes."
                      : tempSpots > 0
                        ? `La crew aparece en el evento. ${freeSpotsLabel(tempSpots)}.`
                        : "Está completa: no aparece en el evento."}
                  </span>
                  {admittingError && <span role="alert" className="text-[13px] text-rose-400">No se pudo guardar el cambio.</span>}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={temp.isAdmitting}
                  aria-labelledby="crew-admitting-label"
                  disabled={isSavingAdmitting}
                  onClick={toggleAdmitting}
                  className={cn(
                    "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    temp.isAdmitting ? "bg-accent" : "bg-surface-2 border border-line-strong",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-1/2 size-5 -translate-y-1/2 rounded-full transition-[left,background-color] duration-200",
                      temp.isAdmitting ? "left-[26px] bg-on-accent" : "left-1 bg-ink-2",
                    )}
                  />
                </button>
              </div>
            )}
            {!isMember && (
              <div className="mt-4 p-3.5 flex items-center gap-3 rounded-card bg-surface-2 border border-line">
                <Lock className="size-[18px] text-ink-2 shrink-0" aria-hidden="true" />
                <span className="text-sm leading-snug text-ink-2">
                  El chat y el ranking se abren cuando {tempHost ? tempHost.name.split(" ")[0] : "quien la creó"} te acepta.
                </span>
              </div>
            )}
          </>
        )}

        {/* Quien no es miembro: a una pública se suma con un toque; a una privada solo con invitación. */}
        {!temp && !isMember && user && crew.isPublic && (
          <div className="mt-4 flex flex-col gap-2">
            <Button onClick={() => void joinCrew(String(id)).catch(() => undefined)} disabled={isJoining} className="h-11 w-full">
              {isJoining ? "Uniendo…" : "Unirme a la crew"}
            </Button>
            {joinError && <p role="alert" className="m-0 text-sm text-rose-400">No pudimos sumarte. Probá de nuevo.</p>}
          </div>
        )}
        {!temp && !isMember && !crew.isPublic && (
          <p className="mt-4 mb-0 text-sm text-ink-2">Es una crew privada: para sumarte te tienen que pasar su link de invitación.</p>
        )}

        {temp && endedNotice && (
          <p className="hidden lg:block mt-4 mb-0 text-[13px] text-ink-3">{endedNotice}</p>
        )}

        </div>

        <div className={rightColumnClass}>
        {isTempHost && (
          <section
            aria-labelledby="crew-requests"
            className="mt-6 flex flex-col gap-3 lg:mt-0 lg:mb-6 lg:p-[22px] lg:rounded-hero lg:border lg:border-accent/25 lg:overflow-hidden lg:bg-[linear-gradient(180deg,rgba(212,255,0,0.07),rgba(212,255,0,0)_160px)]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="crew-requests" className="font-display text-[22px] m-0 lg:text-[30px]">
                Solicitudes <span className="num-mono text-accent">{tempRequests.requests.length}</span>
              </h2>
              <span className="text-xs text-ink-3">{tempSpots > 0 ? freeSpotsLabel(tempSpots) : "Crew completa"}</span>
            </div>
            {tempRequests.respondError && (
              <p role="alert" className="m-0 text-[13px] text-rose-400">No se pudo responder la solicitud. Probá de nuevo.</p>
            )}
            {tempRequests.status === "loading" ? (
              <div className="h-[220px] rounded-card bg-surface border border-line animate-pulse" aria-hidden="true" />
            ) : tempRequests.requests.length === 0 ? (
              <p className="m-0 p-4 rounded-card bg-surface border border-line text-[15px] text-ink-2">
                {tempRequests.status === "unavailable" ? "No pudimos cargar las solicitudes." : "No hay solicitudes pendientes."}
              </p>
            ) : (
              <div className="-mx-4 px-4 scroll-px-4 pb-1 flex gap-3 items-stretch overflow-x-auto overscroll-x-contain snap-x snap-mandatory hide-scrollbar lg:-mx-[22px] lg:px-[22px] lg:scroll-px-[22px]">
                {tempRequests.requests.map((request) => (
                  <TempCrewRequestCard
                    key={request.id}
                    request={request}
                    isBusy={tempRequests.respondingId === request.id}
                    canAccept={tempSpots > 0}
                    onRespond={(decision) => void tempRequests.respond(request.id, decision).catch(() => undefined)}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="crew-ranking" className={cn("mt-6", temp && "lg:mt-0")}>
            <h2 id="crew-ranking" className="sr-only">Ranking de pasos</h2>
            <RankingSegmented
              value={rankingType}
              onChange={(type) => {
                if (type === "event" && selectedEventId) void handleSelectEventRanking(selectedEventId);
                else setRankingType(type);
              }}
            />

            {/* Mismo alto y lugar en las dos pestañas: el podio no salta al cambiar. */}
            <div className="mt-4 h-[76px]">
              {rankingType === "allTime" ? (
                <GeneralContextCard
                  total={`${formatSteps(totalCrewSteps)} pasos en total`}
                  nights={nightsLabel(rankingTotals.nights ?? countNightsWithSteps(rankingEvents, now))}
                />
              ) : (
                <WalletEventStack
                  options={eventOptions}
                  selectedId={selectedEventId}
                  onSelect={(eventId) => void handleSelectEventRanking(eventId)}
                />
              )}
            </div>

            <div
              ref={rankingRef}
              aria-busy={showEventLoading}
              aria-live="polite"
              className={cn("mt-5 transition-opacity duration-150", showEventLoading && "opacity-50")}
            >
              {rankingHasSteps ? (
                <>
                  <CrewPodium
                    top={podiumEntries}
                    movements={movements}
                    label={rankingType === "event" && selectedOption ? `Podio de ${selectedOption.title}` : "Podio general"}
                  />
                  {listEntries.length > 0 && (
                    <div className="mt-4">
                      <CrewRankList
                        entries={listEntries}
                        start={podiumEntries.length + 1}
                        meId={user?.id}
                        movements={movements}
                        label={rankingType === "event" ? "Resto del ranking del evento" : "Resto del ranking general"}
                      />
                    </div>
                  )}
                </>
              ) : rankingType === "event" && crewEvents.length === 0 ? null : showEventLoading && eventLeaderboardFor !== selectedEventId ? (
                <p className="py-8 text-center text-[15px] text-ink-2">Cargando…</p>
              ) : (
                <CrewRankingEmpty
                  title={emptyTitle}
                  text={emptyText}
                  members={allTimeMembers}
                  memberCount={memberCount}
                  onInvite={isMember ? openInvite : undefined}
                />
              )}
            </div>

            {/* Las crews temporales ya están atadas a un evento: no hace falta la lista de eventos. */}
            {!temp && (
            <section aria-labelledby="crew-events" className="mt-7">
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <h2 id="crew-events" className="scroll-mt-28 label-mono text-ink-2 m-0">Eventos de la crew</h2>
                {user && !temp && (
                  <button
                    type="button"
                    aria-expanded={isAddEventOpen}
                    onClick={() => void handleOpenAddEvent()}
                    className="min-h-11 flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-hover"
                  >
                    <Plus className="size-4" aria-hidden="true" /> Asociar evento
                  </button>
                )}
              </div>

              {isAddEventOpen && (
                <div className="mb-2.5 p-2 rounded-card bg-surface border border-line max-h-64 overflow-y-auto flex flex-col">
                  {availableEvents
                    .filter((ev) => !crewEvents.some((ce) => ce.id === ev.id))
                    .map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => void handleAssociateEvent(ev.id)}
                        className="min-h-12 px-2.5 py-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-surface-2 transition-colors"
                      >
                        <span className="min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold truncate">{ev.title}</span>
                          <span className="text-[13px] text-ink-2 truncate">{ev.location}</span>
                        </span>
                        <Plus className="size-5 text-accent shrink-0" aria-hidden="true" />
                      </button>
                    ))}
                </div>
              )}

              {crewEvents.length === 0 ? (
                <p className="m-0 p-4 rounded-card bg-surface border border-line text-[15px] text-ink-2">
                  Esta crew todavía no tiene eventos. Asociá uno para competir en pasos.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {crewEvents.map((ev) => {
                    const d = parseEventRealDate(ev.date);
                    const isDateValid = !Number.isNaN(d.getTime());
                    const isUpcoming = isDateValid && d.getTime() > now;
                    const shortDate = isDateValid
                      ? new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone })
                          .format(d)
                          .replace(/\./g, "")
                      : "";
                    const rawBanner = typeof ev.cinematicBannerUrl === "string" ? ev.cinematicBannerUrl.trim() : "";
                    const bannerSrc =
                      rawBanner.startsWith("http://") || rawBanner.startsWith("https://") ? rawBanner : FALLBACK_EVENT_IMAGE;

                    return (
                      <Link
                        key={ev.id}
                        href={eventPath(ev)}
                        className="flex items-center gap-3 p-3 rounded-card bg-surface border border-line hover:bg-surface-2 transition-colors"
                      >
                        <span
                          aria-hidden="true"
                          className="size-[52px] shrink-0 rounded-thumb bg-surface-2 bg-cover bg-center"
                          style={{ backgroundImage: `url(${bannerSrc})` }}
                        />
                        <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
                          <span className="text-[15px] font-semibold truncate">{ev.title}</span>
                          <span className={cn("label-mono truncate", isUpcoming ? "text-accent" : "text-ink-3")}>
                            {shortDate} · {isUpcoming ? "próximo" : "finalizado"}
                          </span>
                        </span>
                        {typeof ev.crewSteps === "number" && ev.crewSteps > 0 && (
                          <span className="num-mono text-[13px] text-ink-2 shrink-0">
                            {ev.crewSteps.toLocaleString("es-AR")}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
            )}
        </section>

        {/* Ajustes juntos al final y chicos: lo que se usa poco no compite con el ranking. */}
        {isMember && (
          <section aria-labelledby="crew-settings" className="mt-7">
            <h2 id="crew-settings" className="label-mono text-ink-2 m-0 mb-2.5">Ajustes</h2>
            <div className="rounded-card overflow-hidden bg-surface border border-line divide-y divide-white/[0.06]">
        {isHost && !temp && (
          <div className="p-3.5 flex items-center gap-3">
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span id="crew-visibility-label" className="text-[15px] font-semibold">Crew pública</span>
              <span className="text-[13px] text-ink-2">
                {crew.isPublic ? "Aparece en Crews y cualquiera se puede sumar." : "Solo se suman con tu link de invitación."}
              </span>
              {visibilityError && <span role="alert" className="text-[13px] text-rose-400">No se pudo guardar el cambio.</span>}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={!!crew.isPublic}
              aria-labelledby="crew-visibility-label"
              disabled={isSavingVisibility}
              onClick={toggleVisibility}
              className={cn(
                "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                crew.isPublic ? "bg-accent" : "bg-surface-2 border border-line-strong",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 size-5 -translate-y-1/2 rounded-full transition-[left,background-color] duration-200",
                  crew.isPublic ? "left-[26px] bg-on-accent" : "left-1 bg-ink-2",
                )}
              />
            </button>
          </div>
        )}

              {crew.inviteCode && (
                <CrewInviteLinkReset
                  crewId={String(id)}
                  onCodeChange={(inviteCode) => setCrew((prev) => (prev ? { ...prev, inviteCode } : prev))}
                />
              )}
              {(isHost || isTempHost) && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-12 px-3.5 flex items-center gap-3 text-left text-[15px] font-semibold text-danger hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-danger"
                >
                  <Trash2 className="size-5 shrink-0" aria-hidden="true" /> Eliminar crew
                </button>
              )}
              {!isHost && !isTempHost && (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="w-full min-h-12 px-3.5 flex items-center gap-3 text-left text-[15px] font-semibold text-danger hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-danger"
                >
                  <LogOut className="size-5 shrink-0" aria-hidden="true" /> Salir de la crew
                </button>
              )}
            </div>
          </section>
        )}
        {temp && endedNotice && (
          <p className="mt-6 mb-0 text-center text-[13px] text-ink-3 lg:hidden">{endedNotice}</p>
        )}
        </div>
      </div>

      {/* Quien no está en la crew temporal: pedir unirse (o ver/cancelar su solicitud). */}
      {temp && !isMember && user && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-4 pt-3.5 pb-[calc(0.875rem+var(--root-safe-bottom))] bg-bg/95 backdrop-blur-md border-t border-line flex items-center gap-3 lg:bottom-6 lg:inset-x-auto lg:right-8 lg:w-[400px] lg:rounded-card lg:border lg:shadow-[0_20px_50px_rgba(0,0,0,0.6)]">
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="text-[15px] font-semibold">
              {temp.viewerRequestStatus === "pending" ? "Solicitud enviada" : tempSpots > 0 && temp.isAdmitting ? freeSpotsLabel(tempSpots) : "No admite gente ahora"}
            </span>
            <span className="text-xs text-ink-2">
              {temp.viewerRequestStatus === "pending"
                ? `Esperando a ${tempHost?.name.split(" ")[0] ?? "quien la creó"}`
                : `${tempHost?.name.split(" ")[0] ?? "Quien la creó"} aprueba cada solicitud`}
            </span>
          </span>
          {temp.viewerRequestStatus === "pending" ? (
            <button
              type="button"
              onClick={() => void cancelRequest(String(id)).catch(() => undefined)}
              disabled={isCancellingRequest}
              className="h-12 px-4 rounded-control bg-surface-2 border border-line-strong text-sm font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Clock3 className="size-4" aria-hidden="true" /> Cancelar
            </button>
          ) : (
            <Button
              onClick={() => tempSummary && requireKyc(() => setJoinTarget(tempSummary))}
              disabled={!temp.isAdmitting || tempSpots === 0 || !tempSummary}
              className="h-12"
            >
              <UserPlus className="size-[17px]" aria-hidden="true" /> Pedir unirme
            </Button>
          )}
        </div>
      )}

      {tempToast && (
        <div role="status" className="fixed left-4 right-4 bottom-[calc(6.5rem+var(--root-safe-bottom))] z-40 mx-auto max-w-sm h-12 px-4 rounded-2xl bg-ink text-bg text-sm font-semibold flex items-center gap-2 shadow-[0_12px_40px_rgba(0,0,0,0.5)] animate-fade-in">
          <Check className="size-[18px]" aria-hidden="true" /> {tempToast}
        </div>
      )}

      <JoinTempCrewSheet
        crew={joinTarget}
        onClose={() => setJoinTarget(null)}
        onSent={(target) => {
          setJoinTarget(null);
          setTempToast(`Solicitud enviada a ${target.name}`);
          void loadCrewData();
        }}
      />

      {(isHost || isTempHost) && (
        <ConfirmModal
          isOpen={confirmDelete}
          onClose={() => { if (!isDeleting) setConfirmDelete(false); }}
          title={`¿Eliminar ${crew.name}?`}
          message="Se borra para todos los integrantes, junto con su chat y su ranking. No se puede deshacer."
          confirmText="Eliminar"
          variant="danger"
          isLoading={isDeleting}
          onConfirm={() => void deleteCrew(String(id)).catch(() => undefined)}
        >
          {deleteError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">No se pudo eliminar la crew. Probá de nuevo.</p>}
        </ConfirmModal>
      )}

      {isMember && !isHost && !isTempHost && (
        <ConfirmModal
          isOpen={confirmLeave}
          onClose={() => { if (!isLeaving) setConfirmLeave(false); }}
          title={`¿Salir de ${crew.name}?`}
          message="Dejás de ver el chat y el ranking, y la crew deja de ver tu ubicación en las fiestas."
          confirmText="Salir"
          variant="danger"
          isLoading={isLeaving}
          onConfirm={() => void leaveCrew(String(id)).catch(() => undefined)}
        >
          {leaveError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">No pudimos sacarte de la crew. Probá de nuevo.</p>}
        </ConfirmModal>
      )}

      <CrewActionsSheet
        isOpen={isInviteSheetOpen}
        onClose={() => setIsInviteSheetOpen(false)}
        title="Invitar a la crew"
        actions={[
          {
            id: "invite",
            label: "Invitar amigos",
            icon: <UserPlus className="size-5" aria-hidden="true" />,
            onSelect: () => setIsAddMembersOpen(true),
          },
          ...(crew.inviteCode
            ? [
                {
                  id: "link",
                  label: "Compartir link de invitación",
                  icon: <Link2 className="size-5" aria-hidden="true" />,
                  onSelect: () => void shareCrewInvite(crew.name, crew.inviteCode!).catch(() => undefined),
                },
              ]
            : []),
        ]}
      />

      <AddCrewMembersModal
        isOpen={isAddMembersOpen}
        onClose={() => setIsAddMembersOpen(false)}
        crewName={crew.name}
        existingMemberIds={allTimeMembers.map((m) => m.userId)}
        onSubmit={handleAddMembers}
      />
    </div>
  );
}
