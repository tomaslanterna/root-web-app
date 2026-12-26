"use client";

import { TabScreen } from "@/components/TabScreen";
import React, { useLayoutEffect, useState } from "react";
import { useMatch } from "@/context/MatchContext";
import { useMatcherCatalog } from "@/hooks/useMatcherCatalog";
import { CreateCrewModal } from "@/components/match/CreateCrewModal";
import { ChevronRight, LocateFixed, MessageSquare, Plus, Radar, Search, Users } from "lucide-react";
import Link from "next/link";
import { CrewMonogram } from "@/components/match/CrewMonogram";
import { HEADER_ACTION, HEADER_ACTION_ICON, HeaderCapsule } from "@/components/ui/HeaderCapsule";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SearchButton } from "@/components/ui/SearchButton";
import { DanceStatsWidget } from "@/components/profile/DanceStatsWidget";
import { Avatar } from "@/components/ui/Avatar";
import { cn, isValidImageUrl } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import { AccountRequiredScreen } from "@/components/ui/AccountRequiredScreen";
import { DiscoBallIcon } from "@/components/ui/DancerIcon";
import { MatchSkeleton } from "@/components/match/MatchSkeleton";
import { useRouter } from "next/navigation";
import { CrewCard } from "@/components/match/CrewCard";
import { HeaderGlow } from "@/components/events/home/HeaderGlow";
import { DayHeader } from "@/components/events/home/ViewSwitch";
import { useEventCountry } from "@/hooks/useEventCountry";
import { mainCrewRank } from "@/lib/crewCards";
import { readScreenData } from "@/lib/screenData";
import { featuredFromResponse } from "@/lib/sponsoredEvents";
import type { Event } from "@/types/events";
import { useDiscoverTempCrews, useMyTempCrews } from "@/hooks/useTempCrews";
import { EventMiniCard, TempCrewCard, TemporalTag, formatTempCrewEventDate } from "@/components/match/TempCrewCards";
import { JoinTempCrewSheet } from "@/components/match/TempCrewSheets";
import type { TempCrewSummary } from "@/types/tempCrews";
import { eventPath } from "@/lib/eventPath";
import { SwipeActionRow } from "@/components/match/SwipeActionRow";
import { finderPath, type FindCrewChoice } from "@/lib/findMyCrew";
import { FindCrewSheet } from "@/components/match/finder/FindCrewSheet";
import { useScreenState } from "@/hooks/useScreenState";
import { useNewBadge } from "@/hooks/useNewBadge";

/** Crews temporales agrupadas por evento, en el orden en que llegan. */
function groupByEvent(crews: TempCrewSummary[]) {
  const groups = new Map<string, { event: TempCrewSummary["event"]; crews: TempCrewSummary[] }>();
  for (const crew of crews) {
    const group = groups.get(crew.event.id) ?? { event: crew.event, crews: [] };
    group.crews.push(crew);
    groups.set(crew.event.id, group);
  }
  return [...groups.values()];
}

