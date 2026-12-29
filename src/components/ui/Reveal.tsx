"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const SLIDE_MS = 480;
const FADE_MS = 320;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * Algo que aparece (o se va) en medio de la pantalla sin que lo de abajo salte: el lugar se abre de a poco y el contenido
 * sale desde atrás de lo que tiene arriba. Se anima un solo valor, el alto; el contenido va pegado al borde de abajo, así
 * los dos se mueven juntos. Lo que ya estaba al montarse (volver a la pestaña) no se anima.
 *
 * Tiene que quedar montado siempre, con `open` en false cuando no hay nada. Al cerrarse sigue mostrando `children` hasta
 * terminar; si ya no hay, se cierra solo el lugar. El fundido va en cada hijo y no en la caja: con opacidad en un padre,
 * el vidrio (`backdrop-filter`) deja de ver lo que tiene atrás.
 */
export function Reveal({ open, className = "", children }: { open: boolean; className?: string; children?: ReactNode }) {
  const [state, setState] = useState({ open, leaving: false });
  if (state.open !== open) setState({ open, leaving: !open });

  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  const restHeight = useRef(0);
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const inner = innerRef.current;
    if (!box || !inner) return;
    if (wasOpen.current === open) {
      if (open) restHeight.current = inner.offsetHeight;
      return;
    }
    wasOpen.current = open;
    // Si se corta por la mitad, sigue desde donde estaba.
    const from = running.current ? box.offsetHeight : open ? 0 : restHeight.current;
    running.current?.cancel();
    if (open) restHeight.current = inner.offsetHeight;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fades = Array.from(inner.children, (child) =>
      child.animate({ opacity: open ? [0, 1] : [1, 0] }, { duration: still ? 150 : FADE_MS, easing: "ease-out", fill: open ? "none" : "forwards" }),
    );
    const slide = box.animate(
      { height: [`${from}px`, `${open ? restHeight.current : 0}px`] },
      { duration: still ? 0 : SLIDE_MS, easing: EASE, fill: open ? "none" : "forwards" },
    );
    running.current = slide;
    // Suele llegar junto con el listado: arranca cuando ese cuadro pesado ya se pintó, si no se perdería el principio.
    const all = [slide, ...fades];
    all.forEach((animation) => animation.pause());
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (running.current === slide) all.forEach((animation) => animation.play());
    }));
    slide.onfinish = () => {
      if (open) running.current = null;
      else setState((now) => (now.open ? now : { open: false, leaving: false }));
    };
  }, [open]);

  return (
    <div ref={boxRef} className={`relative flex flex-col justify-end ${className}`}>
      <div ref={innerRef} className="flow-root shrink-0">
        {open || state.leaving ? children : null}
      </div>
    </div>
  );
}
