/**
 * En qué país está el teléfono, sin mandar la ubicación a ningún lado: se compara contra los bordes de Uruguay y
 * Argentina acá mismo. Son polígonos simplificados; el tramo más detallado es el río Uruguay, donde las ciudades están
 * enfrentadas (Salto–Concordia, Paysandú–Colón, Fray Bentos–Gualeguaychú). En los demás bordes alcanza con menos
 * puntos: equivocarse con Brasil o Chile solo hace que se pregunte de dónde querés ver eventos.
 */

/** [latitud, longitud] */
type Point = readonly [number, number];

/** Borde entre Uruguay y Argentina, de norte (boca del Cuareim) a sur (boca del Río de la Plata). */
const URUGUAY_RIVER: readonly Point[] = [
  [-30.187, -57.645],
  [-30.26, -57.622],
  [-30.45, -57.69],
  [-30.79, -57.81],
  [-30.98, -57.885],
  [-31.275, -57.935],
  [-31.39, -57.987],
  [-31.47, -57.995],
  [-31.53, -57.993],
  [-31.7, -58.09],
  [-31.86, -58.18],
  [-32.05, -58.175],
  [-32.16, -58.16],
  [-32.225, -58.118],
  [-32.32, -58.12],
  [-32.48, -58.19],
  [-32.7, -58.15],
  [-32.98, -58.1],
  [-33.04, -58.15],
  [-33.095, -58.25],
  [-33.105, -58.31],
  [-33.12, -58.4],
  [-33.2, -58.43],
  [-33.4, -58.45],
  [-33.7, -58.435],
  [-33.92, -58.435],
  [-34.02, -58.35],
  [-34.18, -58.235],
  [-34.5, -58.05],
  [-34.65, -57.65],
  [-35.1, -56.6],
  [-35.7, -55.8],
];

/** Uruguay: costa y borde con Brasil, de sur a norte. */
const URUGUAY: readonly Point[] = [
  ...URUGUAY_RIVER,
  [-35.3, -53.9],
  [-34.0, -53.2],
  [-33.74, -53.37],
  [-33.69, -53.45],
  [-33.69, -53.53],
  [-33.1, -53.5],
  [-32.75, -53.3],
  [-32.65, -53.16],
  [-32.58, -53.38],
  [-32.0, -53.8],
  [-31.87, -54.16],
  [-31.45, -54.6],
  [-31.3, -55.0],
  [-31.25, -55.2],
  [-30.895, -55.54],
  [-30.85, -55.65],
  [-31.07, -55.9],
  [-30.395, -56.46],
  [-30.1, -56.83],
  [-30.1, -57.1],
  [-30.27, -57.5],
];

/** Argentina: borde con Brasil, Paraguay, Bolivia y Chile, y costa atlántica. */
const ARGENTINA: readonly Point[] = [
  ...[...URUGUAY_RIVER].reverse(),
  [-29.73, -57.08],
  [-29.1, -56.5],
  [-28.55, -56.0],
  [-28.0, -55.6],
  [-27.5, -54.8],
  [-27.15, -53.85],
  [-26.25, -53.64],
  [-25.6, -53.85],
  [-25.59, -54.59],
  [-26.0, -54.64],
  [-26.65, -54.8],
  [-27.3, -55.55],
  [-27.352, -55.885],
  [-27.4, -56.4],
  [-27.45, -57.0],
  [-27.27, -58.6],
  [-26.9, -58.35],
  [-26.2, -58.14],
  [-25.4, -57.65],
  [-25.28, -57.69],
  [-25.1, -57.8],
  [-24.4, -59.3],
  [-23.9, -60.8],
  [-22.4, -62.4],
  [-22.0, -62.65],
  [-22.0, -63.95],
  [-22.8, -64.3],
  [-22.7, -64.37],
  [-22.2, -64.8],
  [-22.1, -65.6],
  [-22.1, -66.2],
  [-21.8, -66.25],
  [-22.85, -67.2],
  [-24.0, -67.3],
  [-24.5, -68.4],
  [-25.2, -68.5],
  [-26.5, -68.4],
  [-27.1, -68.7],
  [-28.5, -69.6],
  [-30.0, -69.9],
  [-31.0, -70.4],
  [-32.8, -70.05],
  [-34.2, -69.85],
  [-35.3, -70.4],
  [-36.5, -70.7],
  [-37.6, -71.15],
  [-39.0, -71.4],
  [-40.5, -71.85],
  [-42.0, -71.85],
  [-44.0, -71.8],
  [-46.0, -71.7],
  [-46.6, -71.68],
  [-47.5, -72.3],
  [-49.0, -73.1],
  [-50.7, -73.2],
  [-51.2, -72.35],
  [-52.0, -72.0],
  [-52.0, -70.0],
  [-52.38, -68.42],
  [-52.65, -68.61],
  [-54.9, -68.61],
  [-54.9, -67.0],
  [-55.1, -66.5],
  [-54.6, -63.5],
  [-52.5, -66.0],
  [-50.0, -65.0],
  [-47.0, -64.5],
  [-43.0, -63.0],
  [-42.0, -61.5],
  [-39.5, -60.0],
  [-38.6, -57.0],
  [-36.5, -56.0],
];

function contains(polygon: readonly Point[], lat: number, lng: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latA, lngA] = polygon[i];
    const [latB, lngB] = polygon[j];
    if (latA > lat === latB > lat) continue;
    if (lng < ((lngB - lngA) * (lat - latA)) / (latB - latA) + lngA) inside = !inside;
  }
  return inside;
}

export function countryAt(lat: number, lng: number): "UY" | "AR" | "other" {
  if (contains(URUGUAY, lat, lng)) return "UY";
  return contains(ARGENTINA, lat, lng) ? "AR" : "other";
}
