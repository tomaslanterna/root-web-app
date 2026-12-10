/**
 * Proporción (ancho / alto) de los flyers ya vistos. La API no manda las medidas, así que se guardan apenas una
 * imagen carga (tarjeta del listado o detalle). Con eso el detalle reserva el lugar justo y no salta.
 */
const ratios = new Map<string, number>();

/** 4:5, la forma más común: se usa mientras no se sabe la real. */
export const DEFAULT_FLYER_RATIO = 4 / 5;

/** La URL viene firmada y cambia en cada pedido: se identifica al flyer sin los parámetros. */
export function flyerKey(src: string): string {
  return src.trim().split(/[?#]/, 1)[0];
}

export function rememberFlyerRatio(src: string, width: number, height: number): number | null {
  if (!(width > 0) || !(height > 0)) return null;
  const ratio = width / height;
  ratios.set(flyerKey(src), ratio);
  return ratio;
}

export function knownFlyerRatio(src: string): number | null {
  return ratios.get(flyerKey(src)) ?? null;
}
