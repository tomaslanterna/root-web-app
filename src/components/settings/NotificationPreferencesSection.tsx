"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  NOTIFICATION_PREFERENCE_KEYS,
  allPreferencesEnabled,
  isPreferenceEnabled,
  preferencesSummary,
} from "@/lib/notificationPreferences";
import type { NotificationPreferences } from "@/types/notifications";

const preferenceLabels: Record<keyof NotificationPreferences, { title: string; description: string }> = {
  messages: { title: "Mensajes", description: "Chats directos y squads" },
  events: { title: "Eventos", description: "Recordatorios, horarios y reseñas" },
  social: { title: "Social", description: "Seguidores, likes y comentarios" },
  crews: { title: "Crews", description: "Matches e invitaciones" },
  communities: { title: "Comunidades", description: "Anuncios importantes" },
  activity: { title: "Actividad", description: "Insignias, pasos y rankings" },
  account: { title: "Cuenta", description: "Verificación de identidad y cumpleaños" },
};

interface NotificationPreferencesSectionProps {
  preferences: NotificationPreferences;
  disabled: boolean;
  hasSaveError: boolean;
  onToggle: (key: keyof NotificationPreferences) => void;
  onSetAll: (value: boolean) => void;
}

function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-surface-2 border border-line-strong")}>
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform", on ? "translate-x-[22px] bg-on-accent" : "translate-x-0.5")} />
    </span>
  );
}

/**
 * "Qué querés recibir": desplegable con un interruptor maestro "Todo" y una fila por categoría.
 * "Todo" se ve prendido solo si están todas prendidas; con alguna apagada se ve apagado y tocarlo las prende todas.
 */
export function NotificationPreferencesSection({ preferences, disabled, hasSaveError, onToggle, onSetAll }: NotificationPreferencesSectionProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const allOn = allPreferencesEnabled(preferences);
  const summary = preferencesSummary(preferences);

  return (
    <section className="overflow-hidden rounded-card border border-line bg-surface">
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-[64px] w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block text-base font-bold text-ink">Qué querés recibir</span>
            <span className={cn("mt-0.5 block text-xs", allOn ? "text-accent" : "text-ink-2")}>{summary}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn("size-5 shrink-0 text-ink-3 transition-transform duration-300 ease-out motion-reduce:transition-none", open && "rotate-180")}
          />
        </button>
      </h2>

      <div
        id={panelId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <p className="border-t border-line px-4 pb-3 pt-3 text-xs text-ink-2">
            La bandeja conserva todas las novedades; estos controles administran los avisos push.
          </p>
          <div className="divide-y divide-line border-t border-line">
            <button
              type="button"
              role="switch"
              aria-checked={allOn}
              disabled={disabled}
              onClick={() => onSetAll(!allOn)}
              className="flex min-h-[64px] w-full items-center justify-between gap-4 bg-accent/5 px-4 py-3 text-left disabled:opacity-60"
            >
              <span>
                <span className="block text-sm font-bold">Todo</span>
                <span className="mt-0.5 block text-xs text-ink-2">
                  {allOn ? "Desactivá todas de una vez" : "Activá todas de una vez"}
                </span>
              </span>
              <SwitchTrack on={allOn} />
            </button>
            {NOTIFICATION_PREFERENCE_KEYS.map((key) => {
              const on = isPreferenceEnabled(preferences, key);
              const label = preferenceLabels[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={disabled}
                  onClick={() => onToggle(key)}
                  className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-3 text-left disabled:opacity-60"
                >
                  <span>
                    <span className="block text-sm font-semibold">{label.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-2">{label.description}</span>
                  </span>
                  <SwitchTrack on={on} />
                </button>
              );
            })}
          </div>
          {hasSaveError && (
            <p role="alert" className="border-t border-line px-4 py-3 text-xs font-semibold text-danger">
              No se pudo guardar el cambio. Probá de nuevo.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
