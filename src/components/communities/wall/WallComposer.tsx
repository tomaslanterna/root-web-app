"use client";

import { useId, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { wallErrorMessage } from "./wallErrors";

const MAX_LENGTH = 2000;
/** Alto máximo de la caja antes de scrollear adentro (unas 5 líneas). */
const MAX_HEIGHT_PX = 144;

interface WallComposerProps {
  isRRPP: boolean;
  isPublishing: boolean;
  onPublish: (content: string) => Promise<unknown>;
}

/** Publicar en el muro: solo texto (el muro no acepta imágenes). Vive fijo al pie de la tab y crece con el texto. */
export function WallComposer({ isRRPP, isPublishing, onPublish }: WallComposerProps) {
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const trimmed = content.trim();
  const remaining = MAX_LENGTH - content.length;

  const fitHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed || isPublishing) return;
    setError(null);
    try {
      await onPublish(trimmed);
      setContent("");
      requestAnimationFrame(fitHeight);
    } catch (err) {
      setError(wallErrorMessage(err, "publicación"));
    }
  };

  // La ayuda aparece solo cuando sirve: con un error, al publicar como anuncio o cerca del límite.
  const hint = error ? (
    <span role="alert" className="text-danger">
      {error}
    </span>
  ) : trimmed && isRRPP ? (
    "Se publica como anuncio y les avisa a los miembros."
  ) : remaining <= 200 ? (
    `Te quedan ${remaining} caracteres.`
  ) : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      {hint && (
        <p id={hintId} className="m-0 px-1 text-[13px] text-ink-3">
          {hint}
        </p>
      )}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Escribí una publicación para el muro</span>
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              fitHeight();
              if (error) setError(null);
            }}
            maxLength={MAX_LENGTH}
            rows={1}
            aria-describedby={hint ? hintId : undefined}
            aria-invalid={Boolean(error)}
            placeholder={isRRPP ? "Compartí una novedad…" : "Escribí en el muro…"}
            className={cn(
              "block max-h-36 min-h-11 w-full resize-none rounded-xl border bg-black/40 px-3 py-2.5 text-base leading-normal text-ink placeholder:text-ink-3 transition-colors focus:outline-none sm:rounded-2xl",
              error ? "border-danger/60" : "border-transparent focus:border-line-strong",
            )}
          />
        </label>
        <button
          type="submit"
          disabled={!trimmed || isPublishing}
          aria-label="Publicar"
          className="flex h-11 shrink-0 items-center gap-2 rounded-control bg-accent px-3.5 text-sm font-semibold text-on-accent transition-[background-color,transform,opacity] duration-200 hover:bg-accent-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-5"
        >
          {isPublishing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          <span className="hidden sm:inline">Publicar</span>
        </button>
      </div>
    </form>
  );
}
