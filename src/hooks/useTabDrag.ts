import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

/** Cuánto hay que mantener apretado para "agarrar" la píldora. */
const LONG_PRESS_MS = 250;
/** Si el dedo se mueve más que esto antes del long press, no es un agarre (es un toque o un gesto). */
const MOVE_TOLERANCE_PX = 10;

interface TabDragOptions {
  /** Cantidad de pestañas (slots iguales). */
  count: number;
  /** Relleno lateral de la barra, el mismo que --root-nav-pad. */
  padding: number;
  /** Se llama al soltar sobre una pestaña distinta de la activa. */
  onSelect: (index: number) => void;
  activeIndex: number;
}

interface DragState {
  /** Desplazamiento de la píldora en px desde el borde izquierdo del primer slot. */
  x: number;
  /** Pestaña que quedaría elegida si se suelta ahora. */
  index: number;
}

/**
 * Gesto de la tab bar de WhatsApp: mantener apretado sobre la barra "agarra" la píldora, que sigue al dedo; al soltar
 * sobre una pestaña se navega a esa. Un toque normal sigue funcionando como siempre (los links no se enteran).
 */
export function useTabDrag({ count, padding, onSelect, activeIndex }: TabDragOptions) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const dragging = useRef(false);
  const suppressClick = useRef(false);

  const measure = useCallback(
    (node: HTMLElement, clientX: number): DragState => {
      const rect = node.getBoundingClientRect();
      const inner = rect.width - 2 * padding;
      const slot = inner / count;
      const rel = clientX - rect.left - padding;
      const index = Math.min(count - 1, Math.max(0, Math.floor(rel / slot)));
      const x = Math.min(inner - slot, Math.max(0, rel - slot / 2));
      return { x, index };
    },
    [count, padding],
  );

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    start.current = null;
    dragging.current = false;
    setDrag(null);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const node = event.currentTarget;
    const { clientX, clientY, pointerId } = event;
    start.current = { x: clientX, y: clientY, id: pointerId };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!start.current) return;
      dragging.current = true;
      try {
        node.setPointerCapture(pointerId);
      } catch {
        // El puntero ya no existe: no pasa nada, el gesto sigue con los eventos que lleguen.
      }
      navigator.vibrate?.(8);
      setDrag(measure(node, start.current.x));
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!start.current || event.pointerId !== start.current.id) return;
    if (!dragging.current) {
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
        clearTimeout(timer.current);
        start.current = null;
      }
      return;
    }
    setDrag(measure(event.currentTarget, event.clientX));
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!start.current || event.pointerId !== start.current.id) return;
    if (dragging.current) {
      const { index } = measure(event.currentTarget, event.clientX);
      // El click que el navegador manda después de soltar no tiene que abrir el link que quedó debajo del dedo.
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 400);
      reset();
      if (index !== activeIndex) onSelect(index);
      return;
    }
    reset();
  };

  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // En iOS mantener apretado un link abre su vista previa: dentro de la barra se apaga.
  const onContextMenu = (event: MouseEvent<HTMLElement>) => event.preventDefault();

  return {
    drag,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: reset,
      onClickCapture,
      onContextMenu,
    },
  };
}
