import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";
import type { Event } from "@/types/events";
import { SectionLabel } from "./DetailBits";

interface LineupArtist {
  key: string;
  name: string;
  avatarUrl?: string;
  headliner: boolean;
}

/** Artistas del evento con el headliner primero. Sin fichas de artista usa los nombres del lineup. */
function lineupArtists(event: Event): LineupArtist[] {
  if (event.artists && event.artists.length > 0) {
    return event.artists
      .map((item) => ({
        key: item.artistId,
        name: item.artist?.name || "DJ",
        avatarUrl: item.artist?.avatarUrl,
        headliner: item.isHeadliner,
      }))
      .sort((a, b) => Number(b.headliner) - Number(a.headliner));
  }
  return (event.lineup ?? []).map((name, index) => ({ key: `${name}-${index}`, name, headliner: false }));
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
                  <Avatar
                    src={artist.avatarUrl}
                    fallback={artist.name}
                    className="size-12 border-0 bg-[#222226] font-display text-[14px] text-[#F5F5F7]"
                  />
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
