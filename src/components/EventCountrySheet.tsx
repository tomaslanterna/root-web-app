"use client";

import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useAuth } from "@/context/AuthContext";
import { useEventCountry, useEventCountrySync } from "@/hooks/useEventCountry";
import {
  EVENT_COUNTRIES,
  chooseEventCountry,
  eventCountryName,
  setEventCountryPreference,
  type EventCountryPreference,
} from "@/lib/eventCountry";
import { cn } from "@/lib/utils";

/** Detecta de qué país mostrar los eventos. No dibuja nada; va una sola vez en el layout. */
export function EventCountrySync() {
  useEventCountrySync();
  return null;
}

/** Textos legales y soporte: se leen sin tener que elegir nada. */
const SKIP = /^\/(terms|privacy|support)/;

/**
 * Estando en un país que no es Uruguay ni Argentina: pregunta de cuál querés ver eventos. Hay que elegir uno y no se
 * vuelve a preguntar (se cambia desde Configuración). La monta InterestsPrompt al final de la fila de hojas.
 */
export function EventCountryPrompt() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { needsChoice } = useEventCountry();

  return (
    <GlassSheet
      open={needsChoice && !SKIP.test(pathname)}
      dismissible={false}
      onClose={() => undefined}
      title="¿De dónde querés ver eventos?"
      subtitle="Por ahora estamos en Uruguay y Argentina"
    >
      <div className="flex flex-col gap-4 px-3 pt-1">
        <div className="flex flex-col gap-2.5">
          {EVENT_COUNTRIES.map(({ code, name, flag }) => (
            <button
              key={code}
              type="button"
              onClick={() => chooseEventCountry(code)}
              className="flex min-h-[60px] w-full items-center gap-3.5 rounded-card border border-line bg-surface-2 px-4 text-left text-[15px] font-semibold text-ink transition-colors hover:border-accent/40 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span aria-hidden="true" className="text-2xl leading-none">{flag}</span>
              {name}
            </button>
          ))}
        </div>
        <p className="m-0 text-[13px] leading-relaxed text-ink-3">
          {user ? "Lo podés cambiar cuando quieras en Configuración." : "Con tu cuenta lo podés cambiar cuando quieras en Configuración."}
        </p>
      </div>
    </GlassSheet>
  );
}

/** Para la fila de Configuración: "Automático · Uruguay" o el país fijado a mano. */
export function useEventCountryLabel(): string {
  const { preference, country } = useEventCountry();
  if (preference !== "auto") return eventCountryName(preference);
  return country ? `Automático · ${eventCountryName(country)}` : "Automático";
}

const OPTIONS: { value: EventCountryPreference; title: string; body?: string }[] = [
  { value: "auto", title: "Automático", body: "Según dónde estés" },
  ...EVENT_COUNTRIES.map(({ code, name }) => ({ value: code, title: name })),
];

/** Configuración → "País de los eventos". */
export function EventCountrySettingsSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { preference } = useEventCountry();

  return (
    <GlassSheet
      open={isOpen}
      onClose={onClose}
      title="País de los eventos"
      subtitle="De dónde son los eventos que ves"
    >
      <div className="px-3 pt-1">
        <div role="radiogroup" aria-label="País de los eventos" className="flex flex-col gap-2.5">
          {OPTIONS.map(({ value, title, body }) => {
            const selected = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setEventCountryPreference(value);
                  onClose();
                }}
                className={cn(
                  "flex min-h-[60px] w-full items-center justify-between gap-3 rounded-card border px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  selected ? "border-accent/40 bg-accent/10" : "border-line bg-surface-2 hover:border-line-strong",
                )}
              >
                <span>
                  <span className={cn("block text-[15px] font-semibold", selected ? "text-accent" : "text-ink")}>{title}</span>
                  {body && <span className="mt-0.5 block text-[13px] text-ink-2">{body}</span>}
                </span>
                {selected && <Check className="size-5 shrink-0 text-accent" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </GlassSheet>
  );
}
