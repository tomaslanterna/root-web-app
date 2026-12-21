"use client";

import { useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Check, ChevronLeft, Link2, Loader2, Ticket } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { eventPath } from "@/lib/eventPath";
import { checkRrppTicketLink, linkHost, rrppTicketLinkSummary } from "@/lib/rrppTicketLink";
import { cn } from "@/lib/utils";
import type { RrppAssignedEvent } from "@/types/rrpp";

const timeZone = "America/Montevideo";
const dayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone });
const hourFormat = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone });

/** "Sáb 27 dic · 23:00" (las horas de los eventos son de Montevideo, como en el detalle). */
function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Fecha a confirmar";
  const day = dayFormat.format(date).replace(/\./g, "").replace(/^\w/, (c) => c.toUpperCase());
  return `${day} · ${hourFormat.format(date)}`;
}

/** Lo que necesita la pantalla: lo da `useRrppTicketLinks` (o datos de ejemplo en una vista previa). */
export interface RrppTicketLinksState {
  events: RrppAssignedEvent[] | null;
  isLoading: boolean;
  loadFailed: boolean;
  reload: () => unknown;
  save: (eventId: string, ticketUrl: string) => Promise<void>;
  clear: (eventId: string) => Promise<void>;
  savingId: string | null;
  errors: Record<string, string>;
}

