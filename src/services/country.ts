import { detectedFromIso, type DetectedCountry } from "@/lib/eventCountry";

const TIMEOUT_MS = 4000;

export const countryApi = {
  /** País de la conexión (la ruta es de esta misma web, no del backend). null si no se pudo saber. */
  getConnectionCountry: async (): Promise<DetectedCountry | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch("/api/country", { cache: "no-store", signal: controller.signal });
      if (!response.ok) return null;
      const body = (await response.json()) as { country?: unknown };
      return detectedFromIso(body.country);
    } finally {
      clearTimeout(timer);
    }
  },
};
