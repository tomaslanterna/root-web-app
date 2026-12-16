"use client";

import React, { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Avisa a las demás filas que una se abrió, para que se cierren (como en Mail o WhatsApp). */
const OPENED = "root:swipe-row-open";

interface SwipeActionRowProps {
  children: React.ReactNode;
  /** Botón que aparece a la derecha al deslizar la fila hacia la izquierda. */
  action: React.ReactNode;
  /** Ancho del botón en px. */
  actionWidth?: number;
  className?: string;
}

/**
 * Fila que se desliza hacia la izquierda para mostrar una acción.
 *
 * Usa el scroll horizontal nativo con scroll-snap: sin listeners de touch, así el scroll vertical de la lista no espera
 * a JavaScript, y el rebote y la inercia son los del sistema. El swipe entre tabs no arranca sobre la fila
 * (`data-no-swipe`, y además `useHorizontalSwipe` ignora las filas con scroll horizontal).
 */
export function SwipeActionRow({ children, action, actionWidth = 116, className }: SwipeActionRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onScroll = () => {
      const open = node.scrollLeft > 8;
      if (open && !openRef.current) window.dispatchEvent(new CustomEvent(OPENED, { detail: node }));
      openRef.current = open;
    };
    const onOtherOpened = (event: Event) => {
      if ((event as CustomEvent<HTMLElement>).detail !== node && node.scrollLeft > 0) node.scrollTo({ left: 0, behavior: "smooth" });
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener(OPENED, onOtherOpened);
    return () => {
      node.removeEventListener("scroll", onScroll);
      window.removeEventListener(OPENED, onOtherOpened);
    };
  }, []);

  // La pantalla queda guardada oculta al irse (cacheComponents): al volver, la fila tiene que estar cerrada.
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      if (node) node.scrollLeft = 0;
      openRef.current = false;
    };
  }, []);

  // Con la fila abierta, tocarla la cierra en vez de abrir el chat.
  const closeIfOpen = (event: React.MouseEvent) => {
    const node = ref.current;
    if (!node || node.scrollLeft <= 8) return;
    event.preventDefault();
    event.stopPropagation();
    node.scrollTo({ left: 0, behavior: "smooth" });
  };

  return (
    <div
      ref={ref}
      data-no-swipe
      className={cn("flex overflow-x-auto overscroll-x-contain snap-x snap-mandatory", className)}
    >
      <div className="w-full shrink-0 snap-start snap-always" onClickCapture={closeIfOpen}>
        {children}
      </div>
      <div className="shrink-0 snap-end flex" style={{ width: actionWidth }}>
        {action}
      </div>
    </div>
  );
}
