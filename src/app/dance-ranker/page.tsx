"use client";

import "@/components/events/home/home.css";
import "@/components/match/crews.css";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useDanceContext } from "@/context/DanceContext";
import { useDanceStats } from "@/hooks/useDanceStats";
import { useStepsReread } from "@/hooks/useStepsReread";
import { EventLiveRankingCard } from "@/components/events/EventLiveRankingModal";
import { DanceRankerSkeleton } from "@/components/dance/DanceRankerSkeleton";
import { CrewNightCard, DanceSection, LastPartyCard, PartyList, RereadSteps, TotalsRow } from "@/components/dance/DanceStatsParts";
import { StepsChart, type StepsChartPoint } from "@/components/dance/StepsChart";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { formatSteps } from "@/lib/crewRanking";
import { platform } from "@/lib/nativePermissions";
import { cn } from "@/lib/utils";
import type { RereadResult } from "@/hooks/usePostEventCatchUp";
import type { DanceSession } from "@/services/dance";

const timeZone = "America/Montevideo";
const DAY = 86_400_000;
/** Desde cuántas fiestas se pasa de la lista al gráfico de barras. */
const CHART_FROM_PARTIES = 5;

const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
const monthKey = (date: Date) => dayKey(date).slice(0, 7);
const partyName = (title: string) => title.replace("Noche de ", "").replace(" en ", " ");
const clean = (value: string) => value.replace(/\./g, "");

const hour = (ms: number) => new Intl.DateTimeFormat("es-UY", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(ms);

function rereadMessage({ outcome, gained }: RereadResult, source: string): string {
  if (outcome === "updated") return `Sumamos ${formatSteps(gained)} pasos.`;
  if (outcome === "same") return `No hay más pasos en ${source}.`;
  if (outcome === "empty") return `No encontramos pasos. Revisá que root pueda leer tus pasos en ${source}.`;
  return "No pudimos leer tus pasos. Probá de nuevo en un rato.";
}

type Period = "fiestas" | "week" | "month";

function buildChart(period: Period, parties: DanceSession[], now: number): { points: StepsChartPoint[]; caption: string } {
  if (period === "fiestas") {
    // Orden cronológico: fiesta más antigua a la izquierda, más reciente a la derecha
    const allParties = [...parties].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
    return {
      points: allParties.map((party) => ({ label: partyName(party.eventTitle), steps: party.stepsCount })),
      caption: `pasos en tus ${allParties.length} fiestas`,
    };
  }
  if (period === "week") {
    // Semana de lunes a domingo, en hora de Montevideo.
    const today = new Date(now);
    const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
      new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(today),
    );
    const days = Array.from({ length: 7 }, (_, i) => new Date(now + (i - weekday) * DAY));
    const totals = new Map(days.map((d) => [dayKey(d), 0]));
    for (const party of parties) {
      const key = dayKey(new Date(party.startTime));
      if (totals.has(key)) totals.set(key, totals.get(key)! + party.stepsCount);
    }
    const label = (d: Date) => clean(new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone }).format(d));
    return {
      points: days.map((d) => ({
        label: clean(new Intl.DateTimeFormat("es-AR", { weekday: "short", timeZone }).format(d)).replace(/^\w/, (c) => c.toUpperCase()),
        steps: totals.get(dayKey(d)) ?? 0,
      })),
      caption: `pasos esta semana (${label(days[0])} – ${label(days[6])})`,
    };
  }
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now);
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    return d;
  });
  const totals = new Map(months.map((d) => [monthKey(d), 0]));
  for (const party of parties) {
    const key = monthKey(new Date(party.startTime));
    if (totals.has(key)) totals.set(key, totals.get(key)! + party.stepsCount);
  }
  return {
    points: months.map((d) => ({
      label: clean(new Intl.DateTimeFormat("es-AR", { month: "short", timeZone }).format(d)).replace(/^\w/, (c) => c.toUpperCase()),
      steps: totals.get(monthKey(d)) ?? 0,
    })),
    caption: "pasos por mes · últimos 6 meses",
  };
}