/** Ajustes → "Mis links de entradas": el link de entradas propio de un RRPP en cada evento donde es RRPP oficial. */
export function RrppTicketLinksScreen({ links, onBack: goBack }: { links: RrppTicketLinksState; onBack: () => void }) {
  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <header className="sticky top-0 z-30 w-full bg-bg border-b border-line">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3">
          <SwipeBack onBack={goBack} />
          <button
            type="button"
            onClick={goBack}
            aria-label="Volver"
            className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Mis links de entradas</h1>
        </div>
      </header>

      <div className="w-full max-w-2xl mx-auto px-4 pt-4 flex flex-col gap-6">
        <p className="m-0 flex gap-3 rounded-card border border-accent/20 bg-accent/[0.06] p-4 text-sm text-ink-2 leading-relaxed">
          <Ticket className="size-5 shrink-0 text-accent mt-px" aria-hidden="true" />
          <span>
            Pegá el link de la ticketera con tu código de RRPP. Es el que abre “Ir a la ticketera” cuando alguien te toca
            en el evento. Si no cargás uno, se usa el link general del evento.
          </span>
        </p>

        <section aria-labelledby="rrpp-link-list" aria-busy={links.isLoading}>
          <h2 id="rrpp-link-list" className="label-mono m-0 mb-2 text-ink-3">Tus eventos como RRPP oficial</h2>
          {links.isLoading ? (
            <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-hidden="true">
              {[0, 1].map((i) => (
                <li key={i} className="h-[148px] rounded-card bg-surface border border-line animate-pulse" />
              ))}
            </ul>
          ) : links.loadFailed ? (
            <div className="py-10 flex flex-col items-center gap-3 text-center">
              <p className="m-0 text-sm text-ink-2">No pudimos cargar tus eventos.</p>
              <button
                type="button"
                onClick={() => void links.reload()}
                className="h-10 px-4 rounded-xl bg-surface-2 border border-line-strong text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
              >
                Reintentar
              </button>
            </div>
          ) : !links.events || links.events.length === 0 ? (
            <div className="py-12 flex flex-col items-center gap-3 text-center">
              <div className="size-14 rounded-full bg-surface border border-line flex items-center justify-center">
                <Link2 className="size-6 text-ink-3" aria-hidden="true" />
              </div>
              <p className="m-0 text-[15px] font-semibold">No tenés eventos próximos como RRPP oficial</p>
              <p className="m-0 max-w-xs text-sm text-ink-2">
                Cuando el equipo de root te sume como RRPP de un evento, lo vas a ver acá.
              </p>
            </div>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {links.events.map((event) => (
                <RrppLinkRow
                  key={event.eventId}
                  event={event}
                  saving={links.savingId === event.eventId}
                  serverError={links.errors[event.eventId] ?? null}
                  onSave={(url) => links.save(event.eventId, url)}
                  onClear={() => links.clear(event.eventId)}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

interface RrppLinkRowProps {
  event: RrppAssignedEvent;
  saving: boolean;
  serverError: string | null;
  onSave: (url: string) => Promise<void>;
  onClear: () => Promise<void>;
}

function RrppLinkRow({ event, saving, serverError, onSave, onClear }: RrppLinkRowProps) {
  const inputId = useId();
  const errorId = useId();
  const saved = event.ticketUrl ?? "";
  const [draft, setDraft] = useState(saved);
  const [localError, setLocalError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [flyerFailed, setFlyerFailed] = useState(false);

  const changed = draft.trim() !== saved;
  const error = localError ?? serverError;
  const eventHost = linkHost(event.eventTicketUrl);

  const submit = async () => {
    if (!draft.trim()) {
      if (saved) await clear();
      return;
    }
    const check = checkRrppTicketLink(draft);
    if (!check.ok) {
      setLocalError(check.message);
      return;
    }
    setLocalError(null);
    try {
      await onSave(check.url);
      setJustSaved(true);
    } catch {
      // El mensaje queda en serverError.
    }
  };

  const clear = async () => {
    setLocalError(null);
    try {
      await onClear();
      setDraft("");
      setJustSaved(false);
    } catch {
      // El mensaje queda en serverError.
    }
  };

  // Lo que devolvió el backend (normalizado) pasa al campo al guardar.
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }

  return (
    <li className="rounded-card bg-surface border border-line p-3.5 flex flex-col gap-3">
      <Link
        href={eventPath({ id: event.eventId, slug: event.slug })}
        className="flex items-center gap-3 min-w-0 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="relative size-12 shrink-0 overflow-hidden rounded-control bg-surface-2 border border-line">
          {event.flyerUrl && !flyerFailed ? (
            <Image
              src={event.flyerUrl}
              alt=""
              fill
              sizes="48px"
              quality={40}
              loading="lazy"
              className="object-cover"
              onError={() => setFlyerFailed(true)}
            />
          ) : (
            <Ticket className="absolute inset-0 m-auto size-5 text-ink-3" aria-hidden="true" />
          )}
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-[15px] font-semibold">{event.title}</span>
            <ArrowUpRight className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
          </span>
          <span className="num-mono text-[13px] text-ink-2">{formatWhen(event.date)}</span>
          <span className={cn("text-xs truncate", saved ? "text-accent" : "text-ink-3")}>
            {rrppTicketLinkSummary(saved, event.eventTicketUrl)}
            {!saved && eventHost ? ` (${eventHost})` : ""}
          </span>
        </span>
      </Link>

      <form
        className="flex flex-col gap-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Tu link de entradas para {event.title}
        </label>
        <div className="flex gap-2">
          <input
            id={inputId}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Pegá tu link (https://…)"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setLocalError(null);
              setJustSaved(false);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              "h-11 min-w-0 flex-1 rounded-xl bg-surface-2 border px-3 text-[15px] text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-2 focus-visible:outline-accent",
              error ? "border-danger" : "border-line-strong",
            )}
          />
          <button
            type="submit"
            disabled={saving || !changed}
            className="h-11 px-4 shrink-0 rounded-xl bg-accent text-on-accent text-sm font-bold inline-flex items-center gap-1.5 active:scale-[0.97] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Guardar
          </button>
        </div>
        {error ? (
          <p id={errorId} role="alert" className="m-0 text-[13px] text-danger">
            {error}
          </p>
        ) : justSaved && !changed ? (
          <p role="status" className="m-0 text-[13px] text-accent inline-flex items-center gap-1">
            <Check className="size-4" aria-hidden="true" />
            Guardado. Ya lo abre “Ir a la ticketera”.
          </p>
        ) : !saved ? (
          <p className="m-0 text-[13px] text-ink-3">
            {event.eventTicketUrl
              ? "Vacío: se usa el link general del evento."
              : "Este evento todavía no tiene link de entradas: con el tuyo aparece “Ir a la ticketera”."}
          </p>
        ) : null}
        {saved && (
          <button
            type="button"
            onClick={() => void clear()}
            disabled={saving}
            className="self-start h-9 px-3 rounded-xl bg-surface-2 border border-line-strong text-[13px] font-semibold text-ink-2 hover:text-danger active:scale-[0.97] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Quitar mi link
          </button>
        )}
      </form>
    </li>
  );
}
