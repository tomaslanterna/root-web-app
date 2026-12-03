"use client";

import { useId, type FormEvent, type ReactNode, type Ref } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface MessageComposerProps {
  value: string;
  onChange: (value: string) => void;
  /** Se llama al tocar enviar o con Enter (Shift+Enter hace un salto de línea). Solo si hay texto. */
  onSubmit: () => void;
  placeholder: string;
  /** Nombre accesible de la caja (por ejemplo "Escribir mensaje"). */
  label: string;
  /** Nombre accesible del botón (por ejemplo "Enviar mensaje" o "Publicar"). */
  sendLabel?: string;
  sending?: boolean;
  disabled?: boolean;
  maxLength?: number;
  /** Mensaje de error debajo de la caja; además la marca en rojo. */
  error?: ReactNode;
  /** Ayuda arriba de la caja (por ejemplo "Se publica como anuncio"). */
  hint?: ReactNode;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  className?: string;
}

/**
 * Caja para escribir mensajes y comentarios, igual en toda la app: una píldora que crece con el texto
 * (hasta unas 5 líneas) y un botón redondo al costado que se enciende en lima cuando hay algo para enviar.
 */
export function MessageComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  label,
  sendLabel = "Enviar",
  sending = false,
  disabled = false,
  maxLength,
  error,
  hint,
  autoFocus,
  inputRef,
  className,
}: MessageComposerProps) {
  const hintId = useId();
  const errorId = useId();
  const canSend = value.trim().length > 0 && !sending && !disabled;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (canSend) onSubmit();
  };

  return (
    <form onSubmit={submit} className={cn("flex flex-col gap-1.5", className)}>
      {hint && (
        <p id={hintId} className="m-0 px-4 text-[13px] text-ink-3">
          {hint}
        </p>
      )}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{label}</span>
          <textarea
            ref={inputRef}
            rows={1}
            value={value}
            maxLength={maxLength}
            disabled={disabled}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-invalid={Boolean(error)}
            aria-describedby={[hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            className={cn(
              // field-sizing: crece con el texto sin JS; max-h corta en ~5 líneas y de ahí scrollea adentro.
              "block min-h-12 max-h-36 w-full resize-none rounded-[24px] border bg-surface-2/70 px-5 py-3 text-[15px] leading-6 text-ink [field-sizing:content]",
              "placeholder:text-ink-3 transition-[border-color,background-color,box-shadow] duration-200 focus:outline-none disabled:opacity-60",
              error
                ? "border-danger/60"
                : "border-line-strong hover:border-white/20 focus:border-white/25 focus:bg-surface-2 focus:shadow-[0_0_0_4px_rgba(255,255,255,0.04)]",
            )}
          />
        </label>
        <button
          type="submit"
          disabled={!canSend}
          aria-label={sendLabel}
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform,box-shadow] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            canSend || sending
              ? "bg-accent text-on-accent shadow-[0_6px_20px_-6px_rgba(212,255,0,0.55)] hover:bg-accent-hover active:scale-90"
              : "bg-surface-2 text-ink-3",
          )}
        >
          {sending ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUp
              className={cn("size-5 transition-transform duration-200", canSend ? "translate-y-0" : "translate-y-0.5")}
              strokeWidth={2.4}
              aria-hidden="true"
            />
          )}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="m-0 px-4 text-[13px] text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
