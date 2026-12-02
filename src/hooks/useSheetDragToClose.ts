"use client";

import { useRef, useState, type CSSProperties, type TouchEvent } from "react";

/** Cuánto hay que bajar la hoja (px) para que se cierre al soltar. */
const DISMISS_DRAG = 110;

/**
 * Hojas que se cierran deslizando hacia abajo desde la barrita o el encabezado (las que no usan BottomSheet).
 * `handleProps` va en la zona de agarre y `sheetStyle` en la hoja, que sigue al dedo y vuelve si no se bajó lo suficiente.
 */
export function useSheetDragToClose(onClose: () => void) {
  const start = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);

  const handleProps = {
    onTouchStart: (event: TouchEvent) => {
      start.current = event.touches[0].clientY;
      setDragging(true);
    },
    onTouchMove: (event: TouchEvent) => {
      if (start.current !== null) setDrag(Math.max(0, event.touches[0].clientY - start.current));
    },
    onTouchEnd: () => {
      if (start.current === null) return;
      start.current = null;
      setDragging(false);
      if (drag > DISMISS_DRAG) onClose();
      setDrag(0);
    },
    className: "touch-none",
  };

  const sheetStyle: CSSProperties = {
    transform: drag ? `translateY(${drag}px)` : undefined,
    transition: dragging ? "none" : "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)",
  };

  return { handleProps, sheetStyle };
}
