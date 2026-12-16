"use client";

import { useEffect, useRef, type RefObject } from "react";
import { easeAngle, unwrapAngle } from "@/lib/crewFinder";

/**
 * Gira el radar con la brújula de forma fluida: en cada cuadro (requestAnimationFrame) acerca el ángulo dibujado al de
 * la brújula y lo escribe en la variable CSS `--radar-rot` del elemento, sin volver a renderizar React. El ángulo va
 * desenrollado (sin saltos de 359° a 0°), así nada da la vuelta larga al cruzar el norte. Sin brújula queda en 0.
 */
export function useSmoothHeading(ref: RefObject<HTMLElement | null>, heading: number | null): void {
  const targetRef = useRef<number | null>(null);
  const currentRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = (value: number) => el.style.setProperty("--radar-rot", value.toFixed(2));

    if (heading === null) {
      targetRef.current = null;
      currentRef.current = null;
      write(0);
      return;
    }
    const target = unwrapAngle(targetRef.current, heading);
    targetRef.current = target;
    if (currentRef.current === null) {
      currentRef.current = target;
      write(target);
      return;
    }
    if (frameRef.current !== null) return;

    const step = (time: number) => {
      const dt = lastTimeRef.current === null ? 16 : time - lastTimeRef.current;
      lastTimeRef.current = time;
      const goal = targetRef.current;
      const current = currentRef.current;
      if (goal === null || current === null) {
        frameRef.current = null;
        lastTimeRef.current = null;
        return;
      }
      const next = easeAngle(current, goal, dt);
      currentRef.current = next;
      write(next);
      if (next === goal) {
        frameRef.current = null;
        lastTimeRef.current = null;
        return;
      }
      frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  }, [ref, heading]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    },
    [],
  );
}
