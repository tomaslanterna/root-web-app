import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { countryAt } from "@/lib/countryBorders";
import type { DetectedCountry } from "@/lib/eventCountry";

const TIMEOUT_MS = 4000;
/** Para saber el país alcanza con una ubicación de hace un rato: así no se prende el GPS. */
const MAX_AGE_MS = 30 * 60 * 1000;

/** Solo si ya está concedida: acá nunca se pide el permiso (Apple 5.1.1; lo explica y lo pide PermissionsPrompt). */
async function locationAllowed(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const { location, coarseLocation } = await Geolocation.checkPermissions();
    return location === "granted" || coarseLocation === "granted";
  }
  const status = await navigator.permissions?.query({ name: "geolocation" });
  return status?.state === "granted";
}

/** El país donde está el teléfono, o null si no hay permiso o no responde. La ubicación no sale del teléfono. */
export async function detectDeviceCountry(): Promise<DetectedCountry | null> {
  try {
    if (!(await locationAllowed())) return null;
    const { coords } = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: TIMEOUT_MS,
      maximumAge: MAX_AGE_MS,
    });
    return countryAt(coords.latitude, coords.longitude);
  } catch {
    return null;
  }
}
