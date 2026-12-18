import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type TouchEvent } from "react";

/** Cuánto hay que mantener apretado para "agarrar" la píldora desde cualquier pestaña. Un toque normal en el iPhone
 * puede durar 200 ms o más: por debajo de esto se confundía con un agarre. */
const LONG_PRESS_MS = 350;
/** Si el dedo se mueve más que esto antes del long press, no es un agarre (es un toque o un gesto). */
const MOVE_TOLERANCE_PX = 10;
/** Sobre la pestaña activa no hace falta esperar: deslizar en horizontal ya agarra la píldora (como en iOS). */
const ACTIVE_DRAG_START_PX = 8;

interface TabDragOptions {
  /** Cantidad de pestañas (slots iguales). */
  count: number;
  /** Relleno lateral de la barra, el mismo que --root-nav-pad. */
  padding: number;
  /** Se llama al tocar o al soltar la lupa sobre una pestaña distinta de la activa. */
  onSelect: (index: number) => void;
  /** Se llama al tocar la pestaña que ya está activa (por ejemplo, para volver al tope de la pantalla). */
  onReselect?: (index: number) => void;
  activeIndex: number;
  /** La burbuja (useTabBubble): agarrarla, moverla con el dedo (x en pt desde el borde izquierdo de la barra) y
   * soltarla sobre una pestaña (-1 si el gesto se cortó: vuelve a la suya). */
  onGrab?: (x: number) => void;
  onMove?: (x: number) => void;
  onRelease?: (index: number) => void;
}

export interface TabDragState {
  /** Pestaña que quedaría elegida si se suelta ahora. */
  index: number;
}

/**
 * Gesto de la tab bar de WhatsApp: mantener apretado sobre la barra (o deslizar desde la pestaña activa) "agarra" la
 * píldora, que se vuelve una lupa de vidrio y sigue al dedo; al soltar vuelve a ser la píldora oscura sobre la pestaña
 * de debajo y se navega a esa. Un toque normal sigue funcionando como siempre (los links no se enteran).
 *
 * Para que la lupa siga al dedo sin trabarse, su posición no pasa por React: se le pasa a la burbuja (onMove) una vez
 * por cuadro (requestAnimationFrame), y la burbuja la sigue con su resorte de arrastre. React solo se entera al agarrar,
 * al soltar y cuando cambia la pestaña que quedaría elegida.
 */
