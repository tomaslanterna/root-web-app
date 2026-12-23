"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  LENSES_EXIT_MS,
  LENSES_VIEWBOX,
  LENS_CENTER_Y,
  LENS_MARKS,
  SHINE_SLANT,
  exitFrame,
  lensesPath,
  pullFrame,
  refreshFrame,
  stillFrame,
  type LensesFrame,
} from "@/lib/rootLenses";

interface RootLensesLoaderProps {
  /** Cuánto se tiró, de 0 a 1: la raya lima se pinta de izquierda a derecha. */
  progress: number;
  /** Cargando: la raya se transforma en los lentes de root y el brillo los cruza hasta que termina. */
  active: boolean;
  /** Terminó de cargar: los lentes se cierran en la raya y desaparece. */
  leaving?: boolean;
  /** Ancho de la raya en px (los lentes ocupan el 70 %); el alto sale de la proporción del dibujo. */
  width?: number;
  className?: string;
}

const BAR_D = lensesPath(0);
const { x: VX, y: VY, width: VW, height: VH } = LENSES_VIEWBOX;

/** Banda del brillo: un degradé perpendicular a la inclinación de las rayitas del logo. */
function shineGradient(center: number, half: number) {
  const k = (2 * half) / (1 + SHINE_SLANT ** 2);
  return { x1: center - half, y1: 0, x2: center - half + k, y2: k * SHINE_SLANT };
}
const SHINE_BANDS = [
  { ...shineGradient(0, 105), peak: 1 },
  { ...shineGradient(-125, 24), peak: 0.8 },
];

/** Escala vertical alrededor de la raya. */
const squash = (scale: number) => `translate(0 ${LENS_CENTER_Y}) scale(1 ${scale}) translate(0 ${-LENS_CENTER_Y})`;

function apply(svg: SVGSVGElement, frame: LensesFrame) {
  const part = (name: string) => svg.querySelector(`[data-part="${name}"]`);
  const all = part("all");
  all?.setAttribute("transform", squash(frame.scaleY));
  all?.setAttribute("opacity", String(frame.opacity));
  part("dim")?.setAttribute("opacity", String(frame.dimOpacity));
  svg.querySelectorAll('[data-part="shape"]').forEach((shape) => shape.setAttribute("d", frame.shapeD));
  part("lenses")?.setAttribute("opacity", String(frame.shapeOpacity));
  const shine = part("shine");
  shine?.setAttribute("transform", `translate(${frame.shineX} 0)`);
  shine?.setAttribute("opacity", String(frame.shineOpacity));
  part("marks")?.setAttribute("transform", squash(frame.marksScaleY));
  svg.querySelectorAll('[data-part="mark"]').forEach((mark, i) => mark.setAttribute("opacity", String(frame.marks[i])));
}

/**
 * Loader de los lentes de root para el pull to refresh. La animación corre con requestAnimationFrame escribiendo los
 * atributos del SVG, sin re-render de React por cuadro. Con `prefers-reduced-motion` muestra los lentes quietos y se
 * van con un fundido. Geometría y tiempos en `src/lib/rootLenses.ts`.
 */
export function RootLensesLoader({ progress, active, leaving = false, width = 120, className }: RootLensesLoaderProps) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  // Segundos desde que se soltó: la salida arranca del cuadro en que estaba.
  const refreshedFor = useRef(0);

  useEffect(() => {
    if (!active && !leaving && svgRef.current) apply(svgRef.current, pullFrame(progress));
  }, [active, leaving, progress]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || (!active && !leaving)) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced && active) {
      apply(svg, stillFrame());
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      if (active) {
        refreshedFor.current = t;
        apply(svg, refreshFrame(t));
      } else if (reduced) {
        apply(svg, { ...stillFrame(), opacity: Math.max(0, 1 - (t * 1000) / LENSES_EXIT_MS) });
      } else {
        apply(svg, exitFrame(t, refreshedFor.current));
      }
      if (active || t * 1000 < LENSES_EXIT_MS) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, leaving]);

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      viewBox={`${VX} ${VY} ${VW} ${VH}`}
      width={width}
      height={(width * VH) / VW}
      className={cn("overflow-visible text-accent", className)}
      fill="currentColor"
    >
      <defs>
        {SHINE_BANDS.map(({ peak, ...line }, i) => (
          <linearGradient key={i} id={`${id}-band-${i}`} gradientUnits="userSpaceOnUse" {...line}>
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.35" stopColor="#fff" stopOpacity={peak * 0.75} />
            <stop offset="0.5" stopColor="#fff" stopOpacity={peak} />
            <stop offset="0.65" stopColor="#fff" stopOpacity={peak * 0.75} />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        ))}
        <clipPath id={`${id}-clip`}>
          <path data-part="shape" d={BAR_D} />
        </clipPath>
        {/* Las rayitas son huecos: se ve el fondo, sea del color que sea. */}
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={VX - 10} y={VY - 10} width={VW + 20} height={VH + 20}>
          <rect x={VX - 10} y={VY - 10} width={VW + 20} height={VH + 20} fill="#fff" />
          <g data-part="marks" fill="#000">
            {LENS_MARKS.map((mark) => (
              <path key={mark.at} data-part="mark" d={mark.d} opacity={0} />
            ))}
          </g>
        </mask>
      </defs>
      <g data-part="all">
        <path data-part="dim" d={BAR_D} opacity={0} />
        <g data-part="lenses" opacity={0} mask={`url(#${id}-mask)`}>
          <path data-part="shape" d={BAR_D} />
          <g clipPath={`url(#${id}-clip)`}>
            <g data-part="shine" opacity={0}>
              {SHINE_BANDS.map((_, i) => (
                <rect key={i} x={-900} y={VY - 10} width={1800} height={VH + 20} fill={`url(#${id}-band-${i})`} />
              ))}
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
