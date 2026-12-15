"use client";

import { useEffect, useRef, useState } from "react";
import { angleDelta } from "@/lib/crewFinder";
import { cn } from "@/lib/utils";

interface FinderArrowProps {
  /** Grados (0 = arriba, sentido horario). null: no se sabe la dirección (solo distancia). */
  angle: number | null;
  /** UWB: la flecha es exacta (color de acento). GPS: aproximada. */
  precise: boolean;
  /** 0 (lejos) a 1 (al lado): el pulso de "frío o caliente" cuando no hay dirección. */
  heat: number;
  /** Dónde queda el norte en la pantalla (grados). null: no se muestra (UWB no lo necesita). */
  north?: number | null;
}

/**
 * La flecha grande que apunta al amigo. El ángulo se acumula sin cortes (359° → 1° gira 2°, no 358°) para que la
 * transición de CSS no dé la vuelta entera.
 */
export function FinderArrow({ angle, precise, heat, north = null }: FinderArrowProps) {
  const [rotation, setRotation] = useState(angle ?? 0);
  const last = useRef<number | null>(angle);

  useEffect(() => {
    if (angle === null) return;
    const previous = last.current;
    last.current = angle;
    setRotation((current) => (previous === null ? angle : current + angleDelta(previous, angle)));
  }, [angle]);

  const color = precise ? "var(--color-accent)" : "var(--color-ink)";
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px]" aria-hidden="true">
      {/* Anillos que laten más rápido cuanto más cerca (sirven también sin dirección). */}
      <span
        className="absolute inset-0 rounded-full border border-line-strong motion-safe:animate-[finder-pulse_2.4s_ease-out_infinite]"
        style={{ animationDuration: `${Math.max(0.7, 2.4 - heat * 1.7)}s`, borderColor: precise ? "rgba(212,255,0,0.35)" : undefined }}
      />
      <span className="absolute inset-[14%] rounded-full bg-surface border border-line" />
      <span
        className="absolute inset-[30%] rounded-full transition-colors duration-500"
        style={{ background: `radial-gradient(circle, rgba(212,255,0,${0.08 + heat * 0.35}) 0%, transparent 70%)` }}
      />
      {north !== null && (
        <span className="absolute inset-0 transition-transform duration-300" style={{ transform: `rotate(${north}deg)` }}>
          <span
            className="absolute left-1/2 top-[7%] text-[12px] font-semibold text-ink-2"
            style={{ transform: `translateX(-50%) rotate(${-north}deg)` }}
          >
            N
          </span>
        </span>
      )}
      {angle === null ? (
        <span
          className="absolute inset-[38%] rounded-full motion-safe:animate-pulse"
          style={{ background: color, opacity: 0.25 + heat * 0.75 }}
        />
      ) : (
        <svg
          viewBox="0 0 100 100"
          className={cn("absolute inset-[18%] transition-transform ease-out", precise ? "duration-150" : "duration-500")}
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          <path d="M50 6 L78 72 L50 58 L22 72 Z" fill={color} />
        </svg>
      )}
    </div>
  );
}
