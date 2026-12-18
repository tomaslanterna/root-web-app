"use client";

import { useRef, type CSSProperties } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { FINDER_POLL_MS } from "@/hooks/useCrewFinder";
import { useSmoothHeading } from "@/hooks/useSmoothHeading";
import { bearingDegrees, distanceMeters, formatDistance, gpsUncertainty, radarPoint, type FinderFix, type FinderReading } from "@/lib/crewFinder";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

/** Radio útil del radar, en % del ancho (deja lugar para la foto y la distancia en el borde). */
const RADAR_RADIUS = 46;
/** Anillos de referencia, en metros. */
const RINGS = [10, 50, 150, 400];
/** Ancho del haz de "hacia dónde mirás". */
const BEAM_DEGREES = 50;

/**
 * El mapa (norte, líneas y amigos) gira entero con la brújula; `--radar-rot` lo anima cuadro a cuadro useSmoothHeading.
 * Lo que tiene texto o fotos gira al revés para quedar derecho.
 */
const WORLD_ROTATION: CSSProperties = { transform: "rotate(calc(var(--radar-rot, 0) * -1deg))" };
const UPRIGHT: CSSProperties = { transform: "rotate(calc(var(--radar-rot, 0) * 1deg))" };

interface FinderRadarProps {
  me: FinderFix | null;
  heading: number | null;
  members: CrewFinderMember[];
  onSelect: (userId: string) => void;
  /** Barrido animado (la pantalla de inicio, antes de compartir). */
  sweep?: boolean;
  /** Texto cuando todavía no hay ubicación propia (null: nada). */
  waitingLabel?: string | null;
  /** Lectura de cada amigo (UWB exacto si hay, si no GPS con su error). Sin ella se calcula con el GPS. */
  readingFor?: (member: CrewFinderMember) => FinderReading;
}

/** Dónde va cada amigo y qué distancia se escribe: UWB manda; con GPS, "< N m" si está dentro del error. */
function placeMember(me: FinderFix, member: CrewFinderMember, readingFor?: (member: CrewFinderMember) => FinderReading) {
  const loc = member.location!;
  const bearing = bearingDegrees(me, loc);
  const reading = readingFor?.(member);
  if (reading?.mode === "uwb" && reading.distance !== null) {
    return { distance: reading.distance, bearing, label: formatDistance(reading.distance) };
  }
  const distance = distanceMeters(me, loc);
  const uncertainty =
    reading?.mode === "gps" && reading.uncertainty !== null
      ? reading.uncertainty
      : gpsUncertainty(me, { ...loc, at: Date.parse(loc.at) }, Date.now());
  // Si la distancia es menor que el error de las dos lecturas, decir el número sería mentir.
  return { distance, bearing, label: distance <= uncertainty ? `< ${formatDistance(uncertainty)}` : formatDistance(distance) };
}

/**
 * Radar de GPS: vos en el centro y cada amigo que comparte a su distancia (escala logarítmica, hasta 400 m) y rumbo.
 * Con brújula, gira con el teléfono (arriba = hacia donde mirás), suave y sin dar la vuelta larga al cruzar el norte;
 * sin brújula, el norte queda arriba. Los puntos se ubican por rumbo (norte arriba) dentro de una capa que gira toda
 * junta: al rotar el teléfono se mueven en arco con el radar, no en línea recta.
 */
