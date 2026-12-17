/**
 * Estándar de la portada de una comunidad: 5:2, guardada a 1500×600 en JPEG. Se ve igual en la tarjeta del listado
 * y en la info de la comunidad (las dos usan `aspect-[5/2]`), así lo que se ve al elegirla es lo que ve todo el mundo.
 * La imagen se recorta al centro: lo importante tiene que quedar en el medio.
 */
export const COMMUNITY_COVER_ASPECT = 5 / 2;
export const COMMUNITY_COVER_WIDTH = 1500;
export const COMMUNITY_COVER_HEIGHT = 600;
/** Por debajo de este ancho (ya recortada) la portada se ve borrosa en pantallas grandes: se avisa, no se bloquea. */
export const COMMUNITY_COVER_MIN_WIDTH = 750;
export const COMMUNITY_COVER_QUALITY = 0.85;

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Recorte centrado más grande que entra en la imagen con la proporción pedida. */
export function centerCropRect(width: number, height: number, aspect = COMMUNITY_COVER_ASPECT): CropRect {
  if (!(width > 0) || !(height > 0) || !(aspect > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  if (width / height > aspect) {
    const sw = Math.round(height * aspect);
    return { sx: Math.round((width - sw) / 2), sy: 0, sw, sh: height };
  }
  const sh = Math.round(width / aspect);
  return { sx: 0, sy: Math.round((height - sh) / 2), sw: width, sh };
}

/** Tamaño final: 1500×600, o más chico si la imagen no da (nunca se agranda). */
export function coverOutputSize(cropWidth: number): { width: number; height: number } {
  const width = Math.max(1, Math.min(COMMUNITY_COVER_WIDTH, Math.round(cropWidth)));
  return { width, height: Math.max(1, Math.round(width / COMMUNITY_COVER_ASPECT)) };
}

export function isLowResolutionCover(cropWidth: number): boolean {
  return cropWidth < COMMUNITY_COVER_MIN_WIDTH;
}

/** Mensaje para un error al subir o quitar la portada, según el status del backend. */
export function communityCoverErrorMessage(status: number | undefined): string {
  if (status === 403) return "Solo quien gestiona la comunidad puede cambiar la portada.";
  if (status === 413) return "La imagen es demasiado grande. Probá con otra.";
  if (status === 415) return "Formato no soportado: usá una foto JPG, PNG o WebP.";
  if (status === 404 || status === 405) return "Todavía no se puede cambiar la portada. Probá más tarde.";
  if (status === 503) return "No se pueden subir imágenes en este momento. Probá en un rato.";
  return "No pudimos guardar la portada. Intentá de nuevo.";
}
