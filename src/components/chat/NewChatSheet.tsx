"use client";

import "./new-chat-sheet.css";
import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { Loader2, Search, UserRound, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { useNativeBackHandler } from "@/hooks/useNativeBack";

export interface NewChatPerson {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  isKycVerified?: boolean;
}

interface NewChatSheetProps {
  open: boolean;
  onClose: () => void;
  /** Gente con la que ya hablaste, la más reciente primero: se muestra antes de escribir. */
  suggestions: NewChatPerson[];
  search: (query: string) => Promise<NewChatPerson[]>;
  /** Abre (o crea) el chat directo. Si falla, la hoja queda abierta y muestra el error. */
  onSelect: (personId: string) => Promise<void>;
  currentUserId?: string;
}

/** Cuánto hay que bajar la hoja (px) para que se cierre al soltar. */
const DISMISS_DRAG = 120;
const CLOSE_MS = 200;
const SEARCH_DELAY_MS = 300;
const MIN_QUERY = 2;

/**
 * "Nuevo chat" como en Mensajes de iOS, WhatsApp o Instagram: una hoja grande que aparece fija con el fondo difuminado,
 * el buscador arriba con el teclado ya abierto, sugerencias de gente con la que hablaste y resultados mientras
 * escribís (sin botón de buscar). Tocar a alguien abre el chat. Se cierra con "Cancelar" (en escritorio, la X), deslizando
 * hacia abajo desde el encabezado, tocando el fondo, con Escape o con el botón atrás.
 */
export function NewChatSheet(props: NewChatSheetProps) {
  const [rendered, setRendered] = useState(props.open);
  if (props.open && !rendered) setRendered(true);

  useEffect(() => {
    if (props.open || !rendered) return;
    const timer = setTimeout(() => setRendered(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [props.open, rendered]);

  if (!rendered || typeof document === "undefined") return null;
  // En el body: la bandeja de mensajes se desliza con transform y un `fixed` adentro dejaría de quedar fijo.
  return createPortal(<SheetContent {...props} />, document.body);
}

function SheetContent({ open, onClose, suggestions, search, onSelect, currentUserId }: NewChatSheetProps) {
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NewChatPerson[]>([]);
  const [searchedFor, setSearchedFor] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [openError, setOpenError] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyboardInset = useKeyboardInset(open);

  useNativeBackHandler(open, onClose);

  // Primero se pinta transparente y en el cuadro siguiente aparece (si no, no hay fundido de entrada).
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const shown = visible && open;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    // La página de atrás queda clavada: si no, en iOS el teclado la corre hacia arriba al abrir la hoja y hay que
    // volver a bajarla. Con `position: fixed` en el body no hay nada que scrollear; al cerrar vuelve a donde estaba.
    const body = document.body.style;
    const previous = { position: body.position, top: body.top, width: body.width, overflow: body.overflow };
    const scrollY = window.scrollY;
    Object.assign(body, { position: "fixed", top: `-${scrollY}px`, width: "100%", overflow: "hidden" });
    return () => {
      document.removeEventListener("keydown", onKey);
      Object.assign(body, previous);
      window.scrollTo({ top: scrollY, behavior: "instant" });
    };
  }, [open, onClose]);

  // Búsqueda mientras se escribe, con una pausa corta; una respuesta vieja no pisa a una nueva.
  const term = query.trim().replace(/^@/, "");
  useEffect(() => {
    if (term.length < MIN_QUERY) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(false);
      try {
        const found = await search(term);
        if (cancelled) return;
        setResults(found.filter((person) => person.id !== currentUserId));
        setSearchedFor(term);
      } catch {
        if (!cancelled) setSearchError(true);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, search, currentUserId]);

  const select = async (personId: string) => {
    if (opening) return;
    setOpening(personId);
    setOpenError(false);
    try {
      await onSelect(personId);
    } catch {
      setOpenError(true);
    } finally {
      setOpening(undefined);
    }
  };

  const dragHandlers = {
    onTouchStart: (event: TouchEvent) => {
      dragStart.current = event.touches[0].clientY;
      setDragging(true);
    },
    onTouchMove: (event: TouchEvent) => {
      if (dragStart.current !== null) setDrag(Math.max(0, event.touches[0].clientY - dragStart.current));
    },
    onTouchEnd: () => {
      if (dragStart.current === null) return;
      dragStart.current = null;
      setDragging(false);
      if (drag > DISMISS_DRAG) onClose();
      setDrag(0);
    },
  };

  const typing = term.length >= MIN_QUERY;
  const upToDate = searchedFor === term && !searching;
  const people = typing ? (searchedFor ? results : []) : suggestions.filter((person) => person.id !== currentUserId);
  const listTitle = typing ? "Personas" : "Sugerencias";

  return (
    <div className="new-chat" data-open={shown || undefined}>
      <div className="new-chat__backdrop" aria-hidden="true" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        className="new-chat__sheet text-ink"
        data-dragging={dragging || undefined}
        data-dragged={drag > 0 || undefined}
        style={drag > 0 ? ({ translate: `0 ${drag}px` } as CSSProperties) : undefined}
      >
        <div {...dragHandlers} className="shrink-0 touch-none px-4 pt-2 sm:pt-4">
          <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-white/25 sm:hidden" />
          <div className="relative mt-1.5 flex min-h-11 items-center justify-center">
            <button
              type="button"
              onClick={onClose}
              className="absolute left-0 -ml-2 flex h-11 items-center rounded-full px-2 text-[16px] leading-none text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:hidden"
            >
              Cancelar
            </button>
            <h2 id="new-chat-title" className="m-0 text-[17px] font-semibold leading-none tracking-[-0.01em]">Nuevo chat</h2>
            {/* En pantallas anchas es un diálogo centrado: se cierra con la X de la derecha, como los demás diálogos de
                escritorio (o con Escape o clic afuera). En el celular queda "Cancelar" a la izquierda, como en iOS. */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              title="Cerrar (Esc)"
              className="absolute right-0 -mr-1 hidden size-9 items-center justify-center rounded-full bg-white/[0.08] text-ink-2 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)] transition-colors hover:bg-white/[0.14] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:flex"
            >
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="shrink-0 px-4 pb-3 pt-2">
          <label className="new-chat__field flex h-11 items-center gap-2.5 rounded-full pl-3.5 pr-1.5">
            <span className="sr-only">Buscar persona</span>
            <Search className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
            <input
              ref={inputRef}
              // Con el toque en "+" todavía activo: iOS solo abre el teclado si el foco llega dentro de ese gesto.
              autoFocus
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Buscá por nombre o @usuario"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-base text-ink caret-accent outline-none [-webkit-text-fill-color:var(--color-ink)] [color-scheme:dark] placeholder:text-ink-3 placeholder:[-webkit-text-fill-color:var(--color-ink-3)] [&::-webkit-search-cancel-button]:hidden"
            />
            {searching ? (
              <Loader2 className="mr-2 size-4 shrink-0 animate-spin text-ink-3" aria-label="Buscando" />
            ) : query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Borrar búsqueda"
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:text-ink"
              >
                <span className="flex size-[18px] items-center justify-center rounded-full bg-white/20">
                  <X className="size-3" strokeWidth={3} aria-hidden="true" />
                </span>
              </button>
            ) : null}
          </label>
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          style={{ paddingBottom: `calc(${keyboardInset}px + var(--root-safe-bottom) + 1rem)` }}
        >
          {openError && (
            <p role="alert" className="mx-4 mb-2 rounded-2xl bg-white/5 px-3 py-2 text-sm text-danger">
              No pudimos abrir el chat. Probá de nuevo.
            </p>
          )}

          {people.length > 0 && (
            <section aria-labelledby="new-chat-list">
              <h3 id="new-chat-list" className="label-mono mx-4 mb-1 mt-1 text-ink-2">{listTitle}</h3>
              <ul className="m-0 list-none p-0">
                {people.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      onClick={() => select(person.id)}
                      disabled={!!opening}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                    >
                      <Avatar src={person.avatarUrl} fallback={person.name} className="size-11 rounded-full" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex min-w-0 items-center gap-1">
                          <span className="truncate text-[16px] font-semibold">{person.name}</span>
                          {person.isKycVerified && <VerifiedBadge />}
                        </span>
                        {person.username && <span className="truncate text-[14px] text-ink-2">@{person.username}</span>}
                      </span>
                      {opening === person.id && <Loader2 className="size-5 shrink-0 animate-spin text-ink-2" aria-label="Abriendo chat" />}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {typing && upToDate && !searchError && people.length === 0 && (
            <EmptyState title="No encontramos a nadie" text={`Nadie se llama “${term}”. Probá con el @usuario.`} />
          )}
          {typing && searchError && !searching && (
            <EmptyState title="No pudimos buscar" text="Revisá tu conexión y probá de nuevo." />
          )}
          {!typing && people.length === 0 && (
            <EmptyState title="¿Con quién querés hablar?" text="Buscá a alguien por su nombre o su @usuario." />
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-8 pt-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-white/[0.06] text-ink-2 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)]">
        <UserRound className="size-6" aria-hidden="true" />
      </span>
      <p className="m-0 mt-4 text-[16px] font-semibold">{title}</p>
      <p className="m-0 mt-1 max-w-[260px] text-sm text-ink-2">{text}</p>
    </div>
  );
}
