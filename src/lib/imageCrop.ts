/**
 * Recorte de fotos para publicaciones (estilo Instagram).
 *
 * El encuadre se guarda independiente del tamaño de la pantalla:
 * - `zoom` ≥ 1 (1 = la foto cubre justo el marco),
 * - `cx`/`cy`: centro del recorte en coordenadas normalizadas de la foto (0..1).
 * Así se puede cambiar el formato o rotar el teléfono sin perder el encuadre.
 */

export type CropAspect = "1:1" | "4:5" | "9:16";

/** Ancho / alto de cada formato. */
export const CROP_ASPECTS: Record<CropAspect, number> = {
  "1:1": 1,
  "4:5": 4 / 5,
  "9:16": 9 / 16,
};

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export interface ImageSize {
  width: number;
  height: number;
}

export interface CropState {
  zoom: number;
  cx: number;
  cy: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export const INITIAL_CROP: CropState = { zoom: 1, cx: 0.5, cy: 0.5 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function clampZoom(zoom: number) {
  return clamp(Number.isFinite(zoom) ? zoom : MIN_ZOOM, MIN_ZOOM, MAX_ZOOM);
}

/** Tamaño (en píxeles de la foto) del área recortada para un formato y zoom. */
function cropSize(image: ImageSize, ratio: number, zoom: number) {
  const imageRatio = image.width / image.height;
  // Con zoom 1 el marco cubre la foto: se usa todo el lado que limita.
  const baseW = imageRatio > ratio ? image.height * ratio : image.width;
  const baseH = imageRatio > ratio ? image.height : image.width / ratio;
  const z = clampZoom(zoom);
  return { sw: baseW / z, sh: baseH / z };
}

/** Rectángulo a recortar, en píxeles de la foto original. Nunca sale de la foto. */
export function getCropRect(image: ImageSize, ratio: number, crop: CropState): CropRect {
  const { sw, sh } = cropSize(image, ratio, crop.zoom);
  const sx = clamp(crop.cx * image.width - sw / 2, 0, image.width - sw);
  const sy = clamp(crop.cy * image.height - sh / 2, 0, image.height - sh);
  return { sx, sy, sw, sh };
}

/** Ajusta zoom y centro para que el marco quede siempre lleno de foto. */
export function clampCrop(image: ImageSize, ratio: number, crop: CropState): CropState {
  const zoom = clampZoom(crop.zoom);
  const { sx, sy, sw, sh } = getCropRect(image, ratio, { ...crop, zoom });
  return {
    zoom,
    cx: (sx + sw / 2) / image.width,
    cy: (sy + sh / 2) / image.height,
  };
}

/** Mueve el encuadre según un arrastre en pantalla (`frameWidth` = ancho del marco en px). */
export function panCrop(
  image: ImageSize,
  ratio: number,
  crop: CropState,
  dx: number,
  dy: number,
  frameWidth: number,
): CropState {
  const { sw } = cropSize(image, ratio, crop.zoom);
  const pxPerImagePx = frameWidth / sw;
  return clampCrop(image, ratio, {
    ...crop,
    cx: crop.cx - dx / pxPerImagePx / image.width,
    cy: crop.cy - dy / pxPerImagePx / image.height,
  });
}

/** Posición y tamaño de la foto dentro del marco, en px de pantalla. */
export function getImageLayout(image: ImageSize, ratio: number, crop: CropState, frameWidth: number) {
  const { sx, sy, sw } = getCropRect(image, ratio, crop);
  const k = frameWidth / sw;
  return { left: -sx * k, top: -sy * k, width: image.width * k, height: image.height * k };
}

/** Tamaño final de la imagen subida (Instagram usa 1080 px de ancho). */
export function getOutputSize(rect: CropRect, ratio: number, maxWidth = 1080) {
  const width = Math.max(1, Math.round(Math.min(maxWidth, rect.sw)));
  return { width, height: Math.max(1, Math.round(width / ratio)) };
}

/** Recorta la foto con Canvas y la devuelve como JPEG listo para subir. */
export async function renderCroppedImage(
  img: HTMLImageElement,
  ratio: number,
  crop: CropState,
  fileName = "post",
  quality = 0.88,
): Promise<File> {
  const image = { width: img.naturalWidth, height: img.naturalHeight };
  const rect = getCropRect(image, ratio, crop);
  const out = getOutputSize(rect, ratio);

  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este dispositivo no permite editar la foto.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, out.width, out.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("No pudimos preparar la foto.");
  const baseName = fileName.replace(/\.[^.]+$/, "") || "post";
  return new File([blob], `${baseName}.jpeg`, { type: "image/jpeg", lastModified: Date.now() });
}
