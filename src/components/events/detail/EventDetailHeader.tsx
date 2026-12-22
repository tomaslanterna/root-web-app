"use client";

import "./event-detail.css";
import { useEffect, useState, type RefObject } from "react";
import Image from "next/image";
import { ChevronLeft, Share } from "lucide-react";
import { cn } from "@/lib/utils";

interface EventDetailHeaderProps {
  title: string;
  /** "Martes 29 dic · Open Park". */
  subtitle: string;
  /** Afiche para la miniatura; null si no cargó. */
  flyer: string | null;
  /** Título de la portada: cuando sale de pantalla aparece el header compacto. */
  titleRef: RefObject<HTMLElement | null>;
  onBack: () => void;
  onShare: () => void;
}

const roundButton =
  "relative flex size-10 items-center justify-center rounded-full text-[#F5F5F7] before:absolute before:-inset-0.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent";

/** Volver y Compartir flotando sobre la portada; al scrollear, header compacto con la miniatura y el título. */
export function EventDetailHeader({ title, subtitle, flyer, titleRef, onBack, onShare }: EventDetailHeaderProps) {
  const [compact, setCompact] = useState(false);
  // Apenas el afiche llega a la barra de estado se tapa esa franja, así no se mezcla con la hora.
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setScrolled(window.scrollY > 24);
      const cover = titleRef.current;
      // Desde 768 px el header va debajo del menú flotante, así que tapa más.
      if (cover) setCompact(cover.getBoundingClientRect().bottom < (window.innerWidth >= 768 ? 146 : 90));
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [titleRef]);

  const fade = "transition-opacity duration-200 motion-reduce:transition-none";

  return (
    <header className="fixed inset-x-0 top-0 z-40 pointer-events-none lg:hidden">
      <div
        aria-hidden="true"
        className={cn("event-header__bg absolute inset-x-0 top-0 h-[var(--root-safe-top)]", fade, scrolled && !compact ? "opacity-100" : "opacity-0")}
      />
      <div aria-hidden="true" className={cn("event-header__bg absolute inset-0", fade, compact ? "opacity-100" : "opacity-0")} />
      <div className="relative mx-auto flex w-full max-w-3xl items-center gap-2.5 px-4 pt-[var(--event-top)] pb-3.5 md:px-12 md:pt-24">
        <span className="glass shrink-0 rounded-full">
          <button type="button" aria-label="Volver" onClick={onBack} className={cn(roundButton, "pointer-events-auto")}>
            <ChevronLeft className="size-[20px] -ml-0.5" aria-hidden="true" />
          </button>
        </span>
        {/* Repite el título de la portada: el lector de pantalla ya lo leyó. */}
        <div aria-hidden="true" className={cn("flex min-w-0 flex-1 items-center gap-2.5", fade, compact ? "opacity-100" : "opacity-0")}>
          <span className="relative size-[34px] shrink-0 overflow-hidden rounded-[8px] bg-[#16161A]">
            {flyer && <Image src={flyer} alt="" fill sizes="34px" className="object-cover" />}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="font-display truncate text-[13px] leading-[1.25] text-[#F5F5F7]">{title}</span>
            <span className="truncate text-[12px] leading-[1.3] text-[#8E8E93]">{subtitle}</span>
          </span>
        </div>
        <span className="glass shrink-0 rounded-full">
          <button type="button" aria-label="Compartir" onClick={onShare} className={cn(roundButton, "pointer-events-auto")}>
            <Share className="size-[17px]" aria-hidden="true" />
          </button>
        </span>
      </div>
    </header>
  );
}
