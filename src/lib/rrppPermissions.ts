/** Herramientas de RRPP (link propio, panel, imágenes para compartir): rol RRPP o ADMIN. */
export function canUseRrppTools(user: { role?: string | null } | null | undefined): boolean {
  const role = user?.role?.trim().toUpperCase() ?? "";
  return role === "RRPP" || role === "ADMIN";
}

/**
 * Qué muestra Ajustes → links de entradas: `mine` (RRPP: su link en cada evento donde es RRPP oficial), `all` (ADMIN:
 * el de cada RRPP oficial) o `null` (nadie más ve la fila).
 */
export function rrppTicketLinksMode(user: { role?: string | null } | null | undefined): "mine" | "all" | null {
  const role = user?.role?.trim().toUpperCase() ?? "";
  if (role === "ADMIN") return "all";
  if (role === "RRPP") return "mine";
  return null;
}
