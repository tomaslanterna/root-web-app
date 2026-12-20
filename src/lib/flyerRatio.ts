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

/**
 * Imagen del flyer que ya cargó una tarjeta (la URL exacta, que el navegador ya tiene) y su ancho. El detalle la
 * muestra en el momento mientras baja la versión grande, que tarda (el optimizador de imágenes la arma la primera vez
 * que alguien la pide). Se guarda la más grande que se haya visto.
 */
const loadedImages = new Map<string, { url: string; width: number }>();

interface LoadedImage {
  currentSrc: string;
  naturalWidth: number;
  naturalHeight: number;
}

/** Del mismo origen queda como ruta (`/_next/image?…`), así next/image la usa tal cual. */
function samePagePath(url: string, origin: string): string {
  return origin && url.startsWith(`${origin}/`) ? url.slice(origin.length) : url;
}

/** Al cargar el flyer en una tarjeta: anota su proporción y la imagen ya descargada. */
export function rememberLoadedFlyer(
  src: string,
  image: LoadedImage,
  origin = typeof window === "undefined" ? "" : window.location.origin,
): void {
  rememberFlyerRatio(src, image.naturalWidth, image.naturalHeight);
  if (!image.currentSrc || !(image.naturalWidth > 0)) return;
  const key = flyerKey(src);
  const known = loadedImages.get(key);
  if (known && known.width >= image.naturalWidth) return;
  loadedImages.set(key, { url: samePagePath(image.currentSrc, origin), width: image.naturalWidth });
}

/** La imagen de este flyer que ya cargó alguna tarjeta, o null. */
export function loadedFlyerImage(src: string): string | null {
  return loadedImages.get(flyerKey(src))?.url ?? null;
}
