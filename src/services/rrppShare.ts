import QRCode from "qrcode";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { generateUUID } from "@/lib/uuid";
import { SHARE_CARD_SIZES, shareDateLabel, wrapText, type ShareCardFormat } from "@/lib/rrppShareCard";

/**
 * Imágenes para compartir de RRPP, dibujadas en el teléfono con canvas (como las insignias): no le suman carga al
 * backend. Llevan un QR al link con `?rp=`, que es lo que suma en el panel del RRPP.
 */

const BG = "#0B0D10";
const LIME = "#D4FF00";
const INK_2 = "#A1A1AA";
const FONT = "Geist, system-ui, sans-serif";

export interface ShareCardEvent {
  title: string;
  date: string;
  location?: string | null;
  imageUrl?: string | null;
}

export interface ShareCardProfile {
  name: string;
  username: string;
  avatarUrl?: string | null;
}

/**
 * Las imágenes de S3 u otro dominio "ensucian" el canvas y no dejan exportarlo. Pasan por el optimizador de imágenes
 * de Next, que las sirve desde el mismo origen (los dominios permitidos están en `images.remotePatterns`).
 */
function sameOriginImageUrl(url: string, width: number): string {
  if (url.startsWith("/") || url.startsWith("blob:") || url.startsWith("data:")) return url;
  // `w` tiene que ser uno de `deviceSizes`/`imageSizes` y `q` uno de `images.qualities` (75) de next.config.ts.
  return `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

async function loadImage(url: string | null | undefined, width: number): Promise<HTMLImageElement | null> {
  if (!url) return null;
  try {
    const response = await fetch(sameOriginImageUrl(url, width));
    if (!response.ok) return null;
    const objectUrl = URL.createObjectURL(await response.blob());
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      return image;
    } finally {
      // La imagen ya decodificada sigue sirviendo para dibujar.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    }
  } catch {
    return null;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** QR en blanco y negro dibujado módulo por módulo (nítido a cualquier tamaño), con su fondo blanco redondeado. */
function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const padding = Math.round(size * 0.07);
  const cell = (size - padding * 2) / count;
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, x, y, size, size, 28);
  ctx.fill();
  ctx.fillStyle = "#000000";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(x + padding + col * cell, y + padding + row * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

function drawWordmark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `italic 900 64px ${FONT}`;
  ctx.fillText("root", x, y);
}

function drawPill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.font = `900 34px ${FONT}`;
  const width = ctx.measureText(text).width + 56;
  ctx.fillStyle = LIME;
  roundRect(ctx, x, y, width, 68, 34);
  ctx.fill();
  ctx.fillStyle = "#0B0D10";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 28, y + 36);
  ctx.textBaseline = "alphabetic";
}

/** Pie con el QR a la derecha y la invitación a la izquierda. */
function drawFooter(ctx: CanvasRenderingContext2D, link: string, width: number, height: number) {
  const qrSize = 260;
  const x = width - 72 - qrSize;
  const y = height - 72 - qrSize;
  drawQr(ctx, link, x, y, qrSize);
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText("ESCANEÁ Y SUMATE", 72, y + 120);
  ctx.fillStyle = INK_2;
  ctx.font = `500 30px ${FONT}`;
  ctx.fillText("estoesroot.com", 72, y + 172);
}

async function toJpeg(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("No pudimos generar la imagen."))), "image/jpeg", 0.92),
  );
  return new File([blob], name, { type: "image/jpeg" });
}

function newCanvas(format: ShareCardFormat) {
  const { width, height } = SHARE_CARD_SIZES[format];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se puede generar la imagen en este dispositivo.");
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx, width, height };
}

/** Flyer arriba, fecha, título, lugar, "Voy con @alias" y QR al link del evento con `?rp=`. */
export async function createEventShareCard(event: ShareCardEvent, alias: string, link: string, format: ShareCardFormat): Promise<File> {
  await document.fonts?.ready;
  const { canvas, ctx, width, height } = newCanvas(format);
  const story = format === "story";
  const flyerHeight = story ? 1080 : 600;
  const flyer = await loadImage(event.imageUrl, 1080);
  if (flyer) {
    drawCover(ctx, flyer, 0, 0, width, flyerHeight);
  } else {
    const glow = ctx.createRadialGradient(width * 0.7, flyerHeight * 0.3, 40, width * 0.7, flyerHeight * 0.3, width);
    glow.addColorStop(0, "rgba(212,255,0,0.35)");
    glow.addColorStop(1, "rgba(212,255,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, flyerHeight);
  }
  const fade = ctx.createLinearGradient(0, flyerHeight * 0.45, 0, flyerHeight);
  fade.addColorStop(0, "rgba(11,13,16,0)");
  fade.addColorStop(1, BG);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, flyerHeight);
  const top = ctx.createLinearGradient(0, 0, 0, 220);
  top.addColorStop(0, "rgba(11,13,16,0.7)");
  top.addColorStop(1, "rgba(11,13,16,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, width, 220);
  drawWordmark(ctx, 72, 128);

  let y = flyerHeight - (story ? 40 : 10);
  const date = shareDateLabel(event.date);
  if (date) {
    ctx.fillStyle = LIME;
    ctx.font = `900 40px ${FONT}`;
    ctx.fillText(date, 72, y);
    y += 30;
  }
  const titleSize = story ? 96 : 80;
  ctx.font = `900 ${titleSize}px ${FONT}`;
  ctx.fillStyle = "#FFFFFF";
  for (const line of wrapText(event.title.toUpperCase(), width - 144, story ? 3 : 2, (value) => ctx.measureText(value).width)) {
    y += titleSize * 1.02;
    ctx.fillText(line, 72, y);
  }
  if (event.location) {
    y += 64;
    ctx.fillStyle = INK_2;
    ctx.font = `500 38px ${FONT}`;
    ctx.fillText(wrapText(event.location, width - 144, 1, (value) => ctx.measureText(value).width)[0] ?? "", 72, y);
  }
  y += story ? 70 : 44;
  drawPill(ctx, `VOY CON @${alias.toUpperCase()}`, 72, y);
  drawFooter(ctx, link, width, height);
  return toJpeg(canvas, `root-evento-${format}.jpg`);
}

/** Foto, nombre, sello RRPP, próximas fechas y QR al perfil con `?rp=`. */
export async function createProfileShareCard(
  profile: ShareCardProfile,
  events: readonly ShareCardEvent[],
  link: string,
  format: ShareCardFormat,
): Promise<File> {
  await document.fonts?.ready;
  const { canvas, ctx, width, height } = newCanvas(format);
  const story = format === "story";
  const glow = ctx.createRadialGradient(width / 2, 260, 40, width / 2, 260, 900);
  glow.addColorStop(0, "rgba(212,255,0,0.18)");
  glow.addColorStop(1, "rgba(212,255,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  drawWordmark(ctx, 72, 128);

  const avatarSize = story ? 300 : 220;
  const cx = width / 2;
  const cy = (story ? 260 : 190) + avatarSize / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, avatarSize / 2, 0, Math.PI * 2);
  ctx.clip();
  const avatar = await loadImage(profile.avatarUrl, 640);
  if (avatar) drawCover(ctx, avatar, cx - avatarSize / 2, cy - avatarSize / 2, avatarSize, avatarSize);
  else {
    ctx.fillStyle = "#1A1D23";
    ctx.fillRect(cx - avatarSize / 2, cy - avatarSize / 2, avatarSize, avatarSize);
    ctx.fillStyle = LIME;
    ctx.font = `900 ${avatarSize * 0.45}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((profile.name || profile.username).charAt(0).toUpperCase(), cx, cy + 6);
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
  ctx.strokeStyle = LIME;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, avatarSize / 2 + 10, 0, Math.PI * 2);
  ctx.stroke();

  let y = cy + avatarSize / 2 + (story ? 110 : 90);
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 ${story ? 76 : 64}px ${FONT}`;
  ctx.fillText(wrapText((profile.name || profile.username).toUpperCase(), width - 144, 1, (v) => ctx.measureText(v).width)[0] ?? "", cx, y);
  y += 58;
  ctx.fillStyle = INK_2;
  ctx.font = `500 38px ${FONT}`;
  ctx.fillText(`@${profile.username}  ·  RRPP`, cx, y);
  ctx.textAlign = "left";

  y += story ? 110 : 80;
  ctx.fillStyle = LIME;
  ctx.font = `900 34px ${FONT}`;
  ctx.fillText(events.length ? "PRÓXIMAS FECHAS" : "SEGUIME EN ROOT", 72, y);
  const rows = events.slice(0, story ? 3 : 2);
  for (const event of rows) {
    y += 34;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 72, y, width - 144, story ? 150 : 128, 28);
    ctx.fill();
    ctx.fillStyle = LIME;
    ctx.font = `900 28px ${FONT}`;
    ctx.fillText(shareDateLabel(event.date), 108, y + 52);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `900 40px ${FONT}`;
    ctx.fillText(wrapText(event.title.toUpperCase(), width - 216, 1, (v) => ctx.measureText(v).width)[0] ?? "", 108, y + 100);
    if (story && event.location) {
      ctx.fillStyle = INK_2;
      ctx.font = `500 28px ${FONT}`;
      ctx.fillText(wrapText(event.location, width - 216, 1, (v) => ctx.measureText(v).width)[0] ?? "", 108, y + 136);
    }
    y += story ? 150 : 128;
  }
  drawFooter(ctx, link, width, height);
  return toJpeg(canvas, `root-perfil-${format}.jpg`);
}

/** Abre la hoja de compartir del sistema con la imagen; en la web, `navigator.share` o "unsupported". */
export async function shareImageFile(file: File, title: string, text: string): Promise<"shared" | "unsupported" | "cancelled"> {
  if (Capacitor.isNativePlatform()) {
    if (!(await Share.canShare()).value) return "unsupported";
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No pudimos preparar la imagen."));
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(file);
    });
    const path = `rrpp-shares/${generateUUID()}.jpg`;
    const saved = await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true });
    try {
      await Share.share({ title, text, files: [saved.uri], dialogTitle: "Compartir" });
      return "shared";
    } catch (error) {
      if (/cancel/i.test(String((error as Error)?.message ?? error))) return "cancelled";
      throw error;
    } finally {
      await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
    }
  }
  if (!navigator.canShare?.({ files: [file] }) || !navigator.share) return "unsupported";
  try {
    await navigator.share({ title, text, files: [file] });
    return "shared";
  } catch (error) {
    if ((error as DOMException).name === "AbortError") return "cancelled";
    throw error;
  }
}

export function downloadImageFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
