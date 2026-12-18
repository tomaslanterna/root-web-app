/**
 * Tinte de la lente de la tabbar (root-nav.css, `.root-nav__lens`): mientras la píldora viaja o se arrastra, cada
 * ícono se ve a través del vidrio teñido con el color que hay detrás de su pestaña (rosa sobre un afiche rosa, verde
 * sobre uno verde). Se mide una vez al empezar el viaje, no por cuadro.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Pasa el color de fondo a un tinte vivo y claro, que se lea sobre el vidrio oscuro. Fondos grises, negros o blancos
 * (sin color) no tiñen: devuelve null y el ícono queda blanco.
 */
export function vividTint({ r, g, b }: Rgb): string | null {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const saturation = max === 0 ? 0 : delta / max;
  if (saturation < 0.15 || max < 0.12) return null;
  let hue = 0;
  if (max === rn) hue = ((gn - bn) / delta) % 6;
  else if (max === gn) hue = (bn - rn) / delta + 2;
  else hue = (rn - gn) / delta + 4;
  hue = Math.round(((hue * 60) % 360 + 360) % 360);
  const s = Math.round(Math.min(1, 0.35 + saturation * 1.4) * 100);
  return `hsl(${hue} ${s}% 66%)`;
}

/** Promedio de los píxeles RGBA (salta los casi transparentes). */
export function averageRgb(data: ArrayLike<number>): Rgb | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 32) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  return n ? { r: r / n, g: g / n, b: b / n } : null;
}

function parseCssColor(value: string): (Rgb & { a: number }) | null {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

let canvas: HTMLCanvasElement | null = null;

/** Color promedio de la parte de una imagen que queda bajo el punto (las de otro dominio no se pueden leer: null). */
function imageColorAt(image: HTMLImageElement, x: number, y: number): Rgb | null {
  if (!image.complete || !image.naturalWidth) return null;
  const rect = image.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  // Con object-fit: cover alcanza con aproximar: zona de la imagen alrededor del punto.
  const fx = Math.min(1, Math.max(0, (x - rect.left) / rect.width));
  const fy = Math.min(1, Math.max(0, (y - rect.top) / rect.height));
  const sw = image.naturalWidth * 0.25;
  const sh = image.naturalHeight * 0.25;
  const sx = Math.min(image.naturalWidth - sw, Math.max(0, fx * image.naturalWidth - sw / 2));
  const sy = Math.min(image.naturalHeight - sh, Math.max(0, fy * image.naturalHeight - sh / 2));
  try {
    canvas ??= document.createElement("canvas");
    canvas.width = 6;
    canvas.height = 6;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, 6, 6);
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, 6, 6);
    return averageRgb(ctx.getImageData(0, 0, 6, 6).data);
  } catch {
    return null; // imagen de otro dominio
  }
}

/**
 * Color de lo que se ve detrás de la barra en (x, y): la primera imagen legible o el primer fondo con color, sin
 * contar la propia barra. null si no hay nada con color.
 */
export function colorBehind(x: number, y: number, exclude: Element): Rgb | null {
  if (typeof document === "undefined" || !document.elementsFromPoint) return null;
  for (const element of document.elementsFromPoint(x, y)) {
    if (exclude.contains(element)) continue;
    if (element instanceof HTMLImageElement) {
      const color = imageColorAt(element, x, y);
      if (color) return color;
      continue;
    }
    const background = parseCssColor(getComputedStyle(element).backgroundColor);
    if (background && background.a >= 0.35) return background;
  }
  return null;
}

/** Escribe --tint-0…N en la barra, uno por pestaña, con el color que hay detrás del centro de cada una. */
export function paintNavTints(nav: HTMLElement, count: number) {
  const rect = nav.getBoundingClientRect();
  if (!rect.width) return;
  const slot = rect.width / count;
  const y = rect.top + rect.height / 2;
  for (let i = 0; i < count; i++) {
    const color = colorBehind(rect.left + slot * (i + 0.5), y, nav);
    const tint = color ? vividTint(color) : null;
    if (tint) nav.style.setProperty(`--tint-${i}`, tint);
    else nav.style.removeProperty(`--tint-${i}`);
  }
}
