import type { CSSProperties } from "react";

/** Afiches: 2 columnas de 169px en un iPhone (12px entre columnas, ~22px entre filas); más columnas en pantallas anchas. */
export const POSTER_LAYOUT = "grid grid-cols-2 gap-x-3 gap-y-[22px] md:grid-cols-3 md:gap-x-5 lg:grid-cols-4 xl:grid-cols-5";

/**
 * Los días que están lejos de la pantalla no se dibujan ni se miden (`content-visibility: auto`): el bloque de
 * arriba cambia de alto con el scroll y, sin esto, cada cuadro recalculaba la lista entera. El alto estimado es
 * el de un celular (2 afiches o 1 fila por línea); el navegador recuerda el real una vez que lo dibujó. El primer
 * día se dibuja siempre.
 */
export function dayGroupStyle(viewMode: string, count: number, index: number): CSSProperties | undefined {
  if (index === 0) return undefined;
  const estimate = 44 + (viewMode === "list" ? count * 84 : Math.ceil(count / 2) * 280);
  return { contentVisibility: "auto", containIntrinsicSize: `auto ${estimate}px` };
}

/** Carga de la vista Afiches: la misma grilla y la forma de `EventPosterCard`. */
export function PosterGridSkeleton() {
  return (
    <div className={POSTER_LAYOUT} aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((item) => (
        <div key={item} className="flex flex-col gap-2">
          <div className="aspect-[169/212] rounded-[16px] bg-[#16161A] animate-pulse" />
          <div className="h-3.5 w-3/4 rounded-full bg-[#16161A] animate-pulse" />
          <div className="h-3 w-1/2 rounded-full bg-[#16161A] animate-pulse" />
        </div>
      ))}
    </div>
  );
}
