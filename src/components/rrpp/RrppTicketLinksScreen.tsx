"use client";

import { useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Check, ChevronLeft, Link2, Loader2, Ticket } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { eventPath } from "@/lib/eventPath";
import {
  checkRrppTicketLink,
  linkHost,
  rrppTicketLinkSummary,
  ticketLinkKey,
  ticketLinksCount,
} from "@/lib/rrppTicketLink";
import { cn } from "@/lib/utils";
import type { RrppEventTicketLinks, RrppTicketLinkPerson } from "@/types/rrpp";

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
  events: RrppEventTicketLinks[] | null;
  isLoading: boolean;
  loadFailed: boolean;
  reload: () => unknown;
  save: (eventId: string, userId: string, ticketUrl: string) => Promise<void>;
  clear: (eventId: string, userId: string) => Promise<void>;
  savingKey: string | null;
  errors: Record<string, string>;
}

interface ScreenProps {
  /** `mine`: el RRPP edita su link en cada evento. `all`: un ADMIN edita el de cada RRPP oficial. */
  mode: "mine" | "all";
  links: RrppTicketLinksState;
  onBack: () => void;
}

/**
 * Ajustes → "Mis links de entradas" (RRPP) o "Links de entradas de RRPP" (ADMIN): el link de la ticketera de cada RRPP
 * oficial en cada evento próximo o en curso. Es el que abre "Ir a la ticketera" en su hoja del detalle del evento.
 */
