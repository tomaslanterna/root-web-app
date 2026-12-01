// Funciones que existen en el código pero se prenden por variable de entorno (Vercel), sin tocar código.
// Las NEXT_PUBLIC_* se leen al compilar: cambiar la variable necesita un redeploy.

/**
 * Reventa de entradas (transfers). Apagada para el lanzamiento: /transfers redirige a /events (ver next.config.ts)
 * y no se consulta la API. El backend la apaga con TRANSFERS_ENABLED; prender las dos juntas.
 */
export const TRANSFERS_ENABLED = process.env.NEXT_PUBLIC_TRANSFERS_ENABLED === "true";
