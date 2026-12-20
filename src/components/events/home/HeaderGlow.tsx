"use client";

import "./home.css";
import * as React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/** Lo que tarda el reflejo en pasar de un afiche al otro (también en `home.css`). */
const GLOW_FADE_MS = 600;

interface GlowLayer {
  src: string;
  ready: boolean;
}

/**
 * Reflejo difuminado del primer destacado, de 300px desde arriba de la pantalla: le da color al vidrio del header y de
 * los filtros. Se pone una vez detrás de la página y otra dentro de cada bloque opaco. Un bloque que no está pegado arriba
 * pone en su estilo `--glow-top` = lo que está corrido (en negativo), para que las partes coincidan. Decorativo; en escritorio no va (ahí está la barra de arriba).
 *
 * Cuando cambia el primer destacado ("No me interesa"), el afiche nuevo entra con un fundido encima del anterior cuando
 * terminó de cargar, y recién ahí se saca el viejo: el color del fondo cambia sin pasar por negro.
 */
export function HeaderGlow({ src, className }: { src: string | null; className?: string }) {
  const [layers, setLayers] = React.useState<GlowLayer[]>(() => (src ? [{ src, ready: true }] : []));
  const [lastSrc, setLastSrc] = React.useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setLayers((current) => {
      if (!src) return [];
      // Queda solo el último que ya se veía, abajo del nuevo.
      const shown = current.filter((layer) => layer.ready && layer.src !== src).slice(-1);
      return [...shown, { src, ready: false }];
    });
  }

  const top = layers[layers.length - 1];
  React.useEffect(() => {
    if (layers.length < 2 || !top?.ready) return;
    const timer = window.setTimeout(() => setLayers((current) => current.slice(-1)), GLOW_FADE_MS + 50);
    return () => window.clearTimeout(timer);
  }, [layers.length, top?.ready]);

  const markReady = React.useCallback((loaded: string) => {
    setLayers((current) => current.map((layer) => (layer.src === loaded ? { ...layer, ready: true } : layer)));
  }, []);

  if (layers.length === 0) return null;
  return (
    <div aria-hidden="true" className={cn("home-glow md:hidden", className)}>
      {layers.map((layer) => (
        <div key={layer.src} className="home-glow__layer">
          {/* Imagen chiquita: con 48px de blur no hace falta más resolución. */}
          <Image
            src={layer.src}
            alt=""
            width={128}
            height={160}
            loading="eager"
            draggable={false}
            onLoad={() => markReady(layer.src)}
            onError={() => markReady(layer.src)}
            data-ready={layer.ready ? undefined : "false"}
            className="home-glow__image object-cover max-w-none"
          />
        </div>
      ))}
    </div>
  );
}
