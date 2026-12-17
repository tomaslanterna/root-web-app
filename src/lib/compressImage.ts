import { centerCropRect, coverOutputSize, COMMUNITY_COVER_QUALITY } from "@/lib/communityCover";

export async function compressImageToJpeg(
  source: File,
  maxDimension = 1600,
  quality = 0.82,
): Promise<File> {
  const objectUrl = URL.createObjectURL(source);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("No se pudo procesar la imagen"));
      element.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("No se pudo preparar la imagen");
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error("No se pudo comprimir la imagen")),
        "image/jpeg",
        quality,
      );
    });
    const baseName = source.name.replace(/\.[^.]+$/, "") || "anuncio";
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Recorta al centro con la proporción de la portada de comunidad (5:2) y la guarda en JPEG a 1500×600 como máximo
 * (nunca agranda). Devuelve también el ancho del recorte, para avisar si la imagen es chica.
 */
export async function cropCommunityCoverToJpeg(source: File): Promise<{ file: File; cropWidth: number }> {
  const objectUrl = URL.createObjectURL(source);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("No se pudo abrir la imagen"));
      element.src = objectUrl;
    });
    const crop = centerCropRect(image.naturalWidth, image.naturalHeight);
    if (!crop.sw || !crop.sh) throw new Error("No se pudo abrir la imagen");
    const output = coverOutputSize(crop.sw);
    const canvas = document.createElement("canvas");
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, output.width, output.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("No se pudo comprimir la imagen"))),
        "image/jpeg",
        COMMUNITY_COVER_QUALITY,
      );
    });
    return { file: new File([blob], "portada.jpg", { type: "image/jpeg" }), cropWidth: crop.sw };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
