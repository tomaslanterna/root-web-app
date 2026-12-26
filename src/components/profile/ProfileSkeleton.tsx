import React from "react";
import { HEADER_ACTION, HeaderCapsule } from "@/components/ui/HeaderCapsule";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { cn } from "@/lib/utils";

interface ProfileSkeletonProps {
  className?: string;
  /** Mismos botones que tendrá el header ya cargado, así nada se corre al terminar de cargar. */
  showBack?: boolean;
  isMine?: boolean;
}

export function ProfileSkeleton({ className, showBack = false, isMine = true }: ProfileSkeletonProps) {
  return (
    <div
      aria-label="Cargando perfil..."
      role="status"
      className={cn(
        "flex min-h-[100dvh] flex-col bg-bg pb-[calc(var(--root-mobile-nav-clearance)+1rem)] text-ink md:pb-16 select-none",
        className,
      )}
    >
      <SectionGlow fixed />
      {/* Header fijo idéntico al del perfil (sin latir) */}
      <header className="sticky top-0 z-30 w-full md:relative">
        <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] pl-5 pr-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3 lg:px-0 lg:pt-2 lg:pb-6">
          {showBack && <div className="glass glass--clear size-[42px] shrink-0 rounded-full" />}
          <ScreenTitle className="flex-1">Perfil</ScreenTitle>
          <HeaderCapsule clear>
            {Array.from({ length: isMine ? 3 : 2 }, (_, i) => <span key={i} className={HEADER_ACTION} />)}
          </HeaderCapsule>
        </div>
      </header>

      {/* Solo late lo que carga: el header queda fijo, igual que en el perfil ya cargado. */}
      <div className="relative flex flex-1 flex-col animate-pulse">

      {/* Info de usuario: Avatar circular (88px) + Detalles */}
      <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 pt-5 flex items-center gap-[18px] md:gap-10 md:pt-6 lg:px-0 lg:pt-4 lg:gap-0">
        {/* Avatar con anillo */}
        <div className="relative size-[88px] shrink-0 rounded-full overflow-hidden bg-surface-2 md:size-[128px] lg:size-[150px] lg:mx-[70px] ring-2 ring-accent/30 ring-offset-[3px] ring-offset-bg" />

        {/* Datos de usuario */}
        <div className="min-w-0 flex-1 flex flex-col gap-2 md:gap-4">
          <div className="flex flex-col gap-1">
            <div className="h-6 w-36 rounded-md bg-white/10" />
            <div className="h-4 w-24 rounded-md bg-white/5" />
            <div className="mt-1 flex flex-wrap gap-1.5">
              <div className="h-5 w-16 rounded-full bg-surface-2" />
              <div className="h-5 w-20 rounded-full bg-surface-2" />
            </div>
          </div>
          <div className="flex gap-[18px]">
            <div className="h-4 w-24 rounded bg-white/5" />
            <div className="h-4 w-20 rounded bg-white/5" />
          </div>
        </div>
      </div>

      {/* Pestañas (Posts / Insignias) */}
      <div className="mt-6 w-full max-w-3xl mx-auto lg:max-w-[935px] md:mt-10">
        <div role="tablist" className="flex border-b border-line md:justify-center md:gap-16">
          <div className="flex-1 h-12 flex items-center justify-center text-accent shadow-[inset_0_-2px_0_var(--color-accent)] md:flex-none md:w-32">
            <div className="size-5 rounded bg-accent/40" />
          </div>
          <div className="flex-1 h-12 flex items-center justify-center text-ink-3 md:flex-none md:w-24">
            <div className="size-5 rounded bg-white/10" />
          </div>
        </div>
      </div>

      {/* Grilla de publicaciones: 3 por fila, formato vertical 9:16 tal cual ProfilePostsGrid */}
      <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] pt-0.5 md:pt-1">
        <div className="grid grid-cols-3 gap-0.5 md:gap-1">
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={i}
              className="relative aspect-[9/16] overflow-hidden bg-surface-2 md:aspect-[3/4]"
            />
          ))}
        </div>
      </div>
      </div>

      {/* Botón flotante (+) en la esquina inferior derecha */}
      <div data-viewport-fixed="" className="fixed right-5 bottom-[calc(var(--root-mobile-nav-clearance)+0.75rem)] md:bottom-8 md:right-8 z-40 size-14 rounded-full bg-accent/40 shadow-[0_8px_30px_rgba(212,255,0,0.2)]" />
    </div>
  );
}
