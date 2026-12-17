/**
 * Quién puede crear una comunidad: solo los roles globales RRPP y ADMIN (`users.role`). Es el mismo criterio que el
 * backend (`POST /v1/communities` responde 403 al resto). El rol se compara sin mayúsculas ni espacios.
 *
 * Gestionar una comunidad ya creada es otra cosa: depende de `community.canPublish` (dueño, managers o ADMIN).
 */
export const COMMUNITY_CREATOR_ROLES = ["RRPP", "ADMIN"] as const;

export function canCreateCommunity(user: { role?: string | null } | null | undefined): boolean {
  const role = user?.role?.trim().toUpperCase() ?? "";
  return (COMMUNITY_CREATOR_ROLES as readonly string[]).includes(role);
}
