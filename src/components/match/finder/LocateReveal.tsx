"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export interface RevealOrigin {
  x: number;
  y: number;
}

interface LocateRevealProps {
  /** De dónde se abre (el punto de la persona en el radar). null: ya abierta, sin animación (entró por el push `?u=`). */
  origin: RevealOrigin | null;
  /** Al cerrar, el círculo se cierra hacia el mismo punto y recién después llama a `onClosed`. */
  closing: boolean;
  onClosed: () => void;
  children: ReactNode;
}

const OPEN_MS = 360;
const CLOSE_MS = 240;
const FADE_MS = 150;

/**
 * Entrada a Localizar sin tocar `LocateView`: un contenedor negro a pantalla completa que se abre con `clip-path` en
 * círculo desde la foto de la persona y se cierra hacia ella. Es solo visual: la búsqueda (`setTargetId`) ya arrancó en
 * el mismo toque. Con "reducir movimiento", un fundido de 150 ms.
 */
export function LocateReveal({ origin, closing, onClosed, children }: LocateRevealProps) {
  const [reduced] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [open, setOpen] = useState(origin === null);
  // Sin origen (entró por el push) se cierra hacia el centro de la pantalla.
  const [at] = useState<RevealOrigin>(
    () => origin ?? (typeof window !== "undefined" ? { x: window.innerWidth / 2, y: window.innerHeight / 2 } : { x: 0, y: 0 }),
  );
  const closedRef = useRef(onClosed);
  useEffect(() => {
    closedRef.current = onClosed;
  }, [onClosed]);

  useEffect(() => {
    if (open) return;
    // Dos cuadros: el primero pinta el círculo cerrado, el segundo arranca la transición.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setOpen(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [open]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => closedRef.current(), reduced ? FADE_MS : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [closing, reduced]);

  const visible = open && !closing;
  const center = `${at.x}px ${at.y}px`;
  const style: CSSProperties = reduced
    ? { opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease-out` }
    : {
        clipPath: visible ? `circle(150% at ${center})` : `circle(0px at ${center})`,
        transition: closing
          ? `clip-path ${CLOSE_MS}ms cubic-bezier(.4,0,1,1)`
          : `clip-path ${OPEN_MS}ms cubic-bezier(.2,.8,.2,1)`,
      };
  return (
    <div className="fixed inset-0 z-[65] bg-black" style={style}>
      {children}
    </div>
  );
}
