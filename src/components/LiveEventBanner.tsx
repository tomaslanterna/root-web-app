"use client";

import "@/components/events/home/home.css";
import "@/components/match/crews.css";
import React, { useEffect, useMemo, useState } from "react";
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
import { confirmedRecently, goingEventToday, stepsNotBelow, type PreviewEvent } from "@/lib/partyPreview";
import type { Event } from "@/types/events";
import { Reveal } from "@/components/ui/Reveal";
import { FindCrewSheet } from "@/components/match/finder/FindCrewSheet";

/** Miles con punto (1.015), como en la pantalla de bloqueo. */
const stepsFormat = new Intl.NumberFormat("es-UY");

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
  /** El listado de la home: de ahí sale la fiesta de hoy si live-status todavía no respondió y no hay nada guardado. */
  events?: readonly Event[];
}

export function LiveEventBanner({
  forcedMode,
  mockEvent,
  mockSteps,
  events,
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
  // Por imagen y no por fiesta: la guardada puede traer una URL firmada vencida, y la nueva sí carga.
  const [failedImage, setFailedImage] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  // Hasta que responda live-status (espera al GPS), la fiesta de hoy que ya se conoce. Solo se dibuja: los efectos de
  // la Live Activity siguen mirando `liveEvent`, así no la apagan ni la pisan mientras carga.
  const pending = !forcedMode && !liveEvent && !context.liveStatusResolved;
  const preview = pending ? context.partyPreview : null;
  const listed = useMemo(
    () => (pending && !preview && events ? goingEventToday(events, nowMs) : null),
    [pending, preview, events, nowMs],
  );
  const shownEvent: PreviewEvent | null = liveEvent ?? preview?.event ?? listed;
  const imageUrl = shownEvent?.bannerUrl || shownEvent?.cinematicBannerUrl || "";

  // Sin fiesta se apaga la Live Activity, pero solo cuando live-status ya respondió: al abrir la app `liveEvent` es null
  // hasta que llega la respuesta, y apagarla en ese instante borraba la que arrancó el nativo con los pasos del sensor
  // (después la página creaba otra con su contador, que arranca de los pasos del backend: "se quedaba sin pasos").
  const { liveStatusResolved } = context;
  useEffect(() => {
    if (!liveEvent && !forcedMode && liveStatusResolved) void stopLiveActivity();
  }, [liveEvent, forcedMode, liveStatusResolved]);

  const hasEvent = !!shownEvent;
  useEffect(() => {
    if (!hasEvent) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasEvent]);

  const eventStartForEffect = liveEvent ? parseEventRealDate(liveEvent.date) : null;
  const eventStartMsForEffect =
    eventStartForEffect && !Number.isNaN(eventStartForEffect.getTime())
      ? eventStartForEffect.getTime()
      : 0;
  // Desde cuándo cuentan tus pasos (tu llegada). La pantalla de bloqueo lee el sensor desde esa hora: tiene que ser la
  // misma que usa la app (usePedometer), si no sumaría los pasos de antes de llegar.
  const countingStartMsForEffect =
    !forcedMode && context.countingStartMs != null ? context.countingStartMs : eventStartMsForEffect;
  // Hora de fin del evento (Android apaga ahí el servicio de pasos; en iOS el banner pasa a "La fiesta terminó"). Sin end_date, inicio + 7 h; se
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

  // Los mismos lugares siempre montados: al llegar el evento (o irse) se abren y se cierran de a poco (Reveal).
  const nothing = (
    <>
      <Reveal open={false} className="z-[1]" />
      <Reveal open={false} />
      <Reveal open={false} />
    </>
  );
  if (!shownEvent) return nothing;

  const eventStart = parseEventRealDate(shownEvent.date);
  const eventEnd = shownEvent.endDate
    ? parseEventRealDate(shownEvent.endDate)
    : new Date(eventStart.getTime() + EVENT_DEFAULT_DURATION_MS);

  if (!forcedMode && !Number.isNaN(eventEnd.getTime()) && nowMs > eventEnd.getTime()) {
    return nothing;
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
  // 4) checking: El evento arrancó y live-status todavía no dijo si el usuario está en el predio. Hasta que responda se
  //    ve "En vivo" si te confirmaron ahí hace 15 min o menos; si no, el evento con la pastilla cargando.
  const mode: "before_start" | "started_away" | "dancing" | "checking" = forcedMode
    ? forcedMode
    : isBeforeStart
      ? "before_start"
      : !liveEvent
        ? "checking"
        : isAtVenue
          ? "dancing"
          : "started_away";

  const verified = mode !== "checking";
  const isLive = mode === "dancing" || (mode === "checking" && confirmedRecently(preview, nowMs));
  // Los pasos de ahora o, mientras se averigua, los que se veían la última vez. Al verificar no bajan: el contador
  // arranca de los del backend, que van unos segundos atrás, y alcanza a los del sensor enseguida.
  const shownSteps =
    mode === "dancing" && !forcedMode
      ? stepsNotBelow(totalSessionSteps, context.partyPreview, shownEvent.id)
      : mode === "dancing"
        ? totalSessionSteps
        : (preview?.steps ?? 0);

  const targetHref = isLive ? "/dance-ranker" : eventPath(shownEvent);
  const startHour = formatStartHour(shownEvent.date);

  // Solo los imprescindibles: sin ubicación no se detecta la llegada y sin actividad física no se cuentan pasos.
  // Salud es un respaldo (reloj, Health Connect): no se insiste con ella en cada fiesta.
  const missing = forcedMode || !verified ? [] : permissionsState.missing.filter((kind) => kind !== "health");
  const fixable = missing.find((kind) => permissionsState.canFix(kind));

  return (
    <>
    <Reveal open className="z-[1]">
    <Link
      href={targetHref}
      aria-label={`${shownEvent.title}.`}
      className="glass group flex items-center gap-3 w-full h-[64px] my-2.5 pl-2 pr-2.5 rounded-[20px] text-ink active:scale-[1.015] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {/* 1. Afiche */}
      <div className="relative size-11 shrink-0 rounded-[13px] overflow-hidden bg-white/[0.06]">
        {imageUrl && imageUrl !== failedImage ? (
          <img
            src={imageUrl}
            alt=""
            onError={() => setFailedImage(imageUrl)}
            className="size-full object-cover"
          />
        ) : (
          <div className="size-full flex items-center justify-center text-accent">
            <Music className="size-4" aria-hidden="true" />
          </div>
        )}
        <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.2)]" />
      </div>

      {/* 2. Nombre y, según el estado, "En vivo" (en la fiesta) o la hora (antes de ir). Ya arrancada y sin llegar: solo el nombre. */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-[3px]">
        {/* En el teléfono, la misma letra sin expandir: el ancho de "Destacados" cortaba casi todos los nombres. */}
        <h3
          className={`m-0 font-display text-[13px] leading-[1.1] text-[#F5F5F7] [overflow-wrap:anywhere] max-md:[font-stretch:100%] md:text-[15px] ${
            mode === "started_away" ? "line-clamp-3" : "line-clamp-2"
          }`}
        >
          {shownEvent.title}
        </h3>
        {isLive ? (
          <span className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-none text-live-ink">
            <span className="relative flex size-2 shrink-0" aria-hidden="true">
              <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-live opacity-75" />
              <span className="relative inline-flex rounded-full size-2 bg-live" />
            </span>
            En vivo
          </span>
        ) : mode === "before_start" ? (
          <span className="flex items-center gap-1 text-[12.5px] leading-none text-[#AEAEB2]">
            <Clock className="size-3 shrink-0" aria-hidden="true" />
            Empieza {startHour}
          </span>
        ) : mode === "checking" ? (
          <span className="text-[12.5px] leading-none text-[#AEAEB2]">Actualizando…</span>
        ) : null}
      </div>

      {/* 3. Pastilla: pasos, "¡No te lo pierdas!", cuenta regresiva o, sin confirmar, cargando. */}
      {mode === "checking" && !isLive ? (
        <span className="live-pill shrink-0" aria-hidden="true">
          <Loader2 className="size-4 animate-spin opacity-70" />
        </span>
      ) : (
        <span className="live-pill shrink-0" data-tone={mode === "started_away" ? "live" : "lime"}>
          {isLive ? (
            <span>
              <span className="tabular-nums">{stepsFormat.format(shownSteps)}</span> pasos
            </span>
          ) : mode === "started_away" ? (
            "¡No te lo pierdas!"
          ) : (
            <span className="tabular-nums">{mounted ? formatCountdown(msUntilStart) : "02:14:45"}</span>
          )}
          <ChevronRight className="size-3.5 -mr-1 ml-0.5 opacity-70" aria-hidden="true" />
        </span>
      )}
    </Link>
    </Reveal>
    {/* Sale desde atrás del banner recién cuando live-status confirma que estás ahí. */}
    <Reveal open={mode === "dancing"}>
      <FindMyCrewButton eventId={shownEvent.id} />
    </Reveal>
    <Reveal open={missing.length > 0}>
      {missing.length > 0 && <div
        role="status"
        className="-mt-1 mb-2.5 flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2.5 text-ink"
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
      </div>}
    </Reveal>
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
      <div className="glass crews-glass crew-glass-btn crew-glass-btn--wide mb-2.5 w-full">
        <button
          type="button"
          onClick={() => void finder.open()}
          disabled={finder.isLoading}
          className="relative flex size-full items-center justify-center gap-2 rounded-[inherit] px-4 text-[15px] font-semibold disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {finder.isLoading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="size-4" strokeWidth={2.4} aria-hidden="true" />
          )}
          {finder.failed ? "No pudimos cargar tus crews. Reintentar" : "Encontrar a mi crew"}
        </button>
      </div>
      <FindCrewSheet
        open={!!finder.choices}
        onClose={finder.close}
        choices={finder.choices ?? []}
        onChoose={finder.choose}
      />
    </>
  );
}