/** Una crew tuya: deslizarla hacia la izquierda abre la búsqueda de sus integrantes en la fiesta. */
function FindMembersRow({ crewId, className = "lg:rounded-card", children }: { crewId: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const path = finderPath(crewId);
  return (
    <SwipeActionRow
      className={className}
      icon={<LocateFixed className="size-5" />}
      label="Encontrar miembros"
      onStart={() => router.prefetch(path)}
      onAction={() => router.push(path)}
    >
      {children}
    </SwipeActionRow>
  );
}

export default function MatchPage() {
  return (
    <TabScreen tab="/match">
      <MatchScreen />
    </TabScreen>
  );
}

function MatchScreen() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const { squads, isLoadingSquads, squadsError, refreshSquads } = useMatch();

  const [activeTab, setActiveTab] = useScreenState<"squads" | "crews">(`crews-tab:${user?.id ?? ""}`, "squads");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [searchCrewsQuery, setSearchCrewsQuery] = useState("");
  // Hoja "¿A qué crew buscás?" del radar del header. Se cierra al irse de la pantalla (cacheComponents la guarda).
  const [findSheetOpen, setFindSheetOpen] = useState(false);
  // El radar sale como "New" hasta entrar desde él a buscar a una crew. Tocarlo y cerrar la hoja no lo saca.
  // La clave es otra que la vieja `crewFinderRadar`, que se marcaba con el primer toque: así vuelve a salir a todos.
  const [finderIsNew, markFinderUsed] = useNewBadge("crewFinderRadarUsed");
  useLayoutEffect(() => () => setFindSheetOpen(false), []);
  // "Armá tu crew" desde el menú de un evento en la home llega con ?crear=1: abre el formulario y limpia la URL.
  React.useEffect(() => {
    if (!user || new URLSearchParams(window.location.search).get("crear") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    const frame = requestAnimationFrame(() => setIsCreateModalOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [user]);

  const {
    events,
    permanentCrews,
    allCrews,
    crewsLoading,
    createCrew,
    joinPublicCrew,
  } = useMatcherCatalog();
  // El mismo reflejo de la home: su primer destacado. Si ya se abrió, sale de su respuesta guardada; si no, de los eventos
  // que esta pantalla ya carga. No pide nada.
  const { country } = useEventCountry();
  const homeFeatured = country ? readScreenData<{ data?: Event[] }>(`featured-request:${user?.id ?? ""}:${country}`)?.data : undefined;
  const glowEvent = featuredFromResponse(homeFeatured ?? [])[0] ?? featuredFromResponse(events)[0] ?? events[0];
  const glowUrl = glowEvent?.cinematicBannerUrl;
  const glowImage = isValidImageUrl(glowUrl) ? glowUrl.trim() : null;
  const [glowSrc, setGlowSrc] = useState(glowImage);
  if (glowImage && glowImage !== glowSrc) setGlowSrc(glowImage);
  const [joiningCrewId, setJoiningCrewId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const myTempCrews = useMyTempCrews(!!user);
  const discoverTempCrews = useDiscoverTempCrews(!!user);
  const [tempJoinTarget, setTempJoinTarget] = useState<TempCrewSummary | null>(null);
  // Pedir entrar a una crew temporal pide identidad verificada.
  const requireKyc = useRequireKyc();
  const [tempToast, setTempToast] = useState<string | null>(null);
  React.useEffect(() => {
    if (!tempToast) return;
    const timer = setTimeout(() => setTempToast(null), 3200);
    return () => clearTimeout(timer);
  }, [tempToast]);

  const handleJoinCrew = async (crewId: string) => {
    setJoiningCrewId(crewId);
    setJoinError(null);
    try {
      const id = await joinPublicCrew(crewId);
      router.push(`/crews/${id}`);
    } catch {
      setJoinError("No pudimos sumarte a la crew. Probá de nuevo.");
    } finally {
      setJoiningCrewId(null);
    }
  };

  // User event-based squads from matcher
  const userSquads = squads.filter((s) =>
    s.members?.some((m) => m.userId === user?.id),
  );

  const tempCrewsMine = myTempCrews.status === "ready" ? myTempCrews.crews : [];
  const tempCrewGroups = discoverTempCrews.status === "ready" ? groupByEvent(discoverTempCrews.crews) : [];
  const totalMyCrews = permanentCrews.length + userSquads.length + tempCrewsMine.length;
  // Crews donde se puede buscar a los integrantes: las temporales donde sos integrante (son de una fiesta) y las tuyas.
  // Ya están cargadas en esta pantalla, el radar no pide nada.
  const findChoices: FindCrewChoice[] = [
    ...tempCrewsMine
      .filter((crew) => !!crew.viewerRole)
      .map((crew) => ({ id: crew.id, name: crew.name, forEvent: false, detail: crew.event.title })),
    ...permanentCrews.map((crew) => ({
      id: crew.id,
      name: crew.name,
      forEvent: false,
      detail: `${crew.memberCount} integrantes`,
    })),
  ];

  // Filtered country crews
  const filteredCountryCrews = allCrews.filter((crew) =>
    crew.name.toLowerCase().includes(searchCrewsQuery.toLowerCase()) ||
    (crew.location && crew.location.toLowerCase().includes(searchCrewsQuery.toLowerCase())),
  );

  if (authLoading) {
    return <MatchSkeleton />;
  }

  if (!user) {
    return <AccountRequiredScreen title="Crews" icon={DiscoBallIcon} />;
  }

  if (crewsLoading || (isLoadingSquads && squads.length === 0)) {
    return <MatchSkeleton />;
  }

  const handleCreateCrewSubmit = async (data: {
    name: string;
    memberIds: string[];
    eventIds: string[];
    isPublic: boolean;
    friends: Array<{ id: string; name: string; username: string; avatarUrl?: string }>;
  }) => {
    const createdId = await createCrew({
      name: data.name,
      isPublic: data.isPublic,
      memberIds: data.memberIds,
      eventIds: data.eventIds,
      friends: data.friends,
    });
    if (createdId) {
      router.push(`/crews/${createdId}`);
    }
  };

  const tabs = [
    { id: "squads", label: "Mis crews" },
    { id: "crews", label: "Explorar" },
  ] as const;

  return (
    <div className="flex flex-col min-h-[100dvh] bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <header className="sticky top-0 z-30 w-full bg-bg border-b-[0.5px] border-white/10 lg:static lg:border-b-0 lg:bg-transparent">
        <HeaderGlow src={glowSrc} className="-z-10" />
        <div className="w-full max-w-2xl mx-auto pl-5 pr-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center justify-between gap-3 lg:max-w-none lg:px-0 lg:pt-2 lg:pb-6">
          <ScreenTitle>Crews</ScreenTitle>
          {/* Escritorio: búsqueda y mensajes ya están en la barra flotante; acá va la acción principal. */}
          <button
            data-dsk
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="hidden lg:flex h-11 px-4 rounded-control bg-accent text-on-accent text-sm font-semibold items-center gap-1.5 hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" /> Crear crew
          </button>
          <HeaderCapsule className="lg:hidden">
          <button
            type="button"
            onClick={() => setFindSheetOpen(true)}
            aria-label={finderIsNew ? "Radar (nuevo)" : "Radar"}
            className={HEADER_ACTION}
          >
            <Radar className={HEADER_ACTION_ICON} aria-hidden="true" />
            {finderIsNew && (
              <span
                aria-hidden="true"
                className="absolute -top-3 -left-2.5 num-display uppercase text-[10px] leading-none text-on-accent bg-accent px-1.5 py-[3px] rounded-md shadow-[0_0_0_2px_var(--color-bg)] motion-safe:animate-fade-in"
              >
                New
              </span>
            )}
          </button>
          <SearchButton />
          <Link
            href="/chat"
            aria-label="Mensajes"
            className={HEADER_ACTION}
          >
            <MessageSquare className={HEADER_ACTION_ICON} aria-hidden="true" />
          </Link>
          </HeaderCapsule>
        </div>
      </header>

      {/* La parte del reflejo que queda detrás del contenido. */}
      <div aria-hidden="true" data-viewport-fixed="" className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[300px] md:hidden">
        <HeaderGlow src={glowSrc} />
      </div>

      <div className="relative z-[1] w-full max-w-2xl mx-auto px-5 pt-[18px] lg:max-w-none lg:px-0 lg:pt-0 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-8 lg:items-start">
        <div className="mb-5 lg:mb-0 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-start lg:sticky lg:top-28">
          <DanceStatsWidget crewRank={mainCrewRank(permanentCrews)} />
        </div>

        {/* El selector de la home (Afiches / Agenda / Mes). */}
        <div role="tablist" aria-label="Crews" className="crews-switch view-switch flex items-stretch lg:col-start-1 lg:row-start-1 lg:self-start">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "view-switch__option relative flex flex-1 items-center justify-center text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-accent",
                "before:absolute before:-inset-y-[7px] before:inset-x-0 before:content-['']",
                activeTab !== tab.id && "text-[#8E8E93] hover:text-[#F5F5F7]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "squads" && (
          <div className="animate-fade-in lg:col-start-1 lg:row-start-2">
            {/* Sin crews: la tarjeta de "¿Organizás un evento?". Con crews, el botón de vidrio va al final. */}
            {totalMyCrews === 0 && (
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                aria-label="Armá tu crew"
                aria-haspopup="dialog"
                className="org-cta mt-5 flex cursor-pointer items-center gap-3 px-3 text-left transition-transform active:scale-[0.99] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="org-cta__icon flex shrink-0 items-center justify-center" aria-hidden="true">
                  <Users className="size-[19px]" strokeWidth={2.2} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="truncate text-[15px] font-semibold leading-tight text-[#F5F5F7]">Armá tu crew</span>
                  <span className="truncate text-[13px] leading-tight text-[#8E8E93]">De 2 a 10 amigos, a competir</span>
                </span>
                <span className="liquid-btn inline-flex shrink-0 items-center justify-center" aria-hidden="true">Crear</span>
              </button>
            )}

            {squadsError && (
              <button
                type="button"
                onClick={() => void refreshSquads().catch(() => undefined)}
                className="mt-4 min-h-11 text-sm text-danger"
              >
                {squadsError} Reintentar
              </button>
            )}

            {totalMyCrews === 0 ? (
              squadsError ? null : <p className="mt-7 text-center text-[15px] text-ink-2">
                Todavía no tenés crews. Creá una con tus amigos o sumate a una desde Explorar.
              </p>
            ) : (
              <>
                {permanentCrews.length > 0 && (
                  <section aria-labelledby="crews-mine" className="mt-7">
                    <DayHeader id="crews-mine" label="Tus crews" detail={String(permanentCrews.length)} />
                    <div className="mt-3 flex flex-col gap-3 lg:grid lg:grid-cols-2">
                      {permanentCrews.map((crew) => (
                        // Tocar una crew tuya abre su chat, como un grupo de WhatsApp; el detalle y el ranking
                        // están a un toque desde el encabezado del chat.
                        <FindMembersRow key={crew.id} crewId={crew.id} className="rounded-[20px]">
                          <CrewCard crew={crew} userId={user.id} />
                        </FindMembersRow>
                      ))}
                    </div>
                  </section>
                )}

                {tempCrewsMine.length > 0 && (
                  <section aria-labelledby="crews-temp" className="mt-7">
                    <div className="flex items-baseline justify-between gap-3 mb-2.5">
                      <DayHeader id="crews-temp" label="Temporales" detail={String(tempCrewsMine.length)} />
                      <span className="text-xs text-ink-3">Duran hasta el evento</span>
                    </div>
                    <div className="flex flex-col rounded-card overflow-hidden bg-surface border border-line divide-y divide-white/[0.06] lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:overflow-visible lg:bg-transparent lg:border-0">
                      {tempCrewsMine.map((crew) => {
                        const pending = crew.pendingRequestsCount ?? 0;
                        const banner = crew.event.cinematicBannerUrl?.trim();
                        // Integrantes van al chat. Quien creó la crew y tiene solicitudes por responder va al detalle
                        // (ahí se aceptan); quien solo pidió unirse también, porque todavía no tiene chat.
                        const opensChat = !!crew.viewerRole && !(crew.viewerRole === "host" && pending > 0);
                        const row = (
                          <Link
                            key={crew.id}
                            href={opensChat ? `/chat/squad/${crew.id}` : `/crews/${crew.id}`}
                            className={cn(
                              "flex items-center gap-3 p-3.5 hover:bg-surface-2 transition-colors lg:p-4 lg:rounded-card lg:bg-surface lg:border lg:border-line",
                              crew.viewerRole === "host" && pending > 0 && "lg:border-accent/50",
                            )}
                          >
                            <CrewMonogram name={crew.name} imageUrl={banner || undefined} className="w-12 h-[60px] rounded-[10px]" />
                            <span className="flex-1 min-w-0 flex flex-col gap-1">
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="text-base font-semibold truncate">{crew.name}</span>
                                <span className="hidden lg:inline-flex"><TemporalTag /></span>
                              </span>
                              <span className="text-[13px] text-ink-2 truncate">
                                {crew.event.title} · {formatTempCrewEventDate(crew.event.date)}
                              </span>
                              <span className="flex flex-wrap items-center gap-2">
                                {crew.viewerRole === "host" && pending > 0 && (
                                  <span className="h-6 px-2.5 rounded-full bg-accent text-on-accent text-xs font-semibold flex items-center">
                                    {pending} {pending === 1 ? "solicitud" : "solicitudes"}
                                  </span>
                                )}
                                {crew.viewerRequestStatus === "pending" && (
                                  <span className="h-6 px-2.5 rounded-full bg-surface-2 text-ink-2 text-xs font-semibold flex items-center">Solicitud pendiente</span>
                                )}
                                {crew.viewerRole && (
                                  <span className="text-xs text-ink-2">{crew.viewerRole === "host" ? "Creada por vos" : "Integrante"}</span>
                                )}
                              </span>
                            </span>
                            <span className="flex flex-col items-end gap-0.5 shrink-0">
                              <span className="num-mono text-[15px] font-semibold">{crew.memberCount}/{crew.capacity}</span>
                              <span className="label-mono text-ink-3">lugares</span>
                            </span>
                          </Link>
                        );
                        // Solo quien ya es integrante puede buscar a la crew (quien pidió unirse todavía no).
                        if (!crew.viewerRole) return row;
                        return (
                          <FindMembersRow key={crew.id} crewId={crew.id}>
                            {row}
                          </FindMembersRow>
                        );
                      })}
                    </div>
                  </section>
                )}

                {userSquads.length > 0 && (
                  <section aria-labelledby="crews-squads" className="mt-7">
                    <div className="flex items-baseline justify-between mb-2.5">
                      <DayHeader id="crews-squads" label="Squads de eventos" detail="" />
                      <span className="label-mono text-ink-3">Por match</span>
                    </div>
                    <div className="flex flex-col gap-3">
                      {userSquads.map((sq) => {
                        const event = events.find((e) => e.id === sq.eventId);
                        const title = sq.eventTitle || event?.title || sq.name;
                        return (
                          <div key={sq.id} className="p-3.5 rounded-card bg-surface border border-line flex flex-col gap-3.5">
                            <div className="flex items-center gap-3">
                              <CrewMonogram
                                name={title}
                                imageUrl={sq.eventImage || event?.cinematicBannerUrl || undefined}
                                className="size-14 text-xs"
                              />
                              <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
                                <span className="text-base font-semibold truncate">{title}</span>
                                <span className="label-mono text-accent truncate">{sq.name}</span>
                                {sq.location && (
                                  <span className="text-[13px] text-ink-2 truncate">Salida desde {sq.location}</span>
                                )}
                              </span>
                              {sq.matchScore != null && (
                                <span className="w-16 h-14 shrink-0 rounded-xl bg-accent/10 flex flex-col items-center justify-center">
                                  <span className="num-mono text-xl font-semibold text-accent">{sq.matchScore}%</span>
                                  <span className="label-mono text-ink-2">match</span>
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="flex -space-x-2">
                                  {sq.members.slice(0, 4).map((member) => (
                                    <Avatar
                                      key={member.userId}
                                      src={member.avatarUrl || undefined}
                                      fallback={member.name || "Integrante"}
                                      username={member.username}
                                      size="sm"
                                      className="size-7 ring-2 ring-surface"
                                    />
                                  ))}
                                </span>
                                <span className="text-[13px] text-ink-2">{sq.members.length} integrantes</span>
                              </span>
                              <Link
                                href={`/chat/squad/${sq.id}`}
                                className="h-11 px-4 shrink-0 rounded-xl bg-surface-2 border border-line-strong text-sm font-semibold flex items-center hover:bg-[#23272D] transition-colors"
                              >
                                Abrir chat
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                <div className="mt-[22px] flex justify-center">
                  <div className="glass crews-glass crew-glass-btn">
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(true)}
                      aria-haspopup="dialog"
                      className="relative flex h-full items-center gap-2 rounded-[inherit] px-6 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" /> Armá otra crew
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "crews" && (
          <div className="pt-4 flex flex-col gap-3.5 animate-fade-in lg:col-start-1 lg:row-start-2">
            <label htmlFor="crews-search" className="sr-only">Buscar crew</label>
            <div className="h-9 md:h-10 px-3 flex items-center gap-2 rounded-xl bg-surface border border-white/10 text-ink-3 focus-within:border-accent">
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <input
                id="crews-search"
                type="search"
                value={searchCrewsQuery}
                onChange={(e) => setSearchCrewsQuery(e.target.value)}
                placeholder="Buscar crew por nombre o ciudad"
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-ink text-xs md:text-sm placeholder:text-ink-3"
              />
            </div>
            <span className="label-mono text-ink-3">Crews públicas · {allCrews.length}</span>
            {joinError && <p role="alert" className="m-0 text-sm text-rose-400">{joinError}</p>}

            {filteredCountryCrews.length === 0 ? (
              <p className="py-8 text-center text-[15px] text-ink-2">
                {searchCrewsQuery
                  ? `No hay crews que coincidan con "${searchCrewsQuery}".`
                  : "Todavía no hay crews públicas. Las privadas se suman solo con invitación."}
              </p>
            ) : (
              filteredCountryCrews.map((crew) => {
                const isMyCrew = permanentCrews.some((c) => c.id === crew.id);
                return (
                  <Link
                    key={crew.id}
                    href={`/crews/${crew.id}`}
                    className="flex items-center gap-3 p-3.5 rounded-card bg-surface border border-line hover:bg-surface-2 transition-colors"
                  >
                    <CrewMonogram name={crew.name} />
                    <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
                      <span className="text-base font-semibold truncate">{crew.name}</span>
                      <span className="text-[13px] text-ink-2 truncate">
                        {crew.memberCount} integrantes{crew.location ? ` · ${crew.location}` : ""}
                      </span>
                    </span>
                    {isMyCrew ? (
                      <span className="label-mono text-accent shrink-0">Miembro</span>
                    ) : (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          void handleJoinCrew(crew.id);
                        }}
                        disabled={joiningCrewId === crew.id}
                        aria-label={`Unirme a ${crew.name}`}
                        className="h-9 shrink-0 px-3.5 rounded-xl bg-accent text-on-accent text-[13px] font-semibold active:scale-[0.97] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {joiningCrewId === crew.id ? "Uniendo…" : "Unirme"}
                      </button>
                    )}
                    <ChevronRight className="size-5 text-ink-3 shrink-0" aria-hidden="true" />
                  </Link>
                );
              })
            )}
            {tempCrewGroups.length > 0 && (
              <section aria-labelledby="crews-looking" className="flex flex-col gap-3 pt-5 mt-2 border-t border-line">
                <div className="flex flex-col gap-1">
                  <h2 id="crews-looking" className="font-display text-[22px] m-0">Buscando gente</h2>
                  <p className="m-0 text-sm text-ink-2">Crews temporales de los eventos a los que vas.</p>
                </div>
                {tempCrewGroups.map((group) => (
                  <div key={group.event.id} className="flex flex-col gap-2.5">
                    <EventMiniCard
                      event={{
                        ...group.event,
                        location: `${group.event.location} · ${group.crews.length} ${group.crews.length === 1 ? "crew" : "crews"}`,
                      }}
                      href={eventPath(group.event, "crews")}
                      className="bg-surface"
                    />
                    <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-2 lg:gap-3">
                      {group.crews.slice(0, 2).map((crew) => (
                        <TempCrewCard key={crew.id} crew={crew} onRequest={(target) => requireKyc(() => setTempJoinTarget(target))} />
                      ))}
                    </div>
                    {group.crews.length > 2 && (
                      <Link
                        href={eventPath(group.event, "crews")}
                        className="h-11 rounded-control bg-surface-2 border border-line-strong text-sm font-semibold flex items-center justify-center hover:bg-[#23272D] transition-colors"
                      >
                        Ver las {group.crews.length} crews de este evento
                      </Link>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </div>

      <JoinTempCrewSheet
        crew={tempJoinTarget}
        onClose={() => setTempJoinTarget(null)}
        onSent={(crew) => {
          setTempJoinTarget(null);
          setTempToast(`Solicitud enviada a ${crew.name}`);
          void discoverTempCrews.reload();
          void myTempCrews.reload();
        }}
      />
      {tempToast && (
        <div role="status" data-viewport-fixed="" className="fixed left-4 right-4 bottom-[calc(var(--root-mobile-nav-clearance)+1rem)] z-40 mx-auto max-w-sm h-12 px-4 rounded-2xl bg-ink text-bg text-sm font-semibold flex items-center shadow-[0_12px_40px_rgba(0,0,0,0.5)] animate-fade-in md:bottom-8">
          {tempToast}
        </div>
      )}

      <FindCrewSheet
        open={findSheetOpen}
        onClose={() => setFindSheetOpen(false)}
        choices={findChoices}
        onChoose={(crewId) => {
          markFinderUsed();
          setFindSheetOpen(false);
          router.push(finderPath(crewId));
        }}
        empty={
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <p className="m-0 text-[15px] text-ink-2">Todavía no tenés crews para buscar. Armá una con tus amigos.</p>
            <button
              type="button"
              onClick={() => {
                setFindSheetOpen(false);
                setIsCreateModalOpen(true);
              }}
              className="h-11 px-4 rounded-control bg-accent text-on-accent text-sm font-semibold flex items-center gap-1.5"
            >
              <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" /> Crear crew
            </button>
          </div>
        }
      />
      <CreateCrewModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        events={events}
        onSubmit={handleCreateCrewSubmit}
      />
    </div>
  );
}
