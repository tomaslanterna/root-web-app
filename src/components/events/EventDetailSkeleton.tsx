import "./detail/event-detail.css";
import React from "react";
import { cn } from "@/lib/utils";

interface EventDetailSkeletonProps {
  className?: string;
}

export function EventDetailSkeleton({ className }: EventDetailSkeletonProps) {
  return (
    <div
      aria-label="Cargando evento..."
      role="status"
      className={cn("event-detail min-h-screen bg-bg text-ink pb-32 select-none motion-safe:animate-pulse", className)}
    >
      <div className="relative w-full max-w-3xl mx-auto md:px-8 md:pt-6">
        <div className="absolute inset-x-4 top-[var(--event-top)] flex justify-between pointer-events-none md:hidden">
          <div className="size-10 rounded-full bg-white/[0.08]" />
          <div className="size-10 rounded-full bg-white/[0.08]" />
        </div>
        {/* Afiche, en el mismo lugar que EventFlyerHero */}
        <div className="px-[30px] pt-[calc(var(--event-top)+52px)] md:pt-5">
          <div className="mx-auto aspect-[4/5] w-[min(100%,320px)] rounded-[22px] bg-[#16161A]" />
        </div>

        <div className="px-5 pt-[30px] md:px-0">
          <div className="h-7 w-4/5 rounded-lg bg-white/10" />
          <div className="mt-3 h-4 w-40 rounded bg-white/[0.06]" />
          <div className="mt-5 flex gap-1.5">
            <div className="h-8 w-[120px] rounded-full bg-white/[0.08]" />
            <div className="h-8 w-[110px] rounded-full bg-white/[0.08]" />
          </div>
          <div className="mt-[18px] h-5 w-44 rounded bg-white/[0.06]" />
          <div className="mt-6 h-3 w-16 rounded bg-accent/25" />
          <div className="mt-3 flex gap-3.5">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex w-16 justify-center">
                <div className="size-12 rounded-full bg-white/[0.08]" />
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Barra de entradas */}
      <div className="fixed inset-x-3 bottom-[var(--event-bar-bottom)] mx-auto h-[68px] max-w-[520px] rounded-[34px] bg-[#1A1A1D] lg:hidden" />
    </div>
  );
}
