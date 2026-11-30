"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { WallComposer } from "@/components/communities/wall/WallComposer";
import { WallPostCard } from "@/components/communities/wall/WallPostCard";
import { useAuth } from "@/context/AuthContext";
import { useCommunityWall } from "@/hooks/useCommunityWall";

interface CommunityWallProps {
  communityId: string;
  isRRPP: boolean;
  isMember: boolean;
}

/**
 * Muro de la comunidad: los miembros publican texto (sin imágenes) y todos pueden poner me gusta, reaccionar con
 * emojis y comentar. Lo que publica el RRPP sale como anuncio. El backend modera publicaciones y comentarios.
 */
export function CommunityWall({ communityId, isRRPP, isMember }: CommunityWallProps) {
  const { user } = useAuth();
  const wall = useCommunityWall(communityId);
  const { load } = wall;
  const listRef = useRef<HTMLDivElement>(null);
  const canParticipate = Boolean(user) && (isMember || isRRPP);

  useEffect(() => {
    if (!canParticipate) return;
    void load({ offset: 0, append: false }).catch(() => undefined);
  }, [canParticipate, communityId, load]);

  if (!user || !canParticipate) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6 lg:px-0">
        <div className="mx-auto w-full max-w-4xl rounded-card border border-line bg-surface p-10 text-center lg:max-w-none">
          <h3 className="m-0 text-base font-semibold">Sumate para ver el muro</h3>
          <p className="mt-1 mb-0 text-sm text-ink-2">El muro es para los miembros de la comunidad.</p>
        </div>
      </div>
    );
  }

  const viewer = { id: user.id, name: user.name, avatarUrl: user.avatarUrl };

  const publish = async (content: string) => {
    await wall.publish(content);
    // La publicación nueva queda arriba (debajo de las fijadas): se sube para que se vea.
    listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Las publicaciones scrollean adentro de la tab y la caja para escribir queda fija abajo.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pb-4 sm:px-6 lg:max-w-none lg:px-0">
          <div className="flex items-baseline justify-between">
            <h2 className="label-mono m-0 text-ink-2">Publicaciones</h2>
            {wall.hasLoaded && (
              <span className="label-mono text-ink-3">
                {wall.meta.total} {wall.meta.total === 1 ? "publicación" : "publicaciones"}
              </span>
            )}
          </div>

          {wall.pinError && (
            <p role="alert" className="m-0 text-sm text-danger">
              No pudimos actualizar la publicación fijada.
            </p>
          )}

          {wall.error && wall.posts.length === 0 ? (
            <div className="rounded-card border border-danger/30 bg-surface p-8 text-center">
              <p className="m-0 text-base font-semibold">No pudimos cargar el muro.</p>
              <Button variant="secondary" size="sm" className="mt-4" onClick={() => void load({ offset: 0, append: false }).catch(() => undefined)}>
                Reintentar
              </Button>
            </div>
          ) : !wall.hasLoaded ? (
            <div className="flex justify-center py-16">
              <Loader2 className="size-7 animate-spin text-accent" aria-label="Cargando publicaciones" />
            </div>
          ) : wall.posts.length === 0 ? (
            <div className="rounded-card border border-line bg-surface p-10 text-center">
              <h3 className="m-0 text-base font-semibold">El muro está vacío</h3>
              <p className="mt-1 mb-0 text-sm text-ink-2">Escribí la primera publicación para la comunidad.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {wall.posts.map((post) => (
                <WallPostCard
                  key={post.id}
                  post={post}
                  viewer={viewer}
                  canPin={isRRPP}
                  isPinning={wall.isPinning}
                  onPin={(pinned) => void wall.pin({ postId: post.id, pinned }).catch(() => undefined)}
                  onLike={() => wall.toggleLike(post.id)}
                  onReact={(emoji) => wall.toggleReaction(post.id, emoji)}
                  onCommented={() => wall.addComments(post.id, 1)}
                />
              ))}

              {wall.meta.hasMore && (
                <div className="flex justify-center pt-2">
                  <Button
                    variant="secondary"
                    disabled={wall.isLoading}
                    onClick={() => void load({ offset: wall.posts.length, append: true }).catch(() => undefined)}
                  >
                    {wall.isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                    Cargar más publicaciones
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <footer
        data-testid="community-wall-composer"
        className="liquid-glass-bar relative z-10 w-full shrink-0 overflow-hidden shadow-[0_-12px_40px_rgba(0,0,0,0.8)] lg:mb-4 lg:rounded-3xl lg:shadow-none"
      >
        <div className="liquid-glass-specular" />
        <div className="relative z-10 mx-auto w-full min-w-0 max-w-4xl px-3.5 pt-2.5 pb-[calc(0.75rem+var(--root-safe-bottom))] sm:px-6 sm:py-3.5 lg:max-w-none lg:px-4">
          <WallComposer isRRPP={isRRPP} isPublishing={wall.isPublishing} onPublish={publish} />
        </div>
      </footer>
    </div>
  );
}
