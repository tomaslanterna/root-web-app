/** Cuánto hay que scrollear (px) para que el título grande termine de pasar a la barra de vidrio. */
export const HEADER_FADE_PX = 40;

/** Avance del encabezado: 0 arriba de todo, 1 con la barra de vidrio entera. El rebote de iOS (negativo) cuenta como 0. */
export function headerProgress(scrollY: number): number {
  return Math.min(1, Math.max(0, scrollY / HEADER_FADE_PX));
}
