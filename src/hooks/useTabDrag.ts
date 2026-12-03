import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type TouchEvent } from "react";

/** Cuánto hay que mantener apretado para "agarrar" la píldora desde cualquier pestaña. */
const LONG_PRESS_MS = 250;
/** Si el dedo se mueve más que esto antes del long press, no es un agarre (es un toque o un gesto). */
const MOVE_TOLERANCE_PX = 10;
/** Sobre la pestaña activa no hace falta esperar: deslizar en horizontal ya agarra la píldora (como en iOS). */
const ACTIVE_DRAG_START_PX = 6;
/** Estiramiento máximo de la lupa al moverla rápido (fracción del ancho). */
const MAX_STRETCH = 0.2;

interface TabDragOptions {
  /** Cantidad de pestañas (slots iguales). */
  count: number;
  /** Relleno lateral de la barra, el mismo que --root-nav-pad. */
  padding: number;
  /** Se llama al soltar sobre una pestaña distinta de la activa. */
  onSelect: (index: number) => void;
  activeIndex: number;
}

export interface TabDragState {
  /** Desplazamiento de la lupa en px desde el borde izquierdo del primer slot. */
  x: number;
  /** Pestaña que quedaría elegida si se suelta ahora. */
  index: number;
  /** Ancho de un slot en px. */
  slot: number;
  /** Estiramiento por velocidad, de 0 a MAX_STRETCH. */
  stretch: number;
}

/** Cuánto agrandar la pestaña `index` según lo cerca que está del centro de la lupa (0 lejos, 1 justo debajo). */
export function lensMagnification(drag: TabDragState, index: number) {
  const distance = Math.abs(drag.x - index * drag.slot);
  return Math.max(0, 1 - distance / drag.slot);
}

/**
 * Gesto de la tab bar de WhatsApp: mantener apretado sobre la barra (o deslizar desde la pestaña activa) "agarra" la
 * píldora, que se vuelve una lupa de vidrio y sigue al dedo; al soltar vuelve a ser la píldora oscura sobre la pestaña
 * de debajo y se navega a esa. Un toque normal sigue funcionando como siempre (los links no se enteran).
 */
export function useTabDrag({ count, padding, onSelect, activeIndex }: TabDragOptions) {
  const [drag, setDrag] = useState<TabDragState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stillTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number; id: number; onActive: boolean } | null>(null);
  const last = useRef<{ x: number; t: number; v: number }>({ x: 0, t: 0, v: 0 });
  const lastIndex = useRef(-1);
  const dragging = useRef(false);
  const suppressClick = useRef(false);

  const measure = useCallback(
    (node: HTMLElement, clientX: number, stretch = 0): TabDragState => {
      const rect = node.getBoundingClientRect();
      // La barra se agranda un poco mientras se arrastra (scale): se mide sin esa escala.
      const scale = node.offsetWidth ? rect.width / node.offsetWidth : 1;
      const inner = node.offsetWidth - 2 * padding;
      const slot = inner / count;
      const rel = (clientX - rect.left) / scale - padding;
      const index = Math.min(count - 1, Math.max(0, Math.floor(rel / slot)));
      const x = Math.min(inner - slot, Math.max(0, rel - slot / 2));
      return { x, index, slot, stretch };
    },
    [count, padding],
  );

  const tick = (index: number) => {
    if (index === lastIndex.current) return;
    lastIndex.current = index;
    navigator.vibrate?.(5);
  };

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(stillTimer.current);
    start.current = null;
    dragging.current = false;
    setDrag(null);
  }, []);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(stillTimer.current);
    },
    [],
  );

  const beginDrag = (node: HTMLElement, pointerId: number, clientX: number) => {
    clearTimeout(timer.current);
    dragging.current = true;
    try {
      node.setPointerCapture(pointerId);
    } catch {
      // El puntero ya no existe: no pasa nada, el gesto sigue con los eventos que lleguen.
    }
    last.current = { x: clientX, t: performance.now(), v: 0 };
    const state = measure(node, clientX);
    lastIndex.current = state.index;
    navigator.vibrate?.(8);
    setDrag(state);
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
    const node = event.currentTarget;
    if (!dragging.current) {
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      if (start.current.onActive && Math.abs(dx) > ACTIVE_DRAG_START_PX && Math.abs(dx) > Math.abs(dy)) {
        beginDrag(node, event.pointerId, event.clientX);
        return;
      }
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
        clearTimeout(timer.current);
        start.current = null;
      }
      return;
    }
    // Velocidad suavizada: cuanto más rápido se mueve, más se estira la lupa (y vuelve a redondearse al parar).
    const now = performance.now();
    const dt = Math.max(1, now - last.current.t);
    const v = 0.7 * last.current.v + 0.3 * ((event.clientX - last.current.x) / dt);
    last.current = { x: event.clientX, t: now, v };
    const stretch = Math.min(MAX_STRETCH, Math.abs(v) * 0.08);
    const state = measure(node, event.clientX, stretch);
    tick(state.index);
    setDrag(state);
    clearTimeout(stillTimer.current);
    stillTimer.current = setTimeout(() => {
      last.current.v = 0;
      setDrag((current) => (current ? { ...current, stretch: 0 } : current));
    }, 80);
  };

  // Suelta la lupa: vuelve enseguida a ser la píldora oscura (en WhatsApp tarda ~150 ms) y navega si cambió de pestaña.
  // Se llama desde pointerup y, por si WebKit no lo manda tras el long press, también desde touchend y el click.
  const finish = (node: HTMLElement, clientX: number) => {
    if (!dragging.current) return;
    const { index } = measure(node, clientX);
    // El click que el navegador manda después de soltar no tiene que abrir el link que quedó debajo del dedo.
    suppressClick.current = true;
    setTimeout(() => {
      suppressClick.current = false;
    }, 400);
    reset();
    if (index !== activeIndex) onSelect(index);
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!start.current || event.pointerId !== start.current.id) return;
    if (dragging.current) {
      finish(event.currentTarget, event.clientX);
      return;
    }
    reset();
  };

  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const touch = event.changedTouches[0];
    if (dragging.current && touch) finish(event.currentTarget, touch.clientX);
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
    cancel: reset,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: reset,
      onTouchEnd,
      onClickCapture,
      onContextMenu,
    },
  };
}
