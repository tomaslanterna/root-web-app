"use client";

import React, { useEffect, useState } from "react";
import { debugLog } from "@/lib/debugLog";
import Link from "next/link";
import { Clock, Music, ChevronRight, TriangleAlert, Crosshair, Loader2 } from "lucide-react";
import { useDanceContext } from "@/context/DanceContext";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { stopLiveActivity, supportsLiveActivity, syncLiveActivity } from "@/lib/liveActivity";
import { eventPath } from "@/lib/eventPath";
import { useAppPermissions } from "@/hooks/useAppPermissions";
import { permissionsLabel } from "@/lib/permissionsPrompt";
import { EVENT_DEFAULT_DURATION_MS } from "@/lib/eventEnd";
import { useFindMyCrew } from "@/hooks/useFindMyCrew";
import { GlassSheet } from "@/components/ui/GlassSheet";

function formatStartHour(rawDate: string | Date): string {
  const parsed = parseEventRealDate(rawDate);
  if (Number.isNaN(parsed.getTime())) return "23:59";
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(parsed);
}

function formatCountdown(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = String(hours % 24).padStart(2, "0");
    return `${days}d ${remHours}:${minutes}:${seconds}`;
  }
  return `${String(hours).padStart(2, "0")}:${minutes}:${seconds}`;
}

export interface LiveEventBannerProps {
  forcedMode?: "before_start" | "started_away" | "dancing";
  mockEvent?: {
    id?: string;
    title: string;
    bannerUrl?: string;
    date?: string;
  };
  mockSteps?: number;
}

