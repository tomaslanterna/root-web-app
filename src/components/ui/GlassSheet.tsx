"use client";

import "@/components/chat/new-chat-sheet.css";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useNativeBackHandler } from "@/hooks/useNativeBack";

const CLOSE_MS = 320;
const DISMISS_DRAG = 90;

interface GlassSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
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
}

/**
 * Hoja de vidrio oscuro igual a "Nuevo chat" (NewChatSheet, mismo CSS): manija, "Cancelar" a la izquierda y título
 * centrado; en escritorio, diálogo centrado con X. Mide lo que mide su contenido. Se cierra con Cancelar, deslizando
 * hacia abajo desde el encabezado, tocando el fondo, con Escape o con el botón atrás.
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

function SheetBody({ open, onClose, title, children, size = "fit", className, bareHeader = false }: GlassSheetProps) {
  const [visible, setVisible] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<number | null>(null);
  const titleId = useId();

  useNativeBackHandler(open, onClose);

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
    const body = document.body.style;
    const previous = { overflow: body.overflow };
    body.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      Object.assign(body, previous);
    };
  }, [open, onClose]);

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

  return (
    <div className="new-chat" data-open={shown || undefined}>
      <div className="new-chat__backdrop" aria-hidden="true" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`new-chat__sheet ${size === "fit" ? "new-chat__sheet--fit" : ""} text-ink ${className ?? ""}`}
        data-dragging={dragging || undefined}
        data-dragged={drag > 0 || undefined}
        style={drag > 0 ? ({ translate: `0 ${drag}px` } as CSSProperties) : undefined}
      >
        <div {...dragHandlers} className="shrink-0 touch-none px-4 pt-2 sm:pt-4">
          <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-white/25 sm:hidden" />
          {bareHeader ? (
            <h2 id={titleId} className="sr-only">
              {title}
            </h2>
          ) : (
            <div className="relative mt-1.5 flex min-h-11 items-center justify-center">
              <button
                type="button"
                onClick={onClose}
                className="absolute left-0 -ml-2 flex h-11 items-center rounded-full px-2 text-[16px] leading-none text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:hidden"
              >
                Cancelar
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
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-[calc(1rem+var(--root-safe-bottom))]">
          {children}
        </div>
      </div>
    </div>
  );
}
