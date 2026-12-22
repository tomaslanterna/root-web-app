"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { canUseRrppTools } from "@/lib/rrppPermissions";

/**
 * /rrpp/sumarme?event={id}: a dónde llevan "Sumá tu link" y "Sumarme" del detalle del evento.
 *
 * TODO: alta y pago de RRPP. Todavía no existe en el backend: hoy un RRPP se asigna a un evento a mano
 * (`cmd/event_rrpps`). Cuando exista, leer `event` de la URL y arrancar el alta acá. Mientras tanto dice la verdad y
 * manda al equipo; quien ya es RRPP carga su link en Ajustes.
 */
export default function RrppSignupPage() {
  const { user } = useAuth();
  const goBack = useBackNavigation("/events");
  const isRrpp = canUseRrppTools(user);

  return (
    <div className="min-h-[100dvh] bg-bg px-5 pb-[calc(2rem+var(--root-safe-bottom))] pt-[calc(0.75rem+var(--root-safe-top))] text-ink md:mx-auto md:max-w-xl">
      <SwipeBack onBack={goBack} />
      <span className="glass inline-flex rounded-full">
        <button
          type="button"
          aria-label="Volver"
          onClick={goBack}
          className="relative flex size-11 items-center justify-center rounded-full text-[#F5F5F7] focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ChevronLeft className="size-[20px] -ml-0.5" aria-hidden="true" />
        </button>
      </span>
      <h1 className="font-display m-0 mt-8 text-[28px] leading-[1.05]">Sumá tu link de venta</h1>
      <p className="m-0 mt-3 text-[15px] leading-relaxed text-[#AEAEB2]">
        Si sos RRPP de esta fiesta, tu link puede aparecer en el evento. Por ahora el alta la hace el equipo de Root: escribinos y
        lo vemos con vos.
      </p>
      <div className="mt-8 flex flex-col gap-2.5">
        <Link
          href="/support"
          className="flex h-[54px] items-center justify-center rounded-full bg-accent text-[16px] font-bold text-[#0A0A0D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Escribir al equipo de Root
        </Link>
        {isRrpp && (
          <Link
            href="/settings/rrpp-links"
            className="flex h-[50px] items-center justify-center rounded-full bg-white/[0.06] text-[15px] font-semibold text-[#F5F5F7] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.14)] focus-visible:outline-2 focus-visible:outline-accent"
          >
            Ya soy RRPP oficial: cargar mi link
          </Link>
        )}
      </div>
    </div>
  );
}
