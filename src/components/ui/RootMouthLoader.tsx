"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  LIP_STROKE,
  MOUTH_EXIT_MS,
  MOUTH_EXIT_SCALE,
  MOUTH_VIEWBOX,
  isMouthFormed,
  pullFrame,
  refreshFrame,
  stillFrame,
  type MouthFrame,
} from "@/lib/rootMouth";

interface RootMouthLoaderProps {
  /** Cuánto se tiró, de 0 a 1: la raya tenue se dibuja de izquierda a derecha. */
  progress: number;
  /** Cargando: la raya se llena de derecha a izquierda, se dobla en la boca de root y se queda quieta. */
  active: boolean;
  /** Terminó de cargar: la boca se achica y se desvanece (no vuelve a ser raya). */
  leaving?: boolean;
  /** Ancho en px; el alto sale de la proporción del dibujo. */
  width?: number;
  className?: string;
}

interface Paths {
  dim: SVGPathElement;
  fill: SVGPathElement;
  lip: SVGPathElement;
}

function apply(frame: MouthFrame, { dim, fill, lip }: Paths) {
  for (const path of [dim, fill]) {
    path.setAttribute("d", frame.mainD);
    path.setAttribute("stroke-width", String(frame.stroke));
  }
  dim.setAttribute("stroke-dashoffset", String(frame.dimOffset));
  dim.setAttribute("stroke-opacity", String(frame.dimOpacity));
  fill.setAttribute("stroke-dasharray", frame.fillDash);
  fill.setAttribute("stroke-dashoffset", String(frame.fillOffset));
  fill.setAttribute("stroke-opacity", String(frame.fillOpacity));
  lip.setAttribute("stroke-dasharray", frame.lipDash);
  lip.setAttribute("stroke-dashoffset", String(frame.lipOffset));
  lip.setAttribute("stroke-opacity", String(frame.lipOpacity));
}

/**
 * Loader de la boca de root, al estilo del de Amazon. Mientras se tira es una raya tenue que se dibuja; al cargar, la
 * animación corre con requestAnimationFrame escribiendo los atributos del SVG (sin re-render de React por cuadro) y se
 * frena apenas la boca queda armada. Con `prefers-reduced-motion` muestra la boca armada. Geometría y tiempos en
 * `src/lib/rootMouth.ts`.
 */
export function RootMouthLoader({ progress, active, leaving = false, width = 60, className }: RootMouthLoaderProps) {
  const dimRef = useRef<SVGPathElement>(null);
  const fillRef = useRef<SVGPathElement>(null);
  const lipRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const dim = dimRef.current;
    const fill = fillRef.current;
    const lip = lipRef.current;
    if (!dim || !fill || !lip) return;
    const paths = { dim, fill, lip };
    // Al irse queda el último cuadro (la boca armada) y solo se achica y desvanece con CSS.
    if (leaving) return;
    if (!active) {
      apply(pullFrame(progress), paths);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(stillFrame(), paths);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      apply(refreshFrame(t), paths);
      if (!isMouthFormed(t)) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, leaving, progress]);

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
      style={{
        transform: leaving ? `scale(${MOUTH_EXIT_SCALE})` : undefined,
        opacity: leaving ? 0 : undefined,
        transition: leaving ? `transform ${MOUTH_EXIT_MS}ms ease-in, opacity ${MOUTH_EXIT_MS}ms ease-in` : undefined,
      }}
    >
      <path
        ref={dimRef}
        d={initial.mainD}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={initial.dimOffset}
        strokeOpacity={initial.dimOpacity}
        strokeWidth={initial.stroke}
      />
      <path
        ref={fillRef}
        d={initial.mainD}
        pathLength={1}
        strokeDasharray={initial.fillDash}
        strokeDashoffset={initial.fillOffset}
        strokeOpacity={initial.fillOpacity}
        strokeWidth={initial.stroke}
      />
      <path
        ref={lipRef}
        d={initial.lipD}
        pathLength={1}
        strokeDasharray={initial.lipDash}
        strokeDashoffset={initial.lipOffset}
        strokeOpacity={initial.lipOpacity}
        strokeWidth={LIP_STROKE}
      />
    </svg>
  );
}
