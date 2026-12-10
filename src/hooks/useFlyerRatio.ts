"use client";

import { useEffect, useState } from "react";
import { getImageProps } from "next/image";
import { DEFAULT_FLYER_RATIO, knownFlyerRatio, rememberFlyerRatio } from "@/lib/flyerRatio";

/** Cuánto se espera como máximo a conocer la proporción antes de mostrar la pantalla. */
const MAX_WAIT_MS = 700;

/** Mismas medidas que pide el flyer grande: así lo que se descarga acá es la misma imagen (no se baja dos veces). */
export const FLYER_SIZES = "(max-width: 767px) 100vw, 768px";

/** Si el flyer no carga queda un fondo liso: más bajo, para no dejar un hueco enorme. */
const FAILED_RATIO = 16 / 9;

interface FlyerState {
  src: string | null;
  /** null mientras se espera la imagen; después no cambia más, para que la pantalla no salte. */
  ratio: number | null;
  failed: boolean;
}

/** Proporción del flyer para reservarle el lugar. `ratio` es null solo mientras conviene seguir con el skeleton. */
export function useFlyerRatio(src: string | null): { ratio: number | null; failed: boolean } {
  const [state, setState] = useState<FlyerState>({ src: null, ratio: null, failed: false });
  const known = src ? knownFlyerRatio(src) : null;

  useEffect(() => {
    if (!src || knownFlyerRatio(src)) return;
    let done = false;
    const settle = (ratio: number, failed = false) => {
      if (done) return;
      done = true;
      setState({ src, ratio, failed });
    };
    const { props } = getImageProps({ src, alt: "", fill: true, sizes: FLYER_SIZES });
    const image = new window.Image();
    image.onload = () => settle(rememberFlyerRatio(src, image.naturalWidth, image.naturalHeight) ?? DEFAULT_FLYER_RATIO);
    image.onerror = () => settle(FAILED_RATIO, true);
    image.sizes = FLYER_SIZES;
    if (props.srcSet) image.srcset = props.srcSet;
    image.src = props.src;
    const timer = window.setTimeout(() => settle(DEFAULT_FLYER_RATIO), MAX_WAIT_MS);
    return () => {
      done = true;
      window.clearTimeout(timer);
    };
  }, [src]);

  // Lo que ya se mostró manda sobre lo que se haya aprendido después: la caja no cambia de tamaño.
  if (src && state.src === src) return state;
  return { ratio: known, failed: false };
}