export default function DanceRankerPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { liveEvent, isAtVenue, attendanceConfirmed } = useDanceContext();
  const isAtLiveEvent = Boolean(liveEvent && (isAtVenue || attendanceConfirmed));
  const { parties, crews, isLoading, error, retry, rankings, isLoadingRankings, loadCrewRankings } = useDanceStats();
  const { windows, reread, isReading, result } = useStepsReread();
  const [period, setPeriod] = useState<Period>("fiestas");
  const [now] = useState(() => Date.now());

  const last = parties[0];
  useEffect(() => {
    if (last && crews.length) loadCrewRankings(crews, last.eventId);
  }, [last, crews, loadCrewRankings]);

  const totalSteps = parties.reduce((acc, party) => acc + party.stepsCount, 0);

  const lastDate = last ? new Date(last.startTime) : null;
  // "dom 26/10"
  const partyDate = lastDate
    ? `${clean(new Intl.DateTimeFormat("es-AR", { weekday: "short", timeZone }).format(lastDate))} ${new Intl.DateTimeFormat("es-AR", { day: "numeric", timeZone }).format(lastDate)}/${new Intl.DateTimeFormat("es-AR", { month: "numeric", timeZone }).format(lastDate)}`
    : "";
  const wasLastNight = lastDate ? now - lastDate.getTime() < 1.5 * DAY : false;

  const lastWindow = windows.find((item) => item.eventId === last?.eventId);
  const healthApp = platform() === "android" ? "Health Connect" : "Salud";

  const { points, caption } = buildChart(period, parties, now);
  const showList = period === "fiestas" && parties.length < CHART_FROM_PARTIES;

  if (isLoading) {
    return <DanceRankerSkeleton />;
  }

  return (
    <div className="dance-stats relative min-h-[100dvh] bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <ScreenHeader title="Dance stats" onBack={() => router.back()} className="lg:max-w-none lg:px-0" />

      <div className="relative mx-auto flex w-full max-w-2xl flex-col gap-[26px] px-5 pt-2.5 md:px-4 lg:max-w-none lg:px-0">
        {error ? (
          <div role="alert" className="dance-card p-6 text-center">
            <p className="m-0 text-base">No pudimos cargar tus estadísticas.</p>
            <Button variant="secondary" className="mt-4" onClick={retry}>Reintentar</Button>
          </div>
        ) : (
          <>
            {isAtLiveEvent && liveEvent && (
              <EventLiveRankingCard eventId={liveEvent.id} eventTitle={liveEvent.title} eventLocation={liveEvent.location} />
            )}

            {last ? (
              <div className="flex flex-col gap-[26px] lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
                <div className="flex min-w-0 flex-col gap-[26px]">
                  <div>
                    <LastPartyCard
                      label={wasLastNight ? "Anoche" : "Tu última fiesta"}
                      date={partyDate}
                      steps={last.stepsCount}
                      title={last.eventTitle}
                    />
                    <Reveal open={windows.length > 0}>
                      <RereadSteps
                        schedule={lastWindow && `${hour(lastWindow.fromMs)} a ${hour(lastWindow.toMs)}`}
                        label={`Volver a leer de ${healthApp}`}
                        isReading={isReading}
                        message={result ? rereadMessage(result, healthApp) : undefined}
                        onReread={reread}
                      />
                    </Reveal>
                  </div>

                  <DanceSection title={wasLastNight ? "Tus crews anoche" : "Tus crews esa noche"}>
                    {crews.map((crew) => (
                      <CrewNightCard key={crew.id} crew={crew} ranking={rankings[crew.id]} isLoading={isLoadingRankings} userId={user?.id} />
                    ))}
                    <div className="glass glass--clear mt-0.5 h-10 self-center rounded-full">
                      <Link
                        href="/match"
                        className="relative flex h-full items-center gap-2 rounded-full px-5 text-[14px] font-semibold text-accent before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="size-[15px]">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                        {crews.length ? "Unirte a otra crew" : "Unirte a una crew"}
                      </Link>
                    </div>
                  </DanceSection>
                </div>

                <div className="flex min-w-0 flex-col gap-[26px]">
                  <DanceSection title="Actividad">
                    <div className="dance-card px-4 pb-1 pt-3.5">
                      <div role="radiogroup" aria-label="Período" className="crews-switch view-switch flex items-stretch">
                        {([["fiestas", "Fiestas"], ["week", "Semana"], ["month", "Mes"]] as const).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={period === id}
                            onClick={() => setPeriod(id)}
                            className={cn(
                              "view-switch__option relative flex flex-1 cursor-pointer items-center justify-center text-[12.5px] font-semibold focus-visible:outline-2 focus-visible:outline-accent",
                              "before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']",
                              period !== id && "text-[#8E8E93] hover:text-[#F5F5F7]",
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {showList ? (
                        <PartyList parties={parties} />
                      ) : points.some((point) => point.steps > 0) ? (
                        <StepsChart key={period} points={points} caption={caption} />
                      ) : (
                        <p className="m-0 py-10 text-center text-[13.5px] text-[#8E8E93]">Sin pasos en este período.</p>
                      )}
                    </div>
                  </DanceSection>

                  <DanceSection title="Total histórico">
                    <TotalsRow steps={totalSteps} parties={parties.length} />
                  </DanceSection>
                </div>
              </div>
            ) : (
              <LastPartyCard label="Anoche" steps={0} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
