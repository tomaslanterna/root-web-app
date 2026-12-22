"use client";

import "@/components/events/home/home.css";
import "./community-card.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, UsersRound } from "lucide-react";
import type { Community } from "@/types/communities";
import { CommunityCover } from "./CommunityCover";

interface CommunityCardProps {
  community: Community;
}

const COVER_SIZES = "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw";

/**
 * Tarjeta del listado, con el lenguaje de la home: la portada entera (5:2, como la eligió el RRPP) se funde en un fondo
 * hecho con esa misma portada difuminada, así cada comunidad tiñe su tarjeta. Sin `backdrop-filter`: scrollea.
 */
export function CommunityCard({ community }: CommunityCardProps) {
  const pathname = usePathname();
  const detailUrl = `/communities/${community.slug || community.id}?origin=${encodeURIComponent(pathname)}`;
  const meta = [community.category || "Comunidad", community.zone].filter(Boolean).join(" · ");
  const cover = { coverImageUrl: community.coverImageUrl, category: community.category, sizes: COVER_SIZES };
  const news = community.isMember && !community.muted ? community.unreadCount : 0;

  return (
    <Link
      href={detailUrl}
      className="community-card flex flex-col text-[#F5F5F7] outline-none transition-transform duration-[120ms] active:scale-[0.98] motion-reduce:transition-none focus-visible:shadow-[0_0_0_2px_var(--color-bg),0_0_0_4px_var(--color-accent)]"
    >
      <span aria-hidden="true" className="community-card__tint">
        <CommunityCover {...cover} />
      </span>

      <span className="relative block aspect-[5/2]">
        <span className="community-card__cover">
          <CommunityCover {...cover} />
        </span>
        <span className="home-glass-dark absolute bottom-2.5 left-2.5 flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold">
          <UsersRound className="size-3.5" aria-hidden="true" />
          <span className="tabular-nums">{community.membersCount.toLocaleString("es-AR")}</span>
          <span className="sr-only">{community.membersCount === 1 ? "integrante" : "integrantes"}</span>
        </span>
      </span>

      <span className="flex flex-1 flex-col gap-2.5 px-4 pb-4 pt-3">
        <span className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="line-clamp-2 text-[18px] font-bold leading-tight">{community.name}</span>
            <span className="block truncate text-[13px] leading-tight text-white/70 first-letter:uppercase">{meta}</span>
          </span>
          <span className="live-pill shrink-0" data-tone="lime">
            {news > 0 ? `${news} ${news === 1 ? "novedad" : "novedades"}` : "Entrar"}
          </span>
        </span>
        {community.description && <span className="line-clamp-2 text-[14px] leading-snug text-white/80">{community.description}</span>}
        {community.isMember && (
          <span className="mt-auto flex items-center gap-1.5 text-[13px] text-white/70">
            <Check className="size-4 text-accent" strokeWidth={2.4} aria-hidden="true" />
            Sos miembro{community.muted && ", silenciada"}
          </span>
        )}
      </span>
    </Link>
  );
}
