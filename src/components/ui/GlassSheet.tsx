"use client";

import "@/components/chat/new-chat-sheet.css";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { lockPageScroll } from "@/lib/pageScrollLock";

const CLOSE_MS = 320;
const DISMISS_DRAG = 90;

interface GlassSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Una línea chica debajo del título (para qué es la hoja). */
  subtitle?: string;
  children: ReactNode;
  /** "fit" (por defecto): del alto del contenido. "tall": casi toda la pantalla, como "Nuevo chat". */
  size?: "fit" | "tall";
  /** Clase extra para la hoja (p. ej. otro fondo). */
  className?: string;
  /**
   * Sin "Cancelar" ni título visibles: queda solo la manija (para arrastrar) y el contenido trae su propio encabezado
   * con un botón de cerrar. El título sigue nombrando el diálogo para el lector de pantalla.
   */
  bareHeader?: boolean;
  /**
   * false: decisión obligatoria (aceptar los Términos, los permisos de la fiesta). Sin "Cancelar" ni X, y no se cierra
   * tocando el fondo, con Escape, con el botón atrás ni deslizando. `onClose` no se llama nunca.
   */
  dismissible?: boolean;
  /** Texto del botón de la izquierda: "Cerrar" en las hojas que solo muestran información. */
  closeLabel?: string;
  /** Botones fijos abajo (Confirmar, Enviar…): quedan a la vista mientras el contenido scrollea. */
  footer?: ReactNode;
  /** Encabezado propio en lugar de "Cancelar" y el título (que queda para el lector de pantalla). También se arrastra. */
  header?: ReactNode;
  /** Capa decorativa detrás de todo el contenido, quieta al scrollear (p. ej. el color del flyer). */
  backdrop?: ReactNode;
}

/**
 * Hoja de vidrio oscuro igual a "Nuevo chat" (NewChatSheet, mismo CSS): manija, "Cancelar" a la izquierda y título
 * centrado; en escritorio, diálogo centrado con X. Mide lo que mide su contenido. Se cierra con Cancelar, deslizando
 * hacia abajo desde el encabezado, tocando el fondo, con Escape o con el botón atrás (salvo `dismissible={false}`).
 * Es la hoja de toda la app: no volver a usar otra.
 */
export function GlassSheet(props: GlassSheetProps) {
  const [rendered, setRendered] = useState(props.open);
  if (props.open && !rendered) setRendered(true);

  useEffect(() => {
    if (props.open || !rendered) return;
    const timer = setTimeout(() => setRendered(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [props.open, rendered]);

  if (!rendered || typeof document === "undefined") return null;
  return createPortal(<SheetBody {...props} />, document.body);
}

const noop = () => {};

function SheetBody({
  open,
  onClose,
  title,
  subtitle,
  children,
  size = "fit",
  className,
  bareHeader: bare = false,
  dismissible = true,
  closeLabel = "Cancelar",
  footer,
  header,
  backdrop,
}: GlassSheetProps) {
  const bareHeader = bare || header != null;
  const requestClose = dismissible ? onClose : noop;
  const [visible, setVisible] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useNativeBackHandler(open, requestClose);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const shown = visible && open;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", onKey);
    const unlock = lockPageScroll();
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock();
    };
  }, [open, requestClose]);

  // Si el contenido entra entero, deslizar sobre él no tiene nada que mover: sin esto iOS se lo pasa a la página de atrás.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const update = () => {
      box.style.touchAction = box.scrollHeight > box.clientHeight + 1 ? "" : "pan-x";
    };
    const observer = new ResizeObserver(update);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  const dragHandlers = {
    onTouchStart: (event: TouchEvent) => {
      if (!dismissible) return;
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
      if (drag > DISMISS_DRAG) requestClose();
      setDrag(0);
    },
  };

  return (
    <div className="new-chat" data-open={shown || undefined}>
      <div className="new-chat__backdrop" aria-hidden="true" onClick={requestClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`new-chat__sheet ${size === "fit" ? "new-chat__sheet--fit" : ""} text-ink ${className ?? ""}`}
        data-dragging={dragging || undefined}
        data-dragged={drag > 0 || undefined}
        style={drag > 0 ? ({ translate: `0 ${drag}px` } as CSSProperties) : undefined}
      >
        {backdrop}
        <div {...dragHandlers} className="shrink-0 touch-none px-4 pt-2 sm:pt-4">
          {dismissible && (
            <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-white/25 sm:hidden" />
          )}
          {bareHeader || !dismissible ? (
            <h2
              id={titleId}
              className={bareHeader ? "sr-only" : "m-0 mt-1.5 flex min-h-11 items-center justify-center text-[17px] font-semibold leading-none tracking-[-0.01em]"}
            >
              {title}
            </h2>
          ) : null}
          {bareHeader || !dismissible ? null : (
            <div className="relative mt-1.5 flex min-h-11 items-center justify-center">
              <button
                type="button"
                onClick={onClose}
                className="absolute left-0 -ml-2 flex h-11 items-center rounded-full px-2 text-[16px] leading-none text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:hidden"
              >
                {closeLabel}
              </button>
              <h2 id={titleId} className="m-0 text-[17px] font-semibold leading-none tracking-[-0.01em]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="absolute right-0 -mr-1 hidden size-9 items-center justify-center rounded-full bg-white/[0.08] text-ink-2 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)] transition-colors hover:bg-white/[0.14] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:flex"
              >
                <X className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          )}
          {header}
          {subtitle && !bareHeader && (
            <p className="m-0 -mt-1 pb-1 text-center text-[13px] leading-snug text-ink-3">{subtitle}</p>
          )}
        </div>
        <div
          ref={scrollRef}
          className={`new-chat__scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 ${
            footer ? "pb-3" : "pb-[calc(1rem+var(--root-safe-bottom))]"
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="new-chat__footer shrink-0 flex touch-none flex-col gap-2 border-t border-white/[0.08] px-4 pt-3 pb-[calc(1rem+var(--root-safe-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
