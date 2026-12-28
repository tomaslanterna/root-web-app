"use client";

import "./home.css";
import "@/components/settings/settings.css";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Megaphone } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import { cn } from "@/lib/utils";

/** Tarjeta "¿Organizás un evento?" bajo los destacados. Toda la tarjeta abre la hoja de organizadores. */
export function OrganizerCta({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="org-cta flex items-center gap-3 px-3 max-[380px]:gap-2 max-[380px]:px-[9px] text-left active:scale-[0.99] transition-transform motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer"
    >
      <span className="org-cta__icon shrink-0 flex items-center justify-center" aria-hidden="true">
        <Megaphone className="size-[19px]" strokeWidth={2.2} />
      </span>
      <span className="min-w-0 flex-1 flex flex-col gap-px">
        <span className="text-[15px] font-semibold leading-tight text-[#F5F5F7] truncate">¿Organizás un evento?</span>
        <span className="text-[13px] max-[380px]:text-[12px] leading-tight text-[#8E8E93] truncate">Publicalo y medí cómo te fue</span>
      </span>
      {/* Parte del mismo botón: un <button> adentro de otro no es válido. */}
      <span className="liquid-btn shrink-0 inline-flex items-center justify-center" aria-hidden="true">
        Publicar
      </span>
    </button>
  );
}

const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const BENEFITS: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <><path d="M4 8a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v2.5a1.5 1.5 0 0 0 0 3V16a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-2.5a1.5 1.5 0 0 0 0-3z" /><path d="M14 6v12" strokeDasharray="2 2" /></>,
    title: "Más gente comprando tu entrada",
    text: "Desde la agenda, directo a tu link de venta",
  },
  {
    icon: <><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19c.7-3 2.9-4.6 5.5-4.6s4.8 1.6 5.5 4.6" /><circle cx="16.5" cy="8" r="2.6" /><path d="M16 13.2c2.4.1 4 1.6 4.6 4.3" /></>,
    title: "Mirá quién va",
    text: "Voy, crews y de qué zonas vienen",
  },
  {
    icon: <path d="M6 20v-6M12 20V5M18 20v-9" />,
    title: "Medí tu evento",
    text: "Pasos, hora pico y vs. tu fecha anterior",
  },
];

/** Datos fijos e ilustrativos (llevan el tag "EJEMPLO"): no salen de ningún evento. */
const SAMPLE_STATS = [
  ["248", "dijeron Voy"],
  ["31", "crews juntas"],
  ["03:00", "hora pico"],
];
/** Hora y alto de la barra en px (de 36). */
const SAMPLE_HOURS: [string, number][] = [["23", 6], ["00", 12], ["01", 20], ["02", 29], ["03", 36], ["04", 26], ["05", 14], ["06", 5]];
const SAMPLE_PEAK = "03";

function SampleNumbers() {
  return (
    <section aria-label="Tu evento, en números (ejemplo)" className="settings-card !rounded-[24px] px-[18px] pb-3.5 pt-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px] font-semibold">Tu evento, en números</span>
        <span className="flex h-5 items-center rounded-[6px] bg-white/[0.08] px-[7px] font-display text-[9px] leading-none tracking-[0.06em] text-[rgba(245,245,247,0.7)] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)]">
          Ejemplo
        </span>
      </div>
      <p className="m-0 mt-3 flex items-baseline gap-2.5">
        <span className="text-[38px] font-bold leading-[1.2] tracking-[-0.03em] text-accent">412</span>
        <span className="text-[14.5px] font-semibold">clics a tus entradas</span>
      </p>
      <div className="mt-3 flex gap-2.5 border-t-[0.5px] border-white/[0.08] pt-3">
        {SAMPLE_STATS.map(([value, label]) => (
          <p key={label} className="m-0 flex flex-1 flex-col gap-px">
            <span className="text-[21px] font-bold leading-[1.25] tracking-[-0.02em]">{value}</span>
            <span className="text-[12px] leading-[1.3] text-[rgba(245,245,247,0.5)]">{label}</span>
          </p>
        ))}
      </div>
      <div aria-hidden="true" className="mt-3 flex items-end gap-1.5">
        {SAMPLE_HOURS.map(([hour, height]) => (
          <span key={hour} className="flex flex-1 flex-col items-center gap-1.5">
            <span className={cn("w-full rounded-[5px]", hour === SAMPLE_PEAK ? "bg-accent" : "bg-accent/28")} style={{ height }} />
            <span className={cn("font-display text-[10px] leading-[1.2]", hour === SAMPLE_PEAK ? "text-accent" : "text-[rgba(245,245,247,0.4)]")}>{hour}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

/**
 * "Organizadores" (rediseño-organizadores/PROMPT.md de Emil): la hoja de la app a pantalla completa, con el fondo y el
 * título en línea de las pantallas. Lo primero que se entiende es que Root lleva gente a comprar entradas.
 */
export function OrganizerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const requireKyc = useRequireKyc();

  const publish = () => {
    onClose();
    // Mismo destino que tenía la tarjeta de organizadores ("Mandanos su información").
    requireKyc(() => router.push("/events/submit"));
  };

  const talk = () => {
    onClose();
    router.push("/support");
  };

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title="Organizadores"
      size="tall"
      className="org-sheet"
      backdrop={<SectionGlow className="-z-10" />}
      header={
        <div className="org-sheet__header flex items-center gap-3">
          <div className="glass glass--clear size-[42px] shrink-0 rounded-full">
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="relative flex size-full cursor-pointer items-center justify-center rounded-full text-[#F5F5F7] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <svg {...ICON} aria-hidden="true" className="size-[17px]">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <span aria-hidden="true" className="min-w-0 font-display text-[min(23px,5.9vw)] leading-tight tracking-[-0.005em] sm:text-[23px]">Organizadores</span>
        </div>
      }
      footer={
        <>
          <button
            type="button"
            onClick={publish}
            className="h-[54px] w-full cursor-pointer rounded-full bg-accent text-[16px] font-bold text-[#0A0A0D] transition-transform hover:bg-accent-hover active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Publicar un evento
          </button>
          <div className="glass glass--clear h-[50px] w-full rounded-full">
            <button
              type="button"
              onClick={talk}
              className="relative size-full cursor-pointer rounded-full text-[15px] font-semibold text-[#F5F5F7] focus-visible:outline-2 focus-visible:outline-accent"
            >
              Hablar con el equipo de Root
            </button>
          </div>
        </>
      }
    >
      <div className="px-3">
        <h3 className="m-0 px-1.5 font-display text-[min(25px,6.4vw)] leading-[1.04] text-accent sm:text-[25px]">
          Tu fiesta, frente <br />a tu escena
        </h3>
        <div className="mt-5">
          <SampleNumbers />
        </div>
        <ul className="m-0 mt-3.5 list-none px-1.5 py-0">
          {BENEFITS.map(({ icon, title, text }) => (
            <li key={title} className="flex items-center gap-3.5 border-b-[0.5px] border-white/[0.08] py-[11px] last:border-b-0">
              <span className="org-sheet__benefit-icon flex shrink-0 items-center justify-center" aria-hidden="true">
                <svg {...ICON} className="size-[19px]">{icon}</svg>
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[16px] font-semibold leading-tight text-[#F5F5F7]">{title}</span>
                <span className="text-[13.5px] leading-snug text-[rgba(245,245,247,0.5)]">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </GlassSheet>
  );
}
