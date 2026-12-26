import React from "react";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { cn } from "@/lib/utils";

interface MatchSkeletonProps {
  className?: string;
}

export function MatchSkeleton({ className }: MatchSkeletonProps) {
  return (
    <div
      aria-label="Cargando crews..."
      role="status"
      className={cn(
        "flex flex-col min-h-[100dvh] bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16 select-none",
        className,
      )}
    >
      {/* Header fijo */}
      <header className="sticky top-0 z-30 w-full bg-bg border-b-[0.5px] border-white/10 md:relative md:border-b-0 md:bg-transparent">
        <SectionGlow className="-z-10 md:hidden" />
        <div className="w-full max-w-2xl mx-auto pl-5 pr-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center justify-between gap-3">
          <ScreenTitle>Crews</ScreenTitle>
          <div className="h-11 flex items-center">
            <div className="h-10 w-[132px] animate-pulse rounded-[20px] bg-white/[0.06]" />
          </div>
        </div>
      </header>

      {/* El fondo queda quieto: laten solo las piezas. */}
      <SectionGlow fixed />

      <div className="relative z-[1] w-full max-w-2xl mx-auto px-5 pt-[18px] flex flex-col animate-pulse">
        {/* Tus pasos */}
        <div className="h-[150px] rounded-[24px] bg-white/[0.06] px-5 pt-[18px]">
          <div className="h-3.5 w-24 rounded bg-white/10" />
          <div className="mt-4 h-11 w-44 rounded-lg bg-white/10" />
          <div className="mt-5 h-3.5 w-60 rounded bg-white/5" />
        </div>

        {/* Mis crews / Explorar */}
        <div className="mt-5 h-[34px] rounded-[10px] bg-white/[0.06]" />

        {/* Tus crews */}
        <div className="mt-7 h-4 w-28 rounded bg-white/10" />
        <div className="mt-3 flex flex-col gap-3">
          {[1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-[20px] bg-[#131316] py-3 pl-3 pr-4">
              <div className="size-14 shrink-0 rounded-2xl bg-white/[0.06]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="h-4 w-32 rounded bg-white/10" />
                <div className="h-3 w-40 rounded bg-white/5" />
              </div>
              <div className="h-5 w-16 shrink-0 rounded bg-white/10" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
