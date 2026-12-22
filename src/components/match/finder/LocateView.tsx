"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { BellRing, MessageCircle, X } from "lucide-react";
import { LocateParticles, type ParticlesMood } from "@/components/match/finder/LocateParticles";
import { UwbDiagnosticsPanel } from "@/components/match/finder/UwbDiagnosticsPanel";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import type { CrewFinderView } from "@/hooks/useCrewFinder";
import { convergenceHint, formatAgo, gpsCalculating, gpsWithoutDirection, uwbBlocker, type FinderReading } from "@/lib/crewFinder";
import {
  DIRECTION_HOLD_MS,
  canSwapCopy,
  greenness,
  hapticFor,
  locateCopy,
  locateState,
  sideFor,
  verticalFor,
  type LocateHaptic,
  type LocatePhase,
  type LocateSide,
} from "@/lib/finderGuidance";
import { haptic } from "@/lib/haptics";
import type { CrewFinderMember } from "@/types/crewFinder";

interface LocateViewProps {
  finder: CrewFinderView;
  member: CrewFinderMember;
  crewId: string;
  name: string;
  onClose: () => void;
}

/** Lo que la pantalla recuerda entre renders: histéresis, la última dirección y cuándo cambió el texto. */
interface Memory {
  openedAt: number;
  phase: LocatePhase | null;
  side: LocateSide | null;
  /** La última dirección UWB; `bearing`, la misma en el mundo (brújula + ángulo) para girarla si se corta la señal. */
  held: { angle: number; at: number; bearing: number | null } | null;
  lead: string | null;
  lines: string[];
  copyPhase: LocatePhase | null;
  copyAt: number | null;
  cue: LocateHaptic | null;
  cueSeq: number;
}

const ROUND_BUTTON =
  "flex size-14 items-center justify-center rounded-full bg-[color-mix(in_srgb,currentColor_16%,transparent)] text-current transition-transform active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * "Localizar" (dic 2026), al estilo de "Buscar" en Encontrar: pantalla completa en negro con una O de puntos que busca
 * la señal UWB, se vuelve flecha con la dirección, pinta el fondo de lima cuando la tenés de frente ("adelante") y se
 * vuelve check a 1,2 m ("Acá"). Sin UWB (Android, web) guía con una flecha gris de GPS. Qué fase y qué texto va lo
 * decide `src/lib/finderGuidance.ts`; acá solo se pinta.
 */
