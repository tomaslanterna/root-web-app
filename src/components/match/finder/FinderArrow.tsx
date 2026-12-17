"use client";

import { useRef } from "react";
import { useSmoothAngle } from "@/hooks/useSmoothHeading";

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
 * La flecha grande que apunta al amigo. La flecha y la N giran cuadro a cuadro (`--arrow-rot`, `--north-rot`, igual que
 * el radar): antes eran transiciones de CSS que se cortaban con cada lectura nueva y se movían a los saltos. El ángulo
 * va desenrollado (359° → 1° gira 2°, no 358°). UWB manda lecturas muy seguidas y algo ruidosas: se suavizan un poco más.
 */
export function FinderArrow({ angle, precise, heat, north = null }: FinderArrowProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useSmoothAngle(rootRef, angle, "--arrow-rot", { hold: true, tauMs: precise ? 180 : 160 });
  useSmoothAngle(rootRef, north, "--north-rot", { tauMs: 160 });

  const color = precise ? "var(--color-accent)" : "var(--color-ink)";
  return (
    <div ref={rootRef} className="relative mx-auto aspect-square w-full max-w-[300px]" aria-hidden="true">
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
        <span className="absolute inset-0 will-change-transform" style={{ transform: "rotate(calc(var(--north-rot, 0) * 1deg))" }}>
          <span
            className="absolute left-1/2 top-[7%] text-[12px] font-semibold text-ink-2"
            style={{ transform: "translateX(-50%) rotate(calc(var(--north-rot, 0) * -1deg))" }}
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
          className="absolute inset-[18%] will-change-transform"
          style={{ transform: "rotate(calc(var(--arrow-rot, 0) * 1deg))" }}
        >
          <path d="M50 6 L78 72 L50 58 L22 72 Z" fill={color} />
        </svg>
      )}
    </div>
  );
}
