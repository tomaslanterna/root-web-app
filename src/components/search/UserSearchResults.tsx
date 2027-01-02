import Link from "next/link";
import { initialsOf, toneFor } from "@/components/match/CrewMonogram";
import { Avatar } from "@/components/ui/Avatar";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

/** Lo que usa la fila de cada persona de `POST /v1/search`. */
export interface SearchedUser {
  id: string;
  name?: string;
  username: string;
  avatarUrl?: string;
  isKycVerified?: boolean;
}

/** Una columna en el celular; más en pantallas anchas. La comparte el esqueleto. */
export const USER_LAYOUT = "m-0 grid list-none grid-cols-1 p-0 md:grid-cols-2 md:gap-x-8 lg:grid-cols-3";
export const USER_ROW = "flex items-center gap-3";
/** Dos líneas junto a la foto, con el separador fino debajo del texto y no de la foto. */
export const USER_ROW_TEXT = "flex min-w-0 flex-1 flex-col justify-center gap-[3px] self-stretch border-b border-white/[0.07] py-3";

/** Personas del buscador, con las filas de la bandeja de chats (`ChatList`). */
export function UserSearchResults({ users }: { users: SearchedUser[] }) {
  return (
    <ul aria-label="Usuarios" className={USER_LAYOUT}>
      {users.map((user) => {
        const name = user.name || user.username;
        return (
          // La fila llega a los bordes de la pantalla, para que el toque se vea entero.
          <li key={user.id} className="-mx-5 md:-mx-2">
            <Link
              href={`/profile/${encodeURIComponent(user.username)}?from=search`}
              className={`${USER_ROW} px-5 transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent active:bg-white/[0.07] md:rounded-[16px] md:px-2`}
            >
              <span className="size-[54px] shrink-0 rounded-full" style={{ backgroundColor: toneFor(name) }}>
                <Avatar
                  src={user.avatarUrl}
                  fallback={initialsOf(name)}
                  className="size-full border-0 bg-transparent text-[17px] font-semibold"
                />
              </span>
              <span className={USER_ROW_TEXT}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[16px] font-semibold">{name}</span>
                  {user.isKycVerified && <VerifiedBadge />}
                </span>
                <span className="truncate text-[14px] text-ink-2">@{user.username}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
