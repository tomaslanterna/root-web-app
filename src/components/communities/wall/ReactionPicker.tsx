"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, SmilePlus } from "lucide-react";
import { QUICK_REACTIONS, firstEmoji } from "@/lib/emoji";
import { cn } from "@/lib/utils";

interface ReactionPickerProps {
  onPick: (emoji: string) => void;
}

/**
 * Reaccionar con un emoji: atajos a los más usados y "+" para escribir cualquier otro desde el teclado del celular
 * (solo emojis; no hay stickers ni emojis propios).
 */
export function ReactionPicker({ onPick }: ReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [value, setValue] = useState("");
  const [hint, setHint] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setTyping(false);
    setValue("");
    setHint(false);
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (typing) inputRef.current?.focus();
  }, [typing]);

  const pick = (emoji: string) => {
    onPick(emoji);
    close();
  };

  return (
    // Sin `relative`: el menú se ubica respecto de la barra de acciones (ver WallPostCard), así no se sale de la pantalla.
    <div ref={rootRef}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Reaccionar con un emoji"
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          "flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm transition-colors hover:bg-white/[0.06]",
          open ? "text-ink" : "text-ink-2",
        )}
      >
        <SmilePlus className="size-5" aria-hidden="true" />
        <span className="hidden sm:inline">Reaccionar</span>
      </button>

      {open && (
        <div
          role="group"
          aria-label="Elegí una reacción"
          className="absolute bottom-full left-0 z-20 mb-1.5 flex items-center gap-0.5 rounded-full border border-line-strong bg-surface-2 p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.7)] motion-safe:animate-fade-in"
        >
          {typing ? (
            <label className="flex items-center gap-2 px-2">
              <span className="sr-only">Escribí un emoji con el teclado</span>
              <input
                ref={inputRef}
                value={value}
                maxLength={16}
                enterKeyHint="done"
                autoComplete="off"
                placeholder="Emoji del teclado"
                onChange={(event) => {
                  const emoji = firstEmoji(event.target.value);
                  if (emoji) {
                    pick(emoji);
                    return;
                  }
                  setValue(event.target.value);
                  setHint(event.target.value.trim().length > 0);
                }}
                className="h-9 w-40 bg-transparent text-base text-ink placeholder:text-ink-3 focus:outline-none"
              />
              {hint && <span className="whitespace-nowrap text-[12px] text-ink-3">Solo emojis</span>}
            </label>
          ) : (
            <>
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => pick(emoji)}
                  aria-label={`Reaccionar con ${emoji}`}
                  className="flex size-10 items-center justify-center rounded-full text-[22px] leading-none transition-transform duration-150 hover:scale-125 hover:bg-white/[0.06] active:scale-95"
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTyping(true)}
                aria-label="Elegir otro emoji del teclado"
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-white/[0.06] hover:text-ink"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