export function LocateView({ finder, member, crewId, name, onClose }: LocateViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [debugTaps, setDebugTaps] = useState(0);
  /** El lado de la flecha tal como se dibuja (lo avisa `LocateParticles` en el cuadro en que cambia). */
  const [shownSide, setShownSide] = useState<LocateSide | null>(null);
  useNativeBackHandler(true, onClose);

  const reading = finder.readingFor(member);
  const diagnostics = finder.uwbDiagnostics(member);
  const uwbCapable = diagnostics.plugin && diagnostics.supported && !diagnostics.permissionDenied;
  const uwbBlocked = uwbCapable && (diagnostics.bluetooth === "off" || !!diagnostics.systemSuspended || !!diagnostics.error);
  const blocker = uwbBlocked ? uwbBlocker(diagnostics) : null;
  const friendFix = member.location ? { lat: member.location.lat, lng: member.location.lng, accuracy: member.location.accuracy } : null;
  const noCompass = reading.mode === "gps" && finder.heading === null && !!finder.myFix && !!friendFix;
  const gpsNoDirection = reading.mode !== "uwb" && (gpsWithoutDirection(reading) || reading.angle === null);
  const lastUwb = finder.lastUwb(member.userId);

  const [mem, setMem] = useState<Memory>(() => ({
    openedAt: finder.now,
    phase: null,
    side: null,
    held: null,
    lead: null,
    lines: [],
    copyPhase: null,
    copyAt: null,
    cue: null,
    cueSeq: 0,
  }));

  const state = locateState({
    reading,
    uwbCapable,
    friendLive: member.live,
    uwbBlocked,
    openForMs: finder.now - mem.openedAt,
    gpsNoDirection,
    heldAngle: mem.held,
    lastUwb,
    heading: finder.heading,
    nowMs: finder.now,
    previous: mem.phase,
  });
  // Con la señal cortada se muestra la última lectura UWB (sostenida), no el GPS.
  const shown: FinderReading = state.held ? { mode: "uwb", distance: state.held.distance, angle: state.angle, uncertainty: 0.1 } : reading;
  const locationDenied = finder.locationPermission === "denied" && shown.mode !== "uwb";
  // Se cortó con la flecha en pantalla (no solo con la distancia): "Seguí apuntando para donde estaba".
  const hadArrow = !!mem.held && !!lastUwb && lastUwb.at - mem.held.at <= DIRECTION_HOLD_MS;
  // Flecha de GPS mientras UWB sigue intentando: un punto que late junto al texto lo dice.
  const tryingUwb = state.phase === "gpsOnly" && uwbCapable && member.live && !uwbBlocked;
  // El texto, la vibración y el lima siguen a la flecha dibujada (la del giroscopio, al instante); hasta que el dibujo
  // avisa, el ángulo de React.
  const followArrow = state.phase === "direction" && state.angle !== null;
  const side = state.phase === "direction" && state.angle !== null ? (shownSide ?? sideFor(state.angle, mem.side)) : null;
  const fresh = locateCopy({
    phase: state.phase,
    name,
    reading: shown,
    side,
    uwbCapable,
    blocker,
    hint: shown.mode === "uwb" ? convergenceHint(finder.convergence(member.userId) ?? []) : null,
    trend: state.phase === "ranging" ? finder.trend(member.userId) : null,
    vertical: verticalFor(finder.uwbVertical(member.userId)),
    noCompass,
    calculating: member.live && !locationDenied && gpsCalculating({ reading: shown, me: finder.myFix, friend: friendFix }),
    ago: member.location ? formatAgo(Date.parse(member.location.at), finder.now) : null,
    hadArrow,
  });
  if (locationDenied) {
    fresh.lead = "root no tiene permiso de ubicación";
    fresh.lines = ["Activalo en Ajustes → root → Ubicación (“Mientras se usa la app”)."];
  }

  // Lo que cambió desde el render anterior (patrón de React para guardar algo del render previo, sin efectos).
  let next = mem;
  if (state.phase !== mem.phase || side !== mem.side) {
    const cue = hapticFor(mem.phase === null ? null : { phase: mem.phase, side: mem.side }, { phase: state.phase, side });
    next = { ...next, phase: state.phase, side, cue, cueSeq: cue ? mem.cueSeq + 1 : mem.cueSeq };
  }
  if (reading.mode === "uwb" && reading.angle !== null) {
    const held = mem.held;
    if (!held || Math.abs(held.angle - reading.angle) >= 2 || held.at !== finder.now) {
      const bearing = finder.heading === null ? null : (((finder.heading + reading.angle) % 360) + 360) % 360;
      next = { ...next, held: { angle: reading.angle, at: finder.now, bearing } };
    }
  }
  const copyChanged = fresh.lead !== mem.lead || fresh.lines.join("\n") !== mem.lines.join("\n");
  if (copyChanged && canSwapCopy({ lastSwapAt: mem.copyAt, nowMs: finder.now, fromPhase: mem.copyPhase, toPhase: state.phase })) {
    next = { ...next, lead: fresh.lead, lines: fresh.lines, copyPhase: state.phase, copyAt: finder.now };
  }
  if (next !== mem) setMem(next);

  // Vibración: una por cambio (de lado, quedar adelante, llegar).
  const { cue, cueSeq } = mem;
  useEffect(() => {
    if (cue) haptic(cue);
  }, [cue, cueSeq]);

  const lead = mem.copyAt === null ? fresh.lead : mem.lead;
  const lines = mem.copyAt === null ? fresh.lines : mem.lines;
  const shape = state.phase === "here" ? 2 : state.angle !== null ? 1 : 0;
  const mood: ParticlesMood =
    state.phase === "connecting" || state.phase === "weak" || state.phase === "ranging" || state.phase === "reconnecting"
      ? state.phase
      : state.phase === "notLive"
        ? "dim"
        : "steady";
  const g = greenness(state.phase, state.angle);
  const sent = finder.pingedRecently(member.userId);

  // `--locate-g` lo escribe solo el dibujo, en cada cuadro: si React también lo pusiera, al re-renderizar pisaría el
  // color que sigue a la flecha.
  const stageStyle = {
    color: "color-mix(in srgb, var(--color-on-accent) calc(var(--locate-g, 0) * 100%), var(--color-ink))",
  } as CSSProperties;

  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Buscando a ${name}`}
      className="fixed inset-0 z-[65] flex flex-col overflow-hidden bg-black"
      style={stageStyle}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-accent" style={{ opacity: "var(--locate-g, 0)" }} />

      <header className="relative flex items-start justify-between gap-3 px-6 pt-[calc(1rem+var(--root-safe-top))]">
        {/* 5 toques sobre el nombre abren el diagnóstico UWB (para las pruebas). */}
        <button type="button" onClick={() => setDebugTaps((n) => n + 1)} className="flex min-h-11 flex-col items-start pt-1 text-left">
          <span className="text-[14px] font-medium">Buscando a</span>
          <span className="max-w-[60vw] truncate text-[20px] font-semibold tracking-[-0.01em]">{name}</span>
        </button>
        <button type="button" onClick={onClose} aria-label="Cerrar" className={`${ROUND_BUTTON} size-11`}>
          <X className="size-5" strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      {debugTaps >= 5 && (
        <div className="relative z-10 mx-4 mt-2 max-h-[40dvh] overflow-y-auto text-ink">
          <UwbDiagnosticsPanel diagnostics={diagnostics} blocker={uwbBlocker(diagnostics)} />
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <LocateParticles
          shape={shape}
          angle={state.angle}
          liveAngle={state.phase === "direction" ? () => finder.liveArrow(member.userId) : undefined}
          heading={finder.heading}
          mood={mood}
          muted={state.phase === "gpsOnly"}
          fade={state.held && state.phase !== "reconnecting" ? state.held.fade : 0}
          greenness={g}
          followArrow={followArrow}
          onSide={setShownSide}
          stageRef={stageRef}
          className="aspect-square w-[min(84vw,44dvh,380px)]"
        />
      </div>

      <div className="relative flex flex-col gap-1.5 px-6" aria-live="polite">
        {fresh.distance && (
          <span className="num-display text-[58px] leading-none tabular-nums">{fresh.distance}</span>
        )}
        {fresh.indication && <span className="text-[34px] font-medium leading-[1.1] tracking-[-0.02em]">{fresh.indication}</span>}
        {fresh.indication && fresh.lines.length > 0 && (
          <span className="text-[17px] font-medium leading-snug">{fresh.lines.join(" ")}</span>
        )}
        {!fresh.indication && lead && (
          <div className="flex flex-col gap-0.5 pt-1 text-[17px] leading-snug">
            <span className="flex items-center gap-2 font-semibold">
              {tryingUwb && (
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-accent motion-safe:animate-[finder-breathe_1.4s_ease-in-out_infinite]"
                />
              )}
              {lead}
            </span>
            {lines.map((line) => (
              <span key={line} className="opacity-75">
                {line}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="relative flex items-center justify-between px-6 pb-[calc(1.75rem+var(--root-safe-bottom,0px))] pt-6">
        {member.live ? (
          <button
            type="button"
            onClick={() => void finder.ping(member.userId).catch(() => undefined)}
            disabled={sent}
            aria-label={sent ? `Ya le avisaste a ${name}` : `Avisarle a ${name} que lo estás buscando`}
            className={`${ROUND_BUTTON} disabled:opacity-50`}
          >
            <BellRing className="size-6" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void finder.ping(member.userId).catch(() => undefined)}
            disabled={sent}
            className="flex h-14 items-center gap-2.5 rounded-full bg-accent pl-[18px] pr-[22px] text-[17px] font-semibold text-on-accent transition-transform active:scale-95 disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <BellRing className="size-[22px]" aria-hidden="true" />
            {sent ? "Avisado" : "Avisarle"}
          </button>
        )}
        <Link href={`/chat/squad/${crewId}`} aria-label="Abrir el chat de la crew" className={ROUND_BUTTON}>
          <MessageCircle className="size-6" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
