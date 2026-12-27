import "./dance-stats.css";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { cn } from "@/lib/utils";

/** Mismas medidas que la pantalla, para que nada salte al cargar. */
export function DanceRankerSkeleton({ className }: { className?: string }) {
  const label = <div className="mx-1.5 h-[13px] w-36 rounded bg-white/10" />;
  return (
    <div
      aria-label="Cargando estadísticas de baile..."
      role="status"
      className={cn("dance-stats relative min-h-[100dvh] select-none bg-bg text-ink", className)}
    >
      <SectionGlow fixed />
      <div className="relative motion-safe:animate-pulse">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pb-3.5 pt-[calc(15px+var(--root-safe-top))] md:pt-6 lg:max-w-none lg:px-0">
          <div className="size-[42px] shrink-0 rounded-full bg-white/10" />
          <div className="h-5 w-44 rounded bg-white/10" />
        </div>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-[26px] px-5 pt-2.5 md:px-4 lg:grid lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:px-0">
          <div className="flex flex-col gap-[26px]">
            <div className="h-[157px] rounded-[26px] bg-white/[0.07]" />
            <div className="flex flex-col gap-2.5">
              {label}
              <div className="dance-card h-[127px]" />
              <div className="dance-card h-[127px]" />
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            {label}
            <div className="dance-card h-[158px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
