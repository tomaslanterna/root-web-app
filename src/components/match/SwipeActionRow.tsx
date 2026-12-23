"use client";

import React, { useEffect, useLayoutEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { haptic, prefersReducedMotion } from "@/lib/haptics";
import { swipeIntent } from "@/lib/horizontalSwipe";
import { ACTION_WIDTH, isArmed, labelOpacity, rowOffset } from "@/lib/swipeAction";
import { cn } from "@/lib/utils";

/** Bordes de la pantalla: en el navegador y en Android son del gesto de volver del sistema. */
const EDGE_PX = 24;

interface SwipeActionRowProps {
  children: React.ReactNode;
  icon: React.ReactNode;
  label: string;
  /** Se soltó con la acción armada. */
  onAction: () => void;
  /** Empezó a deslizarse: para ir adelantando lo que haga falta. */
  onStart?: () => void;
  className?: string;
}

/**
 * Fila que se desliza hacia la izquierda para hacer algo, como sumar a la cola en Spotify: sigue al dedo, al pasar el punto
 * la acción se pinta de lima con una vibración y, al soltar, la fila vuelve sola y la hace. Nunca queda abierta.
 *
 * Hacia la derecha no hace nada: ese gesto es del cambio de pestaña. `data-swipe-left` le avisa a `useTabPager` que
 * el de la izquierda es de la fila. Mueve el DOM directo, sin re-render, y escucha pasivo: no frena el scroll vertical.
 */
export function SwipeActionRow({ children, icon, label, onAction, onStart, className }: SwipeActionRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLSpanElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const callbacks = useRef({ onAction, onStart });
  useEffect(() => {
    callbacks.current = { onAction, onStart };
  });

  useEffect(() => {
    const row = rowRef.current;
    const content = contentRef.current;
    const action = actionRef.current;
    const message = messageRef.current;
    const text = labelRef.current;
    if (!row || !content || !action || !message || !text) return;
    const edges = Capacitor.getPlatform() === "ios";
    let start: { x: number; y: number; locked: boolean } | null = null;
    let offset = 0;
    let frame = 0;
    let suppressClick = false;

    const paint = () => {
      frame = 0;
      content.style.transform = `translate3d(${-offset}px, 0, 0)`;
      // Al volver, el mensaje queda quieto y la fila lo tapa.
      if (!start?.locked) return;
      // Centrado en lo que se va descubriendo, como el ícono de Spotify.
      message.style.transform = `translate3d(${(ACTION_WIDTH - offset) / 2}px, 0, 0)`;
      text.style.opacity = String(labelOpacity(offset));
    };
    const arm = (armed: boolean) => {
      if ((action.dataset.armed === "true") === armed) return;
      action.dataset.armed = String(armed);
      haptic(armed ? "medium" : "selection");
    };
    const settle = (run: boolean) => {
      const locked = start?.locked;
      start = null;
      if (!locked) return;
      suppressClick = true;
      cancelAnimationFrame(frame);
      paint();
      content.style.transition = prefersReducedMotion() ? "none" : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
      void content.offsetWidth;
      offset = 0;
      paint();
      if (run) callbacks.current.onAction();
    };
    const onStartTouch = (event: TouchEvent) => {
      suppressClick = false;
      if (event.touches.length !== 1) return settle(false);
      const touch = event.touches[0];
      if (!edges && (touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX)) return;
      start = { x: touch.clientX, y: touch.clientY, locked: false };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      if (!start.locked) {
        const intent = swipeIntent(touch.clientX - start.x, touch.clientY - start.y, -1);
        if (intent === "pending") return;
        if (intent === "cancel") {
          start = null;
          return;
        }
        // Desde acá se cuenta el recorrido, así la fila no pega un salto.
        start = { x: touch.clientX, y: touch.clientY, locked: true };
        content.style.transition = "none";
        action.dataset.armed = "false";
        action.style.visibility = "visible";
        callbacks.current.onStart?.();
      }
      offset = rowOffset(start.x - touch.clientX);
      arm(isArmed(offset));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onEnd = () => settle(isArmed(offset));
    const onCancel = () => settle(false);
    const onSettled = (event: TransitionEvent) => {
      if (event.target === content && !start?.locked) action.style.visibility = "hidden";
    };
    // Deslizar no abre el chat.
    const onClick = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    row.addEventListener("touchstart", onStartTouch, { passive: true });
    row.addEventListener("touchmove", onMove, { passive: true });
    row.addEventListener("touchend", onEnd);
    row.addEventListener("touchcancel", onCancel);
    row.addEventListener("click", onClick, true);
    content.addEventListener("transitionend", onSettled);
    return () => {
      cancelAnimationFrame(frame);
      row.removeEventListener("touchstart", onStartTouch);
      row.removeEventListener("touchmove", onMove);
      row.removeEventListener("touchend", onEnd);
      row.removeEventListener("touchcancel", onCancel);
      row.removeEventListener("click", onClick, true);
      content.removeEventListener("transitionend", onSettled);
    };
  }, []);

  // La pantalla queda guardada oculta al irse (cacheComponents): al volver, la fila tiene que estar en su lugar.
  useLayoutEffect(() => {
    const content = contentRef.current;
    const action = actionRef.current;
    return () => {
      content?.style.removeProperty("transform");
      content?.style.removeProperty("transition");
      if (action) action.style.visibility = "hidden";
    };
  }, []);

  return (
    <div ref={rowRef} data-swipe-left className={cn("relative overflow-hidden", className)}>
      <div
        ref={actionRef}
        data-armed="false"
        aria-hidden="true"
        style={{ visibility: "hidden" }}
        className="group absolute inset-0 flex justify-end bg-surface-2 text-accent transition-colors duration-150 data-[armed=true]:bg-accent data-[armed=true]:text-on-accent"
      >
        <span
          ref={messageRef}
          style={{ width: ACTION_WIDTH }}
          className="flex flex-col items-center justify-center gap-1 px-2 text-center text-[13px] font-semibold leading-tight"
        >
          <span className="transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-data-[armed=true]:scale-125 motion-reduce:transition-none">
            {icon}
          </span>
          <span ref={labelRef}>{label}</span>
        </span>
      </div>
      <div ref={contentRef} className="relative bg-surface">
        {children}
      </div>
    </div>
  );
}