export function RrppTicketLinksScreen({ mode, links, onBack: goBack }: ScreenProps) {
  const admin = mode === "all";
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
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">
            {admin ? "Links de entradas de RRPP" : "Mis links de entradas"}
          </h1>
        </div>
      </header>

      <div className="w-full max-w-2xl mx-auto px-4 pt-4 flex flex-col gap-6">
        <p className="m-0 flex gap-3 rounded-card border border-accent/20 bg-accent/[0.06] p-4 text-sm text-ink-2 leading-relaxed">
          <Ticket className="size-5 shrink-0 text-accent mt-px" aria-hidden="true" />
          <span>
            {admin
              ? "El link de la ticketera con el código de cada RRPP oficial. Es el que abre “Ir a la ticketera” cuando alguien toca a ese RRPP en el evento. Si queda vacío, se usa el link general del evento."
              : "Pegá el link de la ticketera con tu código de RRPP. Es el que abre “Ir a la ticketera” cuando alguien te toca en el evento. Si no cargás uno, se usa el link general del evento."}
          </span>
        </p>

        <section aria-labelledby="rrpp-link-list" aria-busy={links.isLoading}>
          <h2 id="rrpp-link-list" className="label-mono m-0 mb-2 text-ink-3">
            {admin ? "Próximos eventos con RRPP oficiales" : "Tus eventos como RRPP oficial"}
          </h2>
          {links.isLoading ? (
            <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-hidden="true">
              {[0, 1].map((i) => (
                <li key={i} className="h-[148px] rounded-card bg-surface border border-line animate-pulse" />
              ))}
            </ul>
          ) : links.loadFailed ? (
            <div className="py-10 flex flex-col items-center gap-3 text-center">
              <p className="m-0 text-sm text-ink-2">No pudimos cargar los eventos.</p>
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
              <p className="m-0 text-[15px] font-semibold">
                {admin ? "No hay eventos próximos con RRPP oficiales" : "No tenés eventos próximos como RRPP oficial"}
              </p>
              <p className="m-0 max-w-xs text-sm text-ink-2">
                {admin
                  ? "Los RRPP oficiales se asignan con cmd/event_rrpps del backend."
                  : "Cuando el equipo de root te sume como RRPP de un evento, lo vas a ver acá."}
              </p>
            </div>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {links.events.map((event) => (
                <EventCard key={event.eventId} event={event} admin={admin} links={links} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function EventCard({ event, admin, links }: { event: RrppEventTicketLinks; admin: boolean; links: RrppTicketLinksState }) {
  const [flyerFailed, setFlyerFailed] = useState(false);
  const own = admin ? null : event.rrpps[0]?.ticketUrl ?? null;
  const eventHost = linkHost(event.eventTicketUrl);
  const count = ticketLinksCount(event);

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
          {admin ? (
            <span className="text-xs truncate text-ink-3">
              {count.withLink} de {count.total} con link propio
              {eventHost ? ` · general: ${eventHost}` : " · sin link general"}
            </span>
          ) : (
            <span className={cn("text-xs truncate", own ? "text-accent" : "text-ink-3")}>
              {rrppTicketLinkSummary(own, event.eventTicketUrl)}
              {!own && eventHost ? ` (${eventHost})` : ""}
            </span>
          )}
        </span>
      </Link>

      {event.rrpps.map((rrpp) => {
        const key = ticketLinkKey(event.eventId, rrpp.userId);
        return (
          <div key={rrpp.userId} className={cn("flex flex-col gap-2", admin && "border-t border-line pt-3")}>
            {admin && <RrppLine rrpp={rrpp} />}
            <TicketLinkEditor
              label={admin ? `Link de ${rrpp.name || `@${rrpp.username}`} para ${event.title}` : `Tu link de entradas para ${event.title}`}
              saved={rrpp.ticketUrl ?? ""}
              eventTicketUrl={event.eventTicketUrl}
              admin={admin}
              saving={links.savingKey === key}
              serverError={links.errors[key] ?? null}
              onSave={(url) => links.save(event.eventId, rrpp.userId, url)}
              onClear={() => links.clear(event.eventId, rrpp.userId)}
            />
          </div>
        );
      })}
    </li>
  );
}

function RrppLine({ rrpp }: { rrpp: RrppTicketLinkPerson }) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const initial = (rrpp.name || rrpp.username || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="relative size-8 shrink-0 overflow-hidden rounded-full bg-surface-2 border border-line flex items-center justify-center text-xs font-bold text-ink-2">
        {rrpp.avatarUrl && !avatarFailed ? (
          <Image
            src={rrpp.avatarUrl}
            alt=""
            fill
            sizes="32px"
            quality={40}
            loading="lazy"
            className="object-cover"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          initial
        )}
      </span>
      <span className="min-w-0 flex-1 flex flex-col">
        <span className="truncate text-sm font-semibold">{rrpp.name || `@${rrpp.username}`}</span>
        <span className={cn("truncate text-xs", rrpp.ticketUrl ? "text-accent" : "text-ink-3")}>
          {rrpp.ticketUrl ? `Con link propio · ${linkHost(rrpp.ticketUrl) ?? ""}` : "Sin link propio"}
        </span>
      </span>
    </div>
  );
}

interface TicketLinkEditorProps {
  label: string;
  saved: string;
  eventTicketUrl?: string | null;
  admin: boolean;
  saving: boolean;
  serverError: string | null;
  onSave: (url: string) => Promise<void>;
  onClear: () => Promise<void>;
}

function TicketLinkEditor({ label, saved, eventTicketUrl, admin, saving, serverError, onSave, onClear }: TicketLinkEditorProps) {
  const inputId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState(saved);
  const [localError, setLocalError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // Lo que devolvió el backend (normalizado) pasa al campo al guardar.
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }

  const changed = draft.trim() !== saved;
  const error = localError ?? serverError;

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

  return (
    <form
      className="flex flex-col gap-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {label}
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
          placeholder={admin ? "Pegá su link (https://…)" : "Pegá tu link (https://…)"}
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
      ) : !saved && !admin ? (
        <p className="m-0 text-[13px] text-ink-3">
          {eventTicketUrl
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
          {admin ? "Quitar link" : "Quitar mi link"}
        </button>
      )}
    </form>
  );
}
