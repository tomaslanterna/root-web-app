"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { LIP_STROKE, MOUTH_VIEWBOX, pullFrame, refreshFrame, stillFrame, type MouthFrame } from "@/lib/rootMouth";

interface RootMouthLoaderProps {
  /** Cuánto se tiró, de 0 a 1: la raya se dibuja de izquierda a derecha. */
  progress: number;
  /** Cargando: la raya se vuelve la boca de root, aparece la pera y hace la "cara de asco" en loop. */
  active: boolean;
  /** Ancho en px; el alto sale de la proporción del dibujo. */
  width?: number;
  className?: string;
}

function apply(frame: MouthFrame, main: SVGPathElement, track: SVGPathElement, lip: SVGPathElement) {
  main.setAttribute("d", frame.mainD);
  main.setAttribute("stroke-width", String(frame.stroke));
  main.setAttribute("stroke-dashoffset", String(frame.fillOffset));
  track.setAttribute("d", frame.mainD);
  track.setAttribute("stroke-width", String(frame.stroke));
  track.setAttribute("stroke-opacity", String(frame.trackOpacity));
  lip.setAttribute("d", frame.lipD);
  lip.setAttribute("stroke-dasharray", frame.lipDash);
  lip.setAttribute("stroke-dashoffset", String(frame.lipOffset));
  lip.setAttribute("stroke-opacity", String(frame.lipOpacity));
}

/**
 * Loader de la boca de root (diseño "Natural v2"). Mientras se tira es una barra que se llena; al cargar, la animación
 * corre con requestAnimationFrame escribiendo los atributos del SVG, sin re-render de React por cuadro. Con
 * `prefers-reduced-motion` muestra la boca armada y quieta. Geometría y tiempos en `src/lib/rootMouth.ts`.
 */
export function RootMouthLoader({ progress, active, width = 60, className }: RootMouthLoaderProps) {
  const mainRef = useRef<SVGPathElement>(null);
  const trackRef = useRef<SVGPathElement>(null);
  const lipRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const main = mainRef.current;
    const track = trackRef.current;
    const lip = lipRef.current;
    if (!main || !track || !lip) return;
    if (!active) {
      apply(pullFrame(progress), main, track, lip);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) {
      apply(stillFrame(), main, track, lip);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      apply(refreshFrame((now - start) / 1000), main, track, lip);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, progress]);

  const initial = pullFrame(progress);
  return (
    <svg
      aria-hidden="true"
      viewBox={MOUTH_VIEWBOX}
      width={width}
      height={Math.round((width * 240) / 370)}
      className={cn("overflow-visible text-accent", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
      <path ref={trackRef} d={initial.mainD} strokeWidth={initial.stroke} strokeOpacity={initial.trackOpacity} />
      <path
        ref={mainRef}
        d={initial.mainD}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={initial.fillOffset}
        strokeWidth={initial.stroke}
      />
      <path ref={lipRef} d={initial.lipD} pathLength={1} strokeDasharray={initial.lipDash} strokeDashoffset={initial.lipOffset} strokeOpacity={initial.lipOpacity} strokeWidth={LIP_STROKE} />
    </svg>
  );
}
