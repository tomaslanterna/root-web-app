// Funciones que existen en el código pero se prenden por variable de entorno (Vercel), sin tocar código.
// Las NEXT_PUBLIC_* se leen al compilar: cambiar la variable necesita un redeploy.

import { transfersMode } from "@/lib/transfersAccess";

/**
 * Reventa de entradas (transfers): por ahora solo para ADMIN (ver src/lib/transfersAccess.ts y `canUseTransfers`).
 * Con "off", /transfers redirige a /events (next.config.ts). El backend usa TRANSFERS_ENABLED con los mismos
 * valores; cambiar las dos juntas.
 */
export const TRANSFERS_MODE = transfersMode(process.env.NEXT_PUBLIC_TRANSFERS_ENABLED);
