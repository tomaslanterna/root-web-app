import "./profile-header.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrivateIcon } from "@/components/profile/ProfileIcons";
import { formatProfileCount } from "@/lib/profileHeader";
import { cn } from "@/lib/utils";

/** "🔒 usuario" del encabezado: el candado solo si la cuenta es privada. Un usuario largo se corta con "…". */
export function ProfileHandle({ username, isPrivate }: { username: string; isPrivate?: boolean }) {
  return (
    <h1 className="profile-geist m-0 flex h-11 min-w-0 flex-1 items-center gap-[7px] text-[19px] font-bold tracking-[-0.01em] text-[#F5F5F7] md:text-[24px]">
      {isPrivate && (
        <span role="img" aria-label="Cuenta privada" className="shrink-0">
          <PrivateIcon className="size-4 md:size-5" />
        </span>
      )}
      <span className="truncate">{username}</span>
    </h1>
  );
}

interface ProfileCountsProps {
  username: string;
  /** null: el backend no mandó el dato (perfil privado con un backend anterior). */
  photos: number | null;
  followers: number;
  following: number;
  /** Las listas se abren solo si se puede ver el contenido del perfil. */
  linked: boolean;
}

export function ProfileCounts({ username, photos, followers, following, linked }: ProfileCountsProps) {
  const list = (tab: string) => (linked ? `/profile/${encodeURIComponent(username)}/follows?tab=${tab}` : undefined);
  return (
    <div className="profile-counts">
      <Count value={photos} label={photos === 1 ? "foto" : "fotos"} />
      <Count value={followers} label={followers === 1 ? "seguidor" : "seguidores"} href={list("followers")} />
      <Count value={following} label={following === 1 ? "seguido" : "seguidos"} href={list("following")} />
    </div>
  );
}

function Count({ value, label, href }: { value: number | null; label: string; href?: string }) {
  const content = (
    <>
      <b>{value === null ? "–" : formatProfileCount(value)}</b>
      <span>{label}</span>
    </>
  );
  if (!href) return <span className="profile-count">{content}</span>;
  return (
    <Link href={href} className="profile-count transition-opacity active:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
      {content}
    </Link>
  );
}

/** Botón de vidrio de la cabecera. `main`: la acción principal, con el texto en lima. Adentro va un solo botón o link. */
export function ProfileAction({ main = false, className, children }: { main?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn("glass glass--clear profile-action", main && "profile-action--main", className)}>{children}</div>;
}

/** Lo que ve quien no sigue a una cuenta privada, en lugar de las pestañas y las fotos. */
export function PrivateAccount({ requested }: { requested: boolean }) {
  return (
    <section className="profile-geist mx-auto w-full max-w-3xl px-5 pt-4 md:pt-10 lg:max-w-[935px] lg:px-0">
      <div className="h-[0.5px] bg-white/10" />
      <div className="flex flex-col items-center px-5 pt-[54px] text-center">
        <span className="profile-lock">
          <PrivateIcon className="size-[26px]" stroke={1.8} />
        </span>
        <h2 className="m-0 mt-4 text-[17px] font-bold text-[#F5F5F7]">Esta cuenta es privada</h2>
        <p className="m-0 mt-1.5 max-w-[310px] text-balance text-[14px] leading-[1.45] text-[#8E8E93]">
          {requested
            ? "Le mandaste una solicitud. Cuando la acepte vas a ver sus fotos, sus fiestas y a qué va."
            : "Seguila para ver sus fotos, sus fiestas y a qué va."}
        </p>
      </div>
    </section>
  );
}
