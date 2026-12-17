/** Herramientas de RRPP (link propio, panel, imágenes para compartir): rol RRPP o ADMIN. */
export function canUseRrppTools(user: { role?: string | null } | null | undefined): boolean {
  const role = user?.role?.trim().toUpperCase() ?? "";
  return role === "RRPP" || role === "ADMIN";
}
