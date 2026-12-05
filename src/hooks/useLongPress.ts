import { useCallback, useEffect, useRef } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

/** Cuánto hay que mantener apretado para que cuente como "mantener" (como en Instagram). */
export const LONG_PRESS_MS = 350;
/** Si el dedo se mueve más que esto antes de tiempo, es un scroll y no un "mantener". */
const MOVE_TOLERANCE_PX = 10;

interface LongPressOptions {
  /** Toque simple. */
  onTap?: () => void;
  /** Se cumplió el tiempo con el dedo quieto. */
  onLongPress: () => void;
  /** Se soltó (o se canceló) después de un "mantener". */
  onRelease?: () => void;
  disabled?: boolean;
}

/**
 * Toque simple vs. mantener apretado sobre un elemento. Mientras se mantiene, la página no scrollea y soltar
 * en cualquier lado de la pantalla termina el gesto; el click que el navegador manda al soltar no cuenta como toque.
 */
export function useLongPress({ onTap, onLongPress, onRelease, disabled = false }: LongPressOptions) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const holding = useRef(false);
  // El click que llega justo después de soltar un "mantener" se ignora.
  const swallowClick = useRef(false);
  const cleanupWindow = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onTap, onLongPress, onRelease });
  useEffect(() => {
    callbacks.current = { onTap, onLongPress, onRelease };
  }, [onTap, onLongPress, onRelease]);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const endHold = useCallback(() => {
    cleanupWindow.current?.();
    cleanupWindow.current = null;
    if (!holding.current) return;
    holding.current = false;
    callbacks.current.onRelease?.();
  }, []);

  useEffect(() => () => {
    clearTimer();
    cleanupWindow.current?.();
  }, []);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    start.current = { x: e.clientX, y: e.clientY };
    swallowClick.current = false;
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      holding.current = true;
      swallowClick.current = true;
      // Desde acá el gesto es de la vista previa: sin scroll y se termina al soltar en cualquier lado.
      const preventScroll = (ev: TouchEvent) => ev.preventDefault();
      window.addEventListener("touchmove", preventScroll, { passive: false });
      window.addEventListener("pointerup", endHold);
      window.addEventListener("pointercancel", endHold);
      window.addEventListener("touchend", endHold);
      window.addEventListener("touchcancel", endHold);
      window.addEventListener("blur", endHold);
      cleanupWindow.current = () => {
        window.removeEventListener("touchmove", preventScroll);
        window.removeEventListener("pointerup", endHold);
        window.removeEventListener("pointercancel", endHold);
        window.removeEventListener("touchend", endHold);
        window.removeEventListener("touchcancel", endHold);
        window.removeEventListener("blur", endHold);
      };
      callbacks.current.onLongPress();
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!timer.current || !start.current) return;
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_TOLERANCE_PX) clearTimer();
  };

  const onPointerUp = () => {
    clearTimer();
    endHold();
  };

  const onClick = (e: ReactMouseEvent) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!disabled) callbacks.current.onTap?.();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    onClick,
    // Sin menú contextual ni "guardar imagen" del sistema al mantener sobre la foto.
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  };
}
