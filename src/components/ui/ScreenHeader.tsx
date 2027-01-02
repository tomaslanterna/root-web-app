import "./screen-header.css";
import type { ReactNode } from "react";
import { HeaderGlass } from "@/components/ui/HeaderGlass";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { cn } from "@/lib/utils";

interface ScreenHeaderProps {
  title: string;
  /** Título más corto para la barra de vidrio, si el entero no entra. */
  shortTitle?: string;
  /** Una línea chica debajo del título. */
  subtitle?: string;
  onBack: () => void;
  /** Campo de búsqueda, en el lugar del título (que queda solo para lectores de pantalla). */
  field?: ReactNode;
  /** Más filas del encabezado (pestañas). */
  children?: ReactNode;
  /** Ancho del encabezado, el mismo que el del contenido. */
  className?: string;
}

/**
 * Fondo y encabezado de las pantallas con botón de volver (Configuración y las suyas): botón redondo de vidrio y título
 * grande en la misma línea; al scrollear aparece la barra de vidrio con el título chico centrado. Va primero en la
 * pantalla, y el contenido adentro de un contenedor `relative`. Incluye el gesto de volver.
 */
export function ScreenHeader({ title, shortTitle, subtitle, onBack, field, children, className }: ScreenHeaderProps) {
  const width = cn("mx-auto w-full max-w-2xl px-4", className);
  return (
    <>
      <SectionGlow fixed />
      <header className="sticky top-0 z-30 w-full md:relative">
        <HeaderGlass />
        <div className={cn(width, "relative flex items-center gap-3 pb-3.5 pt-[calc(15px+var(--root-safe-top))] md:pt-6")}>
          <SwipeBack onBack={onBack} />
          <div className="glass glass--clear size-[42px] shrink-0 rounded-full">
            <button
              type="button"
              onClick={onBack}
              aria-label="Volver"
              className="relative flex size-full cursor-pointer items-center justify-center rounded-full text-[#F5F5F7] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[18px]">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
          </div>
          {field ? (
            <div className="min-w-0 flex-1 md:max-w-md">
              <h1 className="sr-only">{title}</h1>
              {field}
            </div>
          ) : (
            <>
              <div className="header-title-big min-w-0 flex-1">
                <h1 className="m-0 font-display text-[min(23px,5.9vw)] leading-tight tracking-[-0.005em] md:text-[30px]">{title}</h1>
                {subtitle && <p className="m-0 text-[11px] text-ink-3">{subtitle}</p>}
              </div>
              <span aria-hidden="true" className="header-title-small pointer-events-none absolute inset-x-16 bottom-3.5 top-[calc(15px+var(--root-safe-top))] flex items-center justify-center font-display text-[15px] leading-none">
                <span className="truncate leading-normal">{shortTitle ?? title}</span>
              </span>
            </>
          )}
        </div>
        {children && <div className={cn(width, "relative")}>{children}</div>}
      </header>
    </>
  );
}