export function LiveEventBanner({
  forcedMode,
  mockEvent,
  mockSteps,
}: LiveEventBannerProps = {}) {
  const context = useDanceContext();
  const liveEvent = mockEvent
    ? {
        id: mockEvent.id || "preview-id",
        title: mockEvent.title,
        bannerUrl: mockEvent.bannerUrl,
        date: mockEvent.date || new Date().toISOString(),
        lineup: [],
      }
    : context.liveEvent;

  const isAtVenue = forcedMode ? forcedMode === "dancing" : context.isAtVenue;
  const totalSessionSteps = mockSteps ?? context.totalSessionSteps;

  // Permisos de la fiesta negados: aviso debajo del banner.
  const permissionsState = useAppPermissions(!forcedMode);
  const { holdPartyRequests } = permissionsState;

  const [mounted, setMounted] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setImageError(false);
  }, [liveEvent?.id]);

  // Sin fiesta se apaga la Live Activity, pero solo cuando live-status ya respondió: al abrir la app `liveEvent` es null
  // hasta que llega la respuesta, y apagarla en ese instante borraba la que arrancó el nativo con los pasos del sensor
  // (después la página creaba otra con su contador, que arranca de los pasos del backend: "se quedaba sin pasos").
  const { liveStatusResolved } = context;
  useEffect(() => {
    if (!liveEvent) {
      if (!forcedMode && liveStatusResolved) void stopLiveActivity();
      return;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [liveEvent, forcedMode, liveStatusResolved]);

  const eventStartForEffect = liveEvent ? parseEventRealDate(liveEvent.date) : null;
  const eventStartMsForEffect =
    eventStartForEffect && !Number.isNaN(eventStartForEffect.getTime())
      ? eventStartForEffect.getTime()
      : 0;
  // Desde cuándo cuentan tus pasos (tu llegada). La pantalla de bloqueo lee el sensor desde esa hora: tiene que ser la
  // misma que usa la app (usePedometer), si no sumaría los pasos de antes de llegar.
  const countingStartMsForEffect =
    !forcedMode && context.countingStartMs != null ? context.countingStartMs : eventStartMsForEffect;
  // Hora de fin del evento (solo la usa Android para apagar el servicio de pasos). Sin end_date, inicio + 7 h; se
  // manda siempre porque Android, si no viene, la calcula desde eventStartEpochMs, que ahora es tu llegada.
  const eventEndRaw = (liveEvent as { endDate?: string | null } | null)?.endDate;
  const eventEndParsed = eventEndRaw ? parseEventRealDate(eventEndRaw).getTime() : NaN;
  const eventEndMsForEffect = !Number.isNaN(eventEndParsed)
    ? eventEndParsed
    : eventStartMsForEffect > 0
      ? eventStartMsForEffect + EVENT_DEFAULT_DURATION_MS
      : undefined;
  const isBeforeStartForEffect = forcedMode
    ? forcedMode === "before_start"
    : eventStartMsForEffect > nowMs;
  const modeForEffect: "before_start" | "started_away" | "dancing" = forcedMode
    ? forcedMode
    : isBeforeStartForEffect
      ? "before_start"
      : isAtVenue
        ? "dancing"
        : "started_away";

  // Pantalla de bloqueo / Dynamic Island (Live Activity en iOS, notificación en curso en Android): SOLO mientras
  // estás en la fiesta, con los pasos. La de "antes de ir" (cuenta regresiva) y la de "ya arrancó y no fuiste" se
  // sacaron: esos estados se ven solo en el banner de la app.
  useEffect(() => {
    if (forcedMode) return; // No sobreescribir la Live Activity real con datos mock
    if (!liveEvent) return;
    if (!supportsLiveActivity()) return;

    if (modeForEffect !== "dancing") {
      void stopLiveActivity();
      return;
    }
    // Con la hoja de permisos del primer inicio abierta no se sincroniza: en iOS la Live Activity consulta el
    // podómetro (diálogo de Motion) y en Android pide ACTIVITY_RECOGNITION. Arranca apenas se responde la hoja.
    if (holdPartyRequests) return;

    void syncLiveActivity({
      eventId: liveEvent.id,
      eventTitle: liveEvent.title,
      startHourLabel: formatStartHour(liveEvent.date),
      venueLabel: liveEvent.location?.trim() || liveEvent.title,
      bannerUrl: liveEvent.bannerUrl,
      mode: "dancing",
      headerTitle: "EN VIVO",
      stepsCount: totalSessionSteps,
      subtitle: "",
      footerLabel: "Ver estadísticas de baile",
      eventStartEpochMs: countingStartMsForEffect,
    }, { eventEndEpochMs: eventEndMsForEffect })
      .then((res) => {
        debugLog("🔒 [LOCK SCREEN LIVE ACTIVITY]:", res);
      })
      .catch((err) => {
        console.warn("🔒 [LOCK SCREEN LIVE ACTIVITY ERROR]:", err);
      });
  }, [
    liveEvent,
    modeForEffect,
    totalSessionSteps,
    countingStartMsForEffect,
    eventEndMsForEffect,
    forcedMode,
    holdPartyRequests,
  ]);

  if (!liveEvent) return null;

  const eventStart = parseEventRealDate(liveEvent.date);
  const eventEnd = (liveEvent as { endDate?: string | null }).endDate
    ? parseEventRealDate((liveEvent as { endDate?: string }).endDate!)
    : new Date(eventStart.getTime() + EVENT_DEFAULT_DURATION_MS);

  if (!forcedMode && !Number.isNaN(eventEnd.getTime()) && nowMs > eventEnd.getTime()) {
    return null;
  }

  const rawMsUntilStart = !Number.isNaN(eventStart.getTime())
    ? eventStart.getTime() - nowMs
    : 0;

  const msUntilStart =
    forcedMode === "before_start" && rawMsUntilStart <= 0
      ? 2 * 3600 * 1000 + 14 * 60 * 1000 + 45 * 1000
      : rawMsUntilStart;

  const isBeforeStart = forcedMode
    ? forcedMode === "before_start"
    : msUntilStart > 0;

  // Estados:
  // 1) before_start: El evento todavía no arrancó (cuenta regresiva).
  // 2) started_away: El evento ya arrancó pero el usuario aún no llegó al predio.
  // 3) dancing: El evento arrancó y el usuario está en el predio (sumando pasos).
  const mode: "before_start" | "started_away" | "dancing" = forcedMode
    ? forcedMode
    : isBeforeStart
      ? "before_start"
      : isAtVenue
        ? "dancing"
        : "started_away";

  const targetHref = mode === "dancing" ? "/dance-ranker" : eventPath(liveEvent);
  const imageUrl =
    liveEvent.bannerUrl ||
    (liveEvent as { cinematicBannerUrl?: string }).cinematicBannerUrl ||
    "";
  const startHour = formatStartHour(liveEvent.date);

  // Solo los imprescindibles: sin ubicación no se detecta la llegada y sin actividad física no se cuentan pasos.
  // Salud es un respaldo (reloj, Health Connect): no se insiste con ella en cada fiesta.
  const missing = forcedMode ? [] : permissionsState.missing.filter((kind) => kind !== "health");
  const fixable = missing.find((kind) => permissionsState.canFix(kind));

  return (
    <>
    <Link
      href={targetHref}
      aria-label={`${liveEvent.title}.`}
      className="group flex items-center gap-2.5 sm:gap-3 w-full my-2.5 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-2xl bg-surface border border-line text-ink transition-[background-color,border-color,transform] duration-200 hover:bg-surface-2 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent motion-safe:animate-fade-in shadow-sm min-h-[52px]"
    >
      {/* 1. Flyer cuadrado compacto */}
      <div className="relative size-11 sm:size-12 shrink-0 rounded-xl overflow-hidden bg-surface-2 border border-line/60 shadow-inner">
        {imageUrl && !imageError ? (
          <img
            src={imageUrl}
            alt={liveEvent.title}
            onError={() => setImageError(true)}
            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="size-full flex items-center justify-center bg-gradient-to-br from-surface-2 to-surface text-accent">
            <Music className="size-4" aria-hidden="true" />
          </div>
        )}
      </div>

      {/* 2. Info central */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
        {mode === "dancing" ? (
          <>
            {/* Estado 3 (Cuando ya ingresó): punto rojo tintineando con "En vivo" */}
            <div className="flex items-center gap-1.5 text-xs leading-none">
              <span className="relative flex size-2 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-live opacity-75" />
                <span className="relative inline-flex rounded-full size-2 bg-live" />
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider text-live">
                En vivo
              </span>
            </div>
            {/* Abajo el nombre del evento */}
            <h3 className="text-xs sm:text-sm font-black text-ink uppercase tracking-tight truncate leading-tight">
              {liveEvent.title}
            </h3>
          </>
        ) : mode === "started_away" ? (
          <>
            {/* Estado 2 (Ya arrancó pero no está ahí): solo el nombre del evento (sin hora, sin textos debajo) */}
            <h3 className="text-xs sm:text-sm font-black text-ink uppercase tracking-tight truncate leading-tight">
              {liveEvent.title}
            </h3>
          </>
        ) : (
          <>
            {/* Estado 1 (Antes de ir a la fiesta): hora tal cual está ahora y abajo el nombre */}
            <div className="flex items-center gap-1.5 text-xs text-ink-2 leading-none">
              <Clock className="size-3 text-accent shrink-0" aria-hidden="true" />
              <span className="font-bold text-ink">{startHour}</span>
            </div>
            <h3 className="text-xs sm:text-sm font-black text-ink uppercase tracking-tight truncate leading-tight">
              {liveEvent.title}
            </h3>
          </>
        )}
      </div>

      {/* 3. Lado derecho */}
      <div className="flex items-center gap-1.5 shrink-0 pl-1 text-right">
        {mode === "dancing" ? (
          <>
            {/* Estado 3: pasos con la palabra "pasos" abajo y al lado chevron */}
            <div className="flex flex-col items-end justify-center">
              <span className="num-display text-lg sm:text-xl text-accent leading-none font-black tracking-tight">
                {totalSessionSteps.toLocaleString("en-US")}
              </span>
              <span className="text-[8px] sm:text-[9px] font-bold text-ink-2 uppercase tracking-wider mt-0.5">
                pasos
              </span>
            </div>
            <ChevronRight
              className="size-4 text-accent/80 group-hover:text-accent transition-colors shrink-0"
              aria-hidden="true"
            />
          </>
        ) : mode === "started_away" ? (
          <>
            {/* Estado 2: solo "¡No te lo pierdas!" donde estaba la cuenta regresiva en rojo */}
            <span className="text-xs sm:text-sm font-black uppercase tracking-tight text-live">
              ¡No te lo pierdas!
            </span>
            <ChevronRight
              className="size-4 text-live/80 group-hover:text-live transition-colors shrink-0"
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            {/* Estado 1: cuenta regresiva donde está */}
            <div className="flex flex-col items-end justify-center">
              <span className="num-display text-sm sm:text-base text-accent leading-none font-black tracking-tight font-mono">
                {mounted ? formatCountdown(msUntilStart) : "02:14:45"}
              </span>
              <span className="text-[8px] sm:text-[9px] font-bold text-ink-3 uppercase tracking-wider mt-0.5">
                comienza en
              </span>
            </div>
            <ChevronRight
              className="size-4 text-ink-3 group-hover:text-accent transition-colors shrink-0"
              aria-hidden="true"
            />
          </>
        )}
      </div>
    </Link>
    {mode === "dancing" && <FindMyCrewButton eventId={liveEvent.id} />}
    {missing.length > 0 && (
      <div
        role="status"
        className="-mt-1 mb-2.5 flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2.5 text-ink motion-safe:animate-fade-in"
      >
        <TriangleAlert className="size-4 shrink-0 text-live" aria-hidden="true" />
        <p className="m-0 min-w-0 flex-1 text-xs leading-snug text-ink-2">
          Activá {permissionsLabel(missing)} para que root detecte que llegaste y cuente tus pasos.
          {!fixable && " Lo podés hacer desde los Ajustes del teléfono."}
        </p>
        {fixable && (
          <button
            type="button"
            onClick={() => void permissionsState.fixPermission(fixable).catch(() => undefined)}
            className="h-9 shrink-0 rounded-full bg-accent px-3.5 text-xs font-bold text-on-accent active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Activar
          </button>
        )}
      </div>
    )}
    </>
  );
}

/**
 * Abajo del contador de pasos durante la fiesta: lleva a "Buscar a tu crew" (`?start=1`: si ya aceptaste compartir
 * antes, arranca sola y pide los permisos que falten; si no, la pantalla explica y los pide con un toque).
 */
function FindMyCrewButton({ eventId }: { eventId: string }) {
  const finder = useFindMyCrew(eventId);
  return (
    <>
      <button
        type="button"
        onClick={() => void finder.open()}
        disabled={finder.isLoading}
        className="-mt-1 mb-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 text-sm font-bold text-accent transition-[background-color,transform] duration-200 hover:bg-accent/15 active:scale-[0.99] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-safe:animate-fade-in"
      >
        {finder.isLoading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Crosshair className="size-4" aria-hidden="true" />
        )}
        {finder.failed ? "No pudimos cargar tus crews. Reintentar" : "Encontrar a mi crew"}
      </button>
      <GlassSheet open={!!finder.choices} onClose={finder.close} title="¿A qué crew buscás?">
        <ul className="m-0 flex list-none flex-col gap-2 p-0 pb-2">
          {(finder.choices ?? []).map((crew) => (
            <li key={crew.id}>
              <button
                type="button"
                onClick={() => finder.choose(crew.id)}
                className="flex w-full items-center justify-between gap-3 rounded-card border border-line bg-surface-2 px-4 py-3.5 text-left active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink">{crew.name}</span>
                  {crew.forEvent && <span className="block text-xs text-accent">En esta fiesta</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </GlassSheet>
    </>
  );
}
