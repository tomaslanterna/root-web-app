"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_INTERESTS } from "@/hooks/useInterests";
import { GlassSheet } from "@/components/ui/GlassSheet";

interface InterestsSheetProps {
  isOpen: boolean;
  options: string[];
  initialGenres: string[];
  isSaving: boolean;
  /** "onboarding": se pregunta al entrar (botón secundario "Ahora no"). "edit": se edita desde configuración. */
  mode: "onboarding" | "edit";
  onSave: (genres: string[]) => Promise<unknown>;
  onClose: () => void;
}

/** Lo que tarda la hoja de vidrio en bajar: quien la abrió la desmonta recién después, así se ve el cierre. */
const CLOSE_MS = 320;

/**
 * Hoja de intereses musicales: géneros como chips para tocar (hasta 8). Con lo elegido se ordenan los
 * eventos destacados. Es la hoja de vidrio (GlassSheet): se cierra con Cancelar, deslizando, tocando el fondo o con Escape.
 */
export function InterestsSheet({ isOpen, options, initialGenres, isSaving, mode, onSave, onClose }: InterestsSheetProps) {
  const [selected, setSelected] = useState<string[]>(initialGenres);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Quien la muestra la desmonta al cerrarse (InterestsPrompt pasa a la hoja siguiente): primero baja y después avisa.
  const requestClose = () => {
    if (closeTimer.current) return;
    setClosing(true);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setClosing(false);
      onClose();
    }, CLOSE_MS);
  };

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const toggle = (genre: string) => {
    const full = !selected.includes(genre) && selected.length >= MAX_INTERESTS;
    setError(full ? `Podés elegir hasta ${MAX_INTERESTS} géneros.` : null);
    // Actualización funcional: dos toques seguidos no se pisan.
    setSelected((prev) => {
      if (prev.includes(genre)) return prev.filter((g) => g !== genre);
      return prev.length >= MAX_INTERESTS ? prev : [...prev, genre];
    });
  };

  const submit = async (genres: string[]) => {
    setError(null);
    try {
      await onSave(genres);
      requestClose();
    } catch {
      setError("No pudimos guardar tus géneros. Probá de nuevo.");
    }
  };

  return (
    <GlassSheet
      open={isOpen && !closing}
      onClose={requestClose}
      title="¿Qué te gusta escuchar?"
      subtitle="Elegí tus géneros y te mostramos primero los eventos destacados que van con vos."
      footer={
        <>
          {error && <p role="alert" className="m-0 text-center text-[13px] text-rose-400">{error}</p>}
          <button
            type="button"
            disabled={isSaving || (mode === "onboarding" && selected.length === 0)}
            onClick={() => void submit(selected)}
            className={cn(
              "font-display h-14 rounded-2xl flex items-center justify-center gap-2 text-[15px] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              mode === "onboarding" && selected.length === 0
                ? "bg-white/[0.06] text-[#5A6068] cursor-not-allowed"
                : "bg-accent text-on-accent",
            )}
          >
            {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {isSaving ? "Guardando…" : "Guardar"}
          </button>
          {mode === "onboarding" && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void submit([])}
              className="h-11 rounded-xl text-[15px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              Ahora no
            </button>
          )}
        </>
      }
    >
      <div className="px-3 pt-1">
        <div role="group" aria-label="Géneros" className="flex flex-wrap gap-2">
          {options.map((genre) => {
            const on = selected.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(genre)}
                className={cn(
                  "h-11 px-4 rounded-full text-[15px] font-semibold flex items-center gap-1.5 transition-[background-color,box-shadow,color,transform] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  on
                    ? "bg-accent text-on-accent"
                    : "bg-white/[0.06] text-ink shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1)] hover:bg-white/[0.1]",
                )}
              >
                {on && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
                {genre}
              </button>
            );
          })}
        </div>
        <p className="m-0 mt-3 text-xs text-ink-3">
          {selected.length > 0 ? `${selected.length} de ${MAX_INTERESTS} elegidos` : `Podés elegir hasta ${MAX_INTERESTS}.`}
        </p>
      </div>
    </GlassSheet>
  );
}
