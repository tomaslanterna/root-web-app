"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, Users } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useGoWithCrew } from "@/hooks/useGoWithCrew";
import type { PermanentCrew } from "@/services/match";
import type { Event } from "@/types/events";

interface GoWithCrewSheetProps {
  event: Event;
  open: boolean;
  onClose: () => void;
  setGoing: (event: Event, going: boolean) => Promise<boolean>;
}

/**
 * "Voy con mi crew" desde el detalle: lo mismo que en el menú de mantener apretado de la home (`useGoWithCrew`): marca
 * Voy, avisa en el chat de la crew y lo abre. Siempre se elige la crew acá, porque manda un mensaje.
 */
export function GoWithCrewSheet({ event, open, onClose, setGoing }: GoWithCrewSheetProps) {
  const { crews, status, loadCrews, goWithCrew, isSending } = useGoWithCrew();

  useEffect(() => {
    if (open) loadCrews();
  }, [open, loadCrews]);

  const choose = async (crew: PermanentCrew) => {
    if (isSending) return;
    const ok = event.userRsvp === "going" || (await setGoing(event, true));
    if (!ok) return;
    await goWithCrew(event, crew);
    onClose();
  };

  return (
    <GlassSheet open={open} onClose={onClose} title="Voy con mi crew" subtitle="Marca Voy, le avisa a la crew y abre el chat">
      <div className="px-3 pb-2" aria-busy={status === "loading" || isSending}>
        {status === "error" ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="m-0 text-[15px] text-[#8E8E93]">No pudimos cargar tus crews.</p>
            <button type="button" onClick={loadCrews} className="h-11 px-4 text-[15px] font-semibold text-accent rounded-full focus-visible:outline-2 focus-visible:outline-accent">
              Reintentar
            </button>
          </div>
        ) : status !== "ready" ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-5 animate-spin text-[#8E8E93]" aria-label="Buscando tus crews" />
          </div>
        ) : crews.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <p className="m-0 text-[15px] text-[#8E8E93]">Todavía no tenés una crew. Creá una y vayan juntos.</p>
            <Link href="/match?crear=1" className="inline-flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-bold text-[#0A0A0D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Armá tu crew
            </Link>
          </div>
        ) : (
          <ul className="m-0 list-none p-0">
            {crews.map((crew) => (
              <li key={crew.id} className="event-row">
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => void choose(crew)}
                  className="flex min-h-[60px] w-full items-center gap-3 rounded-lg text-left transition-opacity active:opacity-70 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-accent">
                    <Users className="size-[18px]" aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold text-[#F5F5F7]">{crew.name}</span>
                    <span className="text-[13px] tabular-nums text-[#8E8E93]">
                      {crew.memberCount} {crew.memberCount === 1 ? "integrante" : "integrantes"}
                    </span>
                  </span>
                  {isSending ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-[#8E8E93]" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="size-4 shrink-0 text-[#8E8E93]" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GlassSheet>
  );
}
