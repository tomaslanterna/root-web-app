/**
 * Quién ve la reventa de entradas (transfers). Está en desarrollo (Mercado Pago con split, ver
 * docs/plan-transferencias-mp-split.md) y por ahora solo la ven los ADMIN.
 *
 * El modo sale de NEXT_PUBLIC_TRANSFERS_ENABLED, con los mismos valores que TRANSFERS_ENABLED del backend:
 * - sin definir o "admin": solo `users.role = ADMIN`;
 * - "true", "1", "yes", "si", "all": todos;
 * - "false", "0", "no", "off": nadie (/transfers redirige a /events, ver next.config.ts).
 * Un valor desconocido cuenta como "admin": nunca abre a todos por error.
 *
 * El backend decide de verdad (responde 404 a quien no puede). El rol del front sale del `root_user` guardado al
 * iniciar sesión: a quien le dan ADMIN tiene que volver a entrar para ver la fila en Configuración.
 */
export type TransfersMode = "off" | "admin" | "all";

export function transfersMode(value: string | null | undefined): TransfersMode {
  switch ((value ?? "").trim().toLowerCase()) {
    case "true":
    case "1":
    case "yes":
    case "si":
    case "sí":
    case "all":
      return "all";
    case "false":
    case "0":
    case "no":
    case "off":
      return "off";
    default:
      return "admin";
  }
}

export function canUseTransfers(
  user: { role?: string | null } | null | undefined,
  mode: TransfersMode,
): boolean {
  if (mode === "off" || !user) return false;
  if (mode === "all") return true;
  return user.role?.trim().toUpperCase() === "ADMIN";
}
