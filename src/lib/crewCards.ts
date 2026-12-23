import type { PermanentCrew, PermanentCrewMember } from "@/services/match";

/** Lógica de la pestaña Crews (rediseño del 23/12). Lo que el backend no manda no se inventa: vuelve null y no se muestra. */

/** Quién va primero en pasos: "vos", el usuario del líder o null si no se sabe (o nadie sumó pasos todavía). */
export function crewLeaderLabel(crew: Pick<PermanentCrew, "topMember" | "userRank" | "totalSteps">, userId: string | undefined): string | null {
  if (crew.topMember) {
    if (!(crew.topMember.steps > 0)) return null;
    return crew.topMember.userId === userId ? "vos" : crew.topMember.username || null;
  }
  // `GET /v1/crews` todavía no dice quién lidera, pero sí tu puesto: si es el primero, sos vos.
  return crew.userRank === 1 && (crew.totalSteps ?? 0) > 0 ? "vos" : null;
}

/** Tu crew principal es la que más pasos suma de las que tienen tu puesto. */
export function mainCrewRank(crews: readonly PermanentCrew[]): { rank: number; crewName: string } | null {
  let main: PermanentCrew | null = null;
  for (const crew of crews) {
    if (!crew.userRank || !crew.totalSteps) continue;
    if (!main || crew.totalSteps > (main.totalSteps ?? 0)) main = crew;
  }
  return main?.userRank ? { rank: main.userRank, crewName: main.name } : null;
}

/** Los integrantes del mosaico: hasta 4, primero los que tienen foto. */
export function mosaicMembers(members: readonly PermanentCrewMember[] | undefined): PermanentCrewMember[] {
  const list = members ?? [];
  return [...list.filter((member) => member.avatarUrl), ...list.filter((member) => !member.avatarUrl)].slice(0, 4);
}
