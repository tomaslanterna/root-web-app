"use client";

import { useEffect, useRef } from "react";
import { formatSteps } from "@/lib/crewRanking";
import { cn } from "@/lib/utils";

export interface StepsChartPoint {
  label: string;
  steps: number;
}

const BAR_MAX = 130;

/** Barras finas, la más alta en lima. Con más barras de las que entran, se desliza y arranca en lo más reciente. */
export function StepsChart({ points, caption }: { points: StepsChartPoint[]; caption: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const startX = useRef(0);
  const startLeft = useRef(0);
  const max = Math.max(...points.map((point) => point.steps), 0);
  // Los 7 días de la semana entran justos; más que eso (fiestas), cada barra con su ancho.
  const scrolls = points.length > 7;

  // Mantener el scroll del gráfico hacia la derecha mostrando lo más reciente
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let userHasScrolled = false;
    const onScroll = () => {
      if (el.scrollLeft < el.scrollWidth - el.clientWidth - 10) userHasScrolled = true;
    };
    const scrollToRight = () => {
      if (!userHasScrolled) el.scrollLeft = el.scrollWidth - el.clientWidth;
    };
    scrollToRight();
    const observer = new ResizeObserver(scrollToRight);
    observer.observe(el);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, [points.length]);

  const stopDragging = () => {
    dragging.current = false;
  };

  return (
    <div
      ref={scrollRef}
      onMouseDown={(e) => {
        if (!scrollRef.current) return;
        dragging.current = true;
        startX.current = e.pageX;
        startLeft.current = scrollRef.current.scrollLeft;
      }}
      onMouseLeave={stopDragging}
      onMouseUp={stopDragging}
      onMouseMove={(e) => {
        if (!dragging.current || !scrollRef.current) return;
        e.preventDefault();
        scrollRef.current.scrollLeft = startLeft.current - (e.pageX - startX.current) * 1.5;
      }}
      className={cn(
        "hide-scrollbar -mx-2 mt-4 select-none px-2 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        scrolls && "cursor-grab touch-pan-x overflow-x-auto overscroll-x-contain active:cursor-grabbing",
      )}
    >
      <div
        role="img"
        aria-label={`Gráfico de barras, ${caption}. ${points.map((point) => `${point.label} ${formatSteps(point.steps)}`).join(", ")}`}
        className={cn("flex items-end", scrolls ? "min-w-max gap-2" : "w-full gap-1")}
      >
        {points.map((point, index) => (
          <div key={`${point.label}-${index}`} className={cn("flex flex-col items-center", scrolls ? "w-14 shrink-0" : "min-w-0 flex-1")}>
            <span className={cn("text-[11px] font-semibold leading-none tabular-nums", point.steps === max ? "text-[#F5F5F7]" : "text-[#8E8E93]")}>
              {point.steps > 0 && formatSteps(point.steps)}
            </span>
            <span
              className={cn(
                "mt-2 w-2 rounded-full",
                point.steps === 0 ? "bg-white/[0.12]" : point.steps === max ? "bg-accent" : "bg-[rgba(245,245,247,0.45)]",
              )}
              style={{ height: point.steps ? Math.max(8, Math.round((point.steps / max) * BAR_MAX)) : 3 }}
            />
            <span className="mt-2.5 w-full truncate text-center text-[11px] leading-[1.3] text-[#8E8E93]">{point.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
