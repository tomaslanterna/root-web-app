"use client";

import { useEffect, useRef, useState } from "react";
import { swipeIntent, swipeThreshold } from "@/lib/horizontalSwipe";

/** false si el elemento está oculto (display: none propio o de un ancestro, como una pantalla guardada por Activity). */
export function isShown(el: HTMLElement) {
  if (typeof el.checkVisibility === "function") return el.checkVisibility();
  return el.getClientRects().length > 0;
}

/**
 * ¿Hay una capa abierta encima de `node`, o el gesto empezó en `from`, dentro de una fila con scroll horizontal?
 * Es caro: se mira recién cuando el gesto resulta horizontal, no en cada toque, así un scroll vertical no paga nada al
 * empezar.
 */
export function isSwipeBlocked(node: HTMLElement, from: Element | null) {
  // Solo capas visibles: las pantallas que se dejaron atrás siguen en el DOM ocultas (cacheComponents las guarda con
  // <Activity>), y una capa suya no tiene que frenar el gesto en la pantalla de ahora.
  if (Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], [role="dialog"], [data-swipe-block]')).some((dialog) => dialog !== node && !dialog.contains(node) && isShown(dialog))) return true;
  let target = from;
  while (target && target !== node) {
    if (target.scrollWidth > target.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(target).overflowX)) return true;
    target = target.parentElement;
  }
  return false;
}

// Scoped to the owning screen, never a document-level gesture handler.
export function useHorizontalSwipe(direction: -1 | 1, enabled: boolean, onComplete: () => void,
  feedback?: { onProgress: (distance: number) => void; onCancel: () => void },
  // scope: listen on the closest ancestor matching the selector instead of the ref node.
  // edges: accept touches that start on the screen edges (only where no system gesture owns them).
  // passive: listen to touchmove without blocking scroll. For gestures that only navigate at the end and give no
  // feedback (the tab swipe on <body>): a non-passive listener there makes every vertical scroll in the app wait
  // for JavaScript before it starts. The cost is that a horizontal swipe can scroll the page a little vertically.
  { scope, edges = false, passive = false }: { scope?: string; edges?: boolean; passive?: boolean } = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(onComplete);
  const feedbackRef = useRef(feedback);
  const [distance, setDistance] = useState(0);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { callback.current = onComplete; }, [onComplete]);
  useEffect(() => { feedbackRef.current = feedback; }, [feedback]);
  useEffect(() => {
    const node: HTMLElement | null | undefined = scope ? ref.current?.closest<HTMLElement>(scope) : ref.current;
    if (!node || !enabled) return;
    let start: { x: number; y: number; locked: boolean; target: Element | null } | null = null;
    let delta = 0;
    let suppressClick = false;
    const reset = () => { start = null; delta = 0; setDistance(0); setDragging(false); };
    const begin = (event: TouchEvent) => {
      if (start?.locked) feedbackRef.current?.onCancel();
      suppressClick = false;
      reset();
      if (event.touches.length !== 1) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input,textarea,select,button,[contenteditable="true"],[data-no-swipe],[role="slider"]')) return;
      const touch = event.touches[0];
      if (!edges && (touch.clientX < 24 || touch.clientX > window.innerWidth - 24)) return;
      start = { x: touch.clientX, y: touch.clientY, locked: false, target };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1) { if (start.locked) feedbackRef.current?.onCancel(); reset(); return; }
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!start.locked) {
        const intent = swipeIntent(dx, dy, direction);
        if (intent === "cancel") { reset(); return; }
        if (intent === "pending") return;
        if (isSwipeBlocked(node, start.target)) { reset(); return; }
        start.locked = true;
        setDragging(true);
      }
      if (!passive && event.cancelable) event.preventDefault();
      event.stopPropagation();
      delta = Math.min(node.clientWidth, Math.max(0, dx * direction));
      setDistance(delta * direction);
      feedbackRef.current?.onProgress(delta * direction);
    };
    const end = () => {
      const complete = !!start?.locked && delta >= swipeThreshold(node.clientWidth);
      suppressClick = !!start?.locked;
      reset();
      if (complete) callback.current();
      else if (suppressClick) feedbackRef.current?.onCancel();
    };
    const cancel = () => { suppressClick = !!start?.locked; reset(); if (suppressClick) feedbackRef.current?.onCancel(); };
    const click = (event: MouseEvent) => { if (suppressClick) { event.preventDefault(); event.stopPropagation(); suppressClick = false; } };
    node.addEventListener("touchstart", begin, { passive: true });
    node.addEventListener("touchmove", move, { passive });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", cancel);
    node.addEventListener("click", click, true);
    return () => {
      node.removeEventListener("touchstart", begin); node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end); node.removeEventListener("touchcancel", cancel); node.removeEventListener("click", click, true);
    };
  }, [direction, enabled, scope, edges, passive]);
  return { ref, distance, dragging };
}
