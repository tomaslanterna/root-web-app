"use client";

import { useState } from "react";
import Image from "next/image";
import { lineupArtists } from "@/lib/eventDetail";
import { cn, isValidImageUrl } from "@/lib/utils";
import type { Event } from "@/types/events";
import { SectionLabel } from "./DetailBits";

/** Las iniciales están siempre; la foto aparece encima cuando termina de bajar, sin dejar un círculo vacío. */
function ArtistPhoto({ name, src }: { name: string; src?: string }) {
  const [state, setState] = useState<{ src?: string; status: "loaded" | "failed" } | null>(null);
  const status = state?.src === src ? state?.status : undefined;
  return (
    <span className="relative flex size-12 items-center justify-center overflow-hidden rounded-full bg-[#222226] font-display text-[14px] uppercase text-[#F5F5F7]">
      <span aria-hidden="true">{name.substring(0, 2)}</span>
      {isValidImageUrl(src) && status !== "failed" && (
        <Image
          src={src.trim()}
          alt=""
          fill
          sizes="42px"
          loading="eager"
          onLoad={() => setState({ src, status: "loaded" })}
          onError={() => setState({ src, status: "failed" })}
          className={cn("object-cover transition-opacity duration-200 motion-reduce:transition-none", status === "loaded" ? "opacity-100" : "opacity-0")}
        />
      )}
    </span>
  );
}

/** Lineup de la portada: fila que se desliza de costado. */
export function EventLineup({ event, isLoading, className }: { event: Event; isLoading: boolean; className?: string }) {
  const artists = lineupArtists(event);
  if (artists.length === 0 && !isLoading) return null;

  return (
    <section aria-labelledby="event-lineup" className={className}>
      <SectionLabel id="event-lineup" className="px-5 md:px-0">Lineup</SectionLabel>
      <ul className="m-0 mt-3 flex list-none gap-3.5 overflow-x-auto overscroll-x-contain px-5 py-px hide-scrollbar md:px-0">
        {artists.length === 0
          ? [0, 1, 2].map((index) => (
              <li key={index} aria-hidden="true" className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                <span className="size-12 rounded-full bg-white/[0.08] motion-safe:animate-pulse" />
                <span className="my-0.5 h-3 w-12 rounded bg-white/[0.06] motion-safe:animate-pulse" />
              </li>
            ))
          : artists.map((artist) => (
              <li key={artist.key} className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                <span className={cn("rounded-full", artist.headliner && "shadow-[0_0_0_1px_rgba(212,255,0,0.6)]")}>
                  <ArtistPhoto name={artist.name} src={artist.avatarUrl} />
                </span>
                <span className="w-full text-center text-[12px] font-semibold leading-tight text-[#F5F5F7] line-clamp-2 [overflow-wrap:anywhere]">
                  {artist.name}
                  {artist.headliner && <span className="sr-only"> (headliner)</span>}
                </span>
              </li>
            ))}
      </ul>
    </section>
  );
}
