"use client";

import { BadgeCheck, Heart, MessageCircle, Share2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { isValidImageUrl } from "@/lib/utils";
import type { AuthUser } from "@/types/auth";
import type { Post } from "@/types/posts";

interface PostPreviewProps {
  imageUrl: string;
  /** Ancho / alto de la foto recortada. */
  ratio: number;
  caption: string;
  user: AuthUser | null;
  /** Publicaciones actuales del perfil, para mostrar cómo queda en la grilla. */
  profilePosts?: Post[];
}

/** Cómo se va a ver la publicación: igual que la página del post y su lugar en la grilla del perfil. */
export function PostPreview({ imageUrl, ratio, caption, user, profilePosts = [] }: PostPreviewProps) {
  const authorName = user?.name || user?.username || "Usuario";
  const trimmedCaption = caption.trim();
  const neighbors = profilePosts.filter((p) => isValidImageUrl(p.headerImageUrl)).slice(0, 2);

  return (
    <div className="flex flex-col gap-6">
      {/* La publicación, como en /posts/[id] */}
      <article className="overflow-hidden bg-[#111114] sm:rounded-3xl shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7)]">
        <div className="flex items-center gap-3 px-4 py-3">
          <Avatar src={user?.avatarUrl} fallback={authorName.charAt(0)} size="md" className="ring-1 ring-white/20 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-xs font-black uppercase tracking-wider text-white flex items-center gap-1">
              <span className="truncate">{authorName}</span>
              {user?.isKycVerified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#D4FF00] fill-current" aria-hidden="true" />}
            </p>
            <p className="tech-mono text-[9px] text-neutral-500">Ahora</p>
          </div>
        </div>

        <div className="relative w-full bg-black" style={{ aspectRatio: String(ratio) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- URL local (blob) de la foto recortada */}
          <img src={imageUrl} alt="Vista previa de tu publicación" className="absolute inset-0 h-full w-full object-cover" />
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5" aria-hidden="true">
          <div className="flex items-center gap-3 text-neutral-300">
            <Heart className="h-6 w-6 m-1" />
            <MessageCircle className="h-6 w-6 m-1" />
            <Share2 className="h-6 w-6 m-1" />
          </div>
          <p className="text-xs font-bold text-white">0 me gusta</p>
          {trimmedCaption ? (
            <p className="text-sm leading-relaxed text-neutral-200 whitespace-pre-wrap break-words">
              <span className="font-black uppercase tracking-wider text-white mr-1.5 text-xs">{authorName}</span>
              {trimmedCaption}
            </p>
          ) : (
            <p className="text-xs text-neutral-500">Sin pie de foto</p>
          )}
        </div>
      </article>

      {/* Su lugar en la grilla del perfil (misma forma de las miniaturas) */}
      <section className="px-4 sm:px-0">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-2">En tu perfil</h3>
        <div className="grid grid-cols-3 gap-0.5 lg:gap-2.5">
          <div className="relative aspect-[9/16] lg:aspect-[4/5] overflow-hidden bg-surface-2 lg:rounded-xl ring-2 ring-inset ring-accent">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
          </div>
          {[0, 1].map((i) => {
            const url = neighbors[i]?.headerImageUrl;
            return (
              <div key={i} className="relative aspect-[9/16] lg:aspect-[4/5] overflow-hidden bg-surface-2 lg:rounded-xl opacity-50">
                {url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url.trim()} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
