"use client";

import { Avatar } from "@/components/ui/Avatar";
import { bearingDegrees, distanceMeters, formatDistance, radarPoint, screenAngle, type FinderFix } from "@/lib/crewFinder";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

/** Radio útil del radar, en % del ancho (deja lugar para la foto y la distancia en el borde). */
const RADAR_RADIUS = 46;
/** Anillos de referencia, en metros. */
const RINGS = [10, 50, 150, 400];
/** Ancho del haz de "hacia dónde mirás". */
const BEAM_DEGREES = 50;

interface FinderRadarProps {
  me: FinderFix | null;
  heading: number | null;
  members: CrewFinderMember[];
  onSelect: (userId: string) => void;
  /** Barrido animado (la pantalla de inicio, antes de compartir). */
  sweep?: boolean;
  /** Texto cuando todavía no hay ubicación propia (null: nada). */
  waitingLabel?: string | null;
}

/**
 * Radar de GPS: vos en el centro y cada amigo que comparte a su distancia (escala logarítmica, hasta 400 m) y rumbo.
 * Con brújula, gira con el teléfono (arriba = hacia donde mirás); sin brújula, el norte queda arriba.
 */
export function FinderRadar({ me, heading, members, onSelect, sweep = false, waitingLabel = "Buscando tu ubicación…" }: FinderRadarProps) {
  const located = me ? members.filter((m) => m.location) : [];
  const north = heading === null ? 0 : screenAngle(0, heading);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[min(420px,52dvh)]">
      {sweep && (
        <span
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden rounded-full motion-safe:animate-[finder-sweep_3.6s_linear_infinite]"
          style={{ background: "conic-gradient(from 0deg, rgba(212,255,0,0) 0deg, rgba(212,255,0,0) 290deg, rgba(212,255,0,0.22) 360deg)" }}
        />
      )}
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
      {/* Una línea de vos a cada amigo. */}
      {located.length > 0 && (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full">
          {located.map((member) => {
            const loc = member.location!;
            const angle = heading === null ? bearingDegrees(me!, loc) : screenAngle(bearingDegrees(me!, loc), heading);
            const point = radarPoint(distanceMeters(me!, loc), angle);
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
      <span aria-hidden="true" className="absolute left-1/2 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_0_6px_rgba(212,255,0,0.18)]" />
      {/* Norte: gira con la brújula. */}
      <span aria-hidden="true" className="absolute inset-0 transition-transform duration-300" style={{ transform: `rotate(${north}deg)` }}>
        <span
          className="absolute left-1/2 top-1 text-[11px] font-semibold text-ink-3"
          style={{ transform: `translateX(-50%) rotate(${-north}deg)` }}
        >
          N
        </span>
      </span>
      {!me && waitingLabel && (
        <p className="absolute inset-x-6 top-[58%] m-0 text-center text-[13px] text-ink-2">{waitingLabel}</p>
      )}
      {located.map((member) => {
        const loc = member.location!;
        const distance = distanceMeters(me!, loc);
        // Si la distancia es menor que el error de las dos lecturas, decir el número sería mentir.
        const uncertainty = me!.accuracy + loc.accuracy;
        const label = distance <= uncertainty ? `< ${formatDistance(uncertainty)}` : formatDistance(distance);
        const angle = heading === null ? bearingDegrees(me!, loc) : screenAngle(bearingDegrees(me!, loc), heading);
        const point = radarPoint(distance, angle);
        return (
          <button
            key={member.userId}
            type="button"
            onClick={() => onSelect(member.userId)}
            aria-label={`Buscar a ${member.name || member.username}, a ${label}`}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 transition-[left,top] duration-700 ease-out focus-visible:outline-2 focus-visible:outline-accent rounded-full"
            style={{ left: `${50 + point.x * RADAR_RADIUS}%`, top: `${50 - point.y * RADAR_RADIUS}%` }}
          >
            <span className={cn("rounded-full p-[2px]", member.live ? "bg-accent" : "bg-line-strong")}>
              <Avatar src={member.avatarUrl ?? undefined} fallback={(member.name || member.username || "?").charAt(0).toUpperCase()} size="sm" />
            </span>
            <span className="num-mono rounded-full bg-bg/80 px-1.5 text-[11px] text-ink">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
