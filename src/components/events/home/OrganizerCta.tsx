"use client";

import "./home.css";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumn, Megaphone, Users, type LucideIcon } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useRequireKyc } from "@/hooks/useRequireKyc";

/** Tarjeta "¿Organizás un evento?" bajo los destacados. Toda la tarjeta abre la hoja de organizadores. */
export function OrganizerCta({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="org-cta flex items-center gap-3 pl-3.5 pr-2.5 max-[380px]:gap-2 max-[380px]:px-[9px] text-left active:scale-[0.99] transition-transform motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer"
    >
      <span className="org-cta__icon shrink-0 flex items-center justify-center" aria-hidden="true">
        <Megaphone className="size-[22px]" strokeWidth={2.2} />
      </span>
      <span className="min-w-0 flex-1 flex flex-col gap-[3px]">
        <span className="text-[16px] max-[380px]:text-[15px] font-semibold leading-tight text-[#F5F5F7] truncate">¿Organizás un evento?</span>
        <span className="text-[13px] max-[380px]:text-[12px] leading-tight text-[#8E8E93] truncate">Publicalo y medí cómo te fue</span>
      </span>
      {/* Parte del mismo botón: un <button> adentro de otro no es válido. */}
      <span className="liquid-btn shrink-0 inline-flex items-center justify-center" aria-hidden="true">
        Publicar
      </span>
    </button>
  );
}

const BENEFITS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Megaphone,
    title: "Publicá tu evento",
    text: "Aparece en la agenda de Uruguay y Argentina, con tu afiche y tu line up.",
  },
  {
    icon: Users,
    title: "Mirá quién va",
    text: "Cuántos dijeron voy, cuántas crews van juntas y de qué zonas vienen.",
  },
  {
    icon: ChartNoAxesColumn,
    title: "Medí tu noche",
    text: "Pasos en la pista, hora pico de baile y cómo te fue contra tu fecha anterior.",
  },
];

/** Hoja "Root para organizadores": misma hoja que "Nuevo chat", alta y con los botones abajo. */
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
    <GlassSheet open={open} onClose={onClose} title="Organizadores" size="tall" className="org-sheet">
      <div className="min-h-full flex flex-col px-4 pt-6">
        <p className="m-0 font-display text-[11px] tracking-[0.02em] text-accent">Root para organizadores</p>
        <h3 className="m-0 mt-2.5 font-display text-[24px] leading-[1.02] tracking-[0.02em] text-[#F5F5F7]">
          Tu fiesta, frente a tu escena
        </h3>

        <ul className="m-0 mt-8 p-0 list-none flex flex-col gap-6">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-4">
              <span className="org-sheet__benefit-icon shrink-0 flex items-center justify-center" aria-hidden="true">
                <Icon className="size-5" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex flex-col gap-1">
                <span className="text-[16px] font-semibold leading-tight text-[#F5F5F7]">{title}</span>
                <span className="text-[14px] leading-snug text-[#8E8E93]">{text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-10 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={publish}
            className="h-[54px] w-full rounded-full bg-accent text-[#0A0A0D] text-[17px] font-semibold active:scale-[0.98] transition-transform motion-reduce:transition-none hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Publicar un evento
          </button>
          <button
            type="button"
            onClick={talk}
            className="h-[50px] w-full rounded-full bg-white/[0.06] text-[#F5F5F7] text-[16px] font-semibold shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.14)] hover:bg-white/[0.1] active:scale-[0.98] transition-[transform,background-color] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Hablar con el equipo de Root
          </button>
        </div>
      </div>
    </GlassSheet>
  );
}
