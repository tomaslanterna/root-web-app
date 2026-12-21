/** Herramientas de RRPP (link propio, panel, imágenes para compartir): rol RRPP o ADMIN. */
export function canUseRrppTools(user: { role?: string | null } | null | undefined): boolean {
  const role = user?.role?.trim().toUpperCase() ?? "";
  return role === "RRPP" || role === "ADMIN";
}

/** Rol RRPP (sin ADMIN): solo un RRPP puede ser RRPP oficial de un evento y cargar su link de entradas. */
export function isRrpp(user: { role?: string | null } | null | undefined): boolean {
  return user?.role?.trim().toUpperCase() === "RRPP";
}