export function useTabDrag({ count, padding, onSelect, onReselect, activeIndex, onGrab, onMove, onRelease }: TabDragOptions) {
  const [drag, setDrag] = useState<TabDragState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef(0);
  const pendingX = useRef(0);
  const nodeRef = useRef<HTMLElement | null>(null);
  const start = useRef<{ x: number; y: number; id: number; onActive: boolean } | null>(null);
  const lastIndex = useRef(-1);
  const dragging = useRef(false);
  const suppressClick = useRef(false);
  const bubble = useRef({ onGrab, onMove, onRelease });
  useEffect(() => {
    bubble.current = { onGrab, onMove, onRelease };
  });

  const measure = useCallback(
    (node: HTMLElement, clientX: number) => {
      const rect = node.getBoundingClientRect();
      // La barra se agranda un poco mientras se arrastra (scale): se mide sin esa escala.
      const scale = node.offsetWidth ? rect.width / node.offsetWidth : 1;
      const inner = node.offsetWidth - 2 * padding;
      const slot = inner / count;
      const pos = (clientX - rect.left) / scale;
      const rel = pos - padding;
      const index = Math.min(count - 1, Math.max(0, Math.floor(rel / slot)));
      return { pos, index };
    },
    [count, padding],
  );

  // Un cuadro: mueve la lupa y, solo si cambió la pestaña de debajo, avisa a React (y vibra en Android).
  const paint = useCallback(() => {
    frame.current = 0;
    const node = nodeRef.current;
    if (!node || !dragging.current) return;
    const { pos, index } = measure(node, pendingX.current);
    bubble.current.onMove?.(pos);
    if (index !== lastIndex.current) {
      lastIndex.current = index;
      navigator.vibrate?.(5);
      setDrag({ index });
    }
  }, [measure]);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    start.current = null;
    dragging.current = false;
    lastIndex.current = -1;
    setDrag(null);
  }, []);

  // Cortar el gesto desde afuera o porque el sistema lo canceló: si la burbuja estaba agarrada, vuelve a su pestaña.
  const cancel = useCallback(() => {
    if (dragging.current) bubble.current.onRelease?.(-1);
    reset();
  }, [reset]);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
    },
    [],
  );

  const beginDrag = (node: HTMLElement, pointerId: number, clientX: number) => {
    clearTimeout(timer.current);
    dragging.current = true;
    nodeRef.current = node;
    try {
      node.setPointerCapture(pointerId);
    } catch {
      // El puntero ya no existe: no pasa nada, el gesto sigue con los eventos que lleguen.
    }
    // La burbuja se agarra ya, antes de que React marque la barra como "arrastrando".
    const { pos, index } = measure(node, clientX);
    bubble.current.onGrab?.(pos);
    pendingX.current = clientX;
    lastIndex.current = index;
    navigator.vibrate?.(8);
    setDrag({ index });
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const node = event.currentTarget;
    const { clientX, clientY, pointerId } = event;
    const onActive = activeIndex >= 0 && measure(node, clientX).index === activeIndex;
    start.current = { x: clientX, y: clientY, id: pointerId, onActive };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!start.current || dragging.current) return;
      beginDrag(node, pointerId, start.current.x);
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!start.current || event.pointerId !== start.current.id) return;
    if (!dragging.current) {
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      if (start.current.onActive && Math.abs(dx) > ACTIVE_DRAG_START_PX && Math.abs(dx) > Math.abs(dy)) {
        beginDrag(event.currentTarget, event.pointerId, event.clientX);
        return;
      }
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
        clearTimeout(timer.current);
        start.current = null;
      }
      return;
    }
    pendingX.current = event.clientX;
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  };

  // El click que el navegador manda después de soltar no tiene que volver a abrir el link que quedó debajo del dedo.
  const swallowNextClick = () => {
    suppressClick.current = true;
    setTimeout(() => {
      suppressClick.current = false;
    }, 400);
  };

  // Suelta la lupa: vuelve enseguida a ser la píldora oscura (en WhatsApp tarda ~150 ms) y navega si cambió de pestaña.
  // Se llama desde pointerup y, por si WebKit no lo manda tras el long press, también desde touchend y el click.
  const finish = (node: HTMLElement, clientX: number) => {
    if (!dragging.current) return;
    const { index } = measure(node, clientX);
    swallowNextClick();
    bubble.current.onRelease?.(index);
    reset();
    if (index !== activeIndex) onSelect(index);
  };

  // Un toque (sin agarre): se navega al levantar el dedo, sin esperar el click. En iOS, con touch-action: none y el
  // long press armado, el click a veces llegaba tarde o no llegaba y había que tocar dos veces.
  const tap = (node: HTMLElement, clientX: number) => {
    if (!start.current || dragging.current) return;
    const { index } = measure(node, clientX);
    reset();
    if (index === activeIndex) {
      // La pestaña actual: se avisa al soltar el dedo, sin esperar el click, que en iOS a veces no llegaba.
      if (onReselect) {
        swallowNextClick();
        onReselect(index);
      }
      return;
    }
    swallowNextClick();
    onSelect(index);
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!start.current || event.pointerId !== start.current.id) return;
    if (dragging.current) {
      finish(event.currentTarget, event.clientX);
      return;
    }
    tap(event.currentTarget, event.clientX);
  };

  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    if (dragging.current) finish(event.currentTarget, touch.clientX);
    else tap(event.currentTarget, touch.clientX);
  };

  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (dragging.current) finish(event.currentTarget, event.clientX);
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // En iOS mantener apretado un link abre su vista previa: dentro de la barra se apaga.
  const onContextMenu = (event: MouseEvent<HTMLElement>) => event.preventDefault();

  return {
    drag,
    /** Para cortar el gesto desde afuera (por ejemplo, si cambió la ruta). */
    cancel,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      onTouchEnd,
      onClickCapture,
      onContextMenu,
    },
  };
}