export function FinderRadar({ me, heading, members, onSelect, sweep = false, waitingLabel = "Buscando tu ubicación…", readingFor }: FinderRadarProps) {
  const located = me ? members.filter((m) => m.location) : [];
  const rootRef = useRef<HTMLDivElement>(null);
  useSmoothHeading(rootRef, sweep ? null : heading);
  return (
    <div ref={rootRef} className="relative mx-auto aspect-square w-full max-w-[min(420px,52dvh)]">
      {/*
        Barrido como el de un radar: da una vuelta por cada consulta al backend (FINDER_POLL_MS), así lo que se ve
        girando es lo que de verdad pasa. Mathi (dic 2026) lo pidió también con el radar activo, no solo en el inicio.
      */}
      <span
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden rounded-full motion-safe:animate-[finder-sweep_linear_infinite]"
        style={{
          animationDuration: `${FINDER_POLL_MS}ms`,
          background:
            "conic-gradient(from 0deg, rgba(212,255,0,0) 0deg, rgba(212,255,0,0) 280deg, rgba(212,255,0,0.08) 330deg, rgba(212,255,0,0.32) 359deg, rgba(212,255,0,0.7) 360deg)",
        }}
      />
      {/* Anillos a distancias fijas (escala logarítmica, la misma que los puntos), con su distancia. */}
      {RINGS.map((meters) => {
        const radius = radarPoint(meters, 0).r * RADAR_RADIUS;
        return (
          <span
            key={meters}
            aria-hidden="true"
            className="absolute rounded-full border border-line"
            style={{ inset: `${50 - radius}%` }}
          >
            {!sweep && (
              <span className="num-mono absolute right-[14%] top-[14%] translate-x-1/2 -translate-y-1/2 text-[10px] text-ink-3">
                {formatDistance(meters)}
              </span>
            )}
          </span>
        );
      })}
      {/* Haz: hacia dónde mirás. Con brújula el radar gira con el teléfono, así que siempre apunta arriba. */}
      {heading !== null && !sweep && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full"
          style={{
            background: `conic-gradient(from ${-BEAM_DEGREES / 2}deg, rgba(212,255,0,0.30) 0deg, rgba(212,255,0,0.12) ${BEAM_DEGREES}deg, transparent ${BEAM_DEGREES}deg)`,
            maskImage: "radial-gradient(circle, black 0%, black 30%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(circle, black 0%, black 30%, transparent 70%)",
          }}
        />
      )}
      <span className="absolute inset-0" style={WORLD_ROTATION}>
      {/* Una línea de vos a cada amigo. */}
      {located.length > 0 && (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full">
          {located.map((member) => {
            const place = placeMember(me!, member, readingFor);
            const point = radarPoint(place.distance, place.bearing);
            return (
              <line
                key={member.userId}
                x1={50}
                y1={50}
                x2={50 + point.x * RADAR_RADIUS}
                y2={50 - point.y * RADAR_RADIUS}
                stroke={member.live ? "rgba(212,255,0,0.55)" : "rgba(255,255,255,0.25)"}
                strokeWidth={0.5}
                strokeDasharray="1.5 1.5"
                className="transition-all duration-700 ease-out"
              />
            );
          })}
        </svg>
      )}
      {/* Norte: arriba del mapa, gira con él. */}
      <span aria-hidden="true" className="absolute left-1/2 top-1 -translate-x-1/2">
        <span className="block text-[11px] font-semibold text-ink-3" style={UPRIGHT}>
          N
        </span>
      </span>
      {located.map((member) => {
        const { distance, bearing, label } = placeMember(me!, member, readingFor);
        const point = radarPoint(distance, bearing);
        return (
          <button
            key={member.userId}
            type="button"
            onClick={() => onSelect(member.userId)}
            aria-label={`Buscar a ${member.name || member.username}, a ${label}`}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-[left,top] duration-700 ease-out focus-visible:outline-2 focus-visible:outline-accent rounded-full"
            style={{ left: `${50 + point.x * RADAR_RADIUS}%`, top: `${50 - point.y * RADAR_RADIUS}%` }}
          >
            <span className="flex flex-col items-center gap-1" style={UPRIGHT}>
              <span className={cn("rounded-full p-[2px]", member.live ? "bg-accent" : "bg-line-strong")}>
                <Avatar src={member.avatarUrl ?? undefined} fallback={(member.name || member.username || "?").charAt(0).toUpperCase()} size="sm" />
              </span>
              <span className="num-mono rounded-full bg-bg/80 px-1.5 text-[11px] text-ink">{label}</span>
            </span>
          </button>
        );
      })}
      </span>
      <span aria-hidden="true" className="absolute left-1/2 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_0_6px_rgba(212,255,0,0.18)]" />
      {!me && waitingLabel && (
        <p className="absolute inset-x-6 top-[58%] m-0 text-center text-[13px] text-ink-2">{waitingLabel}</p>
      )}
      {me && located.length === 0 && !sweep && (
        <p className="absolute inset-x-6 top-[58%] m-0 text-center text-[13px] text-ink-2">Buscando a tu crew…</p>
      )}
    </div>
  );
}
