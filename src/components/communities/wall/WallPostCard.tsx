"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Heart, MessageCircle, Pin } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ReportContentAction } from "@/components/communities/ReportContentAction";
import { eventPath } from "@/lib/eventPath";
import { timeAgo } from "@/lib/afters";
import { cn } from "@/lib/utils";
import type { WallPost } from "@/types/communities";
import { ReactionPicker } from "./ReactionPicker";
import { WallComments, type WallCommentsHandle } from "./WallComments";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

interface WallPostCardProps {
  post: WallPost;
  viewer: { id: string; name?: string; avatarUrl?: string };
  canPin: boolean;
  isPinning: boolean;
  onPin: (pinned: boolean) => void;
  onLike: () => Promise<void>;
  onReact: (emoji: string) => Promise<void>;
  onCommented: () => void;
}

function commentsLabel(count: number) {
  return count === 1 ? "Ver 1 comentario" : `Ver los ${count} comentarios`;
}

/** Una publicación del muro, estilo Facebook: me gusta, reacciones con emoji y comentarios que se despliegan juntos. */
export function WallPostCard({ post, viewer, canPin, isPinning, onPin, onLike, onReact, onCommented }: WallPostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const commentsRef = useRef<WallCommentsHandle>(null);
  const isOwn = post.authorId === viewer.id;
  const isAnnouncement = post.kind === "announcement";

  const run = (action: () => Promise<void>) => {
    setActionError(null);
    void action().catch(() => setActionError("No pudimos guardar tu reacción. Intentá nuevamente."));
  };

  const openComposer = () => {
    setCommentsOpen(true);
    // Esperar a que se monten los comentarios para enfocar el campo.
    requestAnimationFrame(() => commentsRef.current?.focusComposer());
  };

  return (
    <article
      aria-label={`Publicación de ${post.authorName || "un miembro"}`}
      className={cn("flex flex-col gap-3 rounded-card border bg-surface p-3.5", post.isPinned ? "border-accent/30" : "border-line")}
    >
      <header className="flex items-center gap-2.5">
        <Avatar
          src={post.authorAvatar}
          fallback={post.authorName || "R"}
          name={post.authorName}
          username={post.authorUsername || undefined}
          className="size-10 shrink-0 rounded-full"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate text-[15px] font-semibold">{post.authorName || "Miembro de la comunidad"}</span>
              {post.isVerified && <VerifiedBadge />}
            </span>
            {post.authorRole === "RRPP" && <span className="label-mono shrink-0 text-accent">RRPP</span>}
          </span>
          <span className="text-[13px] text-ink-3">
            {post.isPinned && "Fijado · "}
            <time dateTime={post.timestamp}>{timeAgo(post.timestamp)}</time>
          </span>
        </div>
        {canPin && (
          <button
            type="button"
            disabled={isPinning}
            onClick={() => onPin(!post.isPinned)}
            aria-pressed={post.isPinned}
            aria-label={post.isPinned ? "Desfijar publicación" : "Fijar publicación"}
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-white/[0.06]",
              post.isPinned ? "text-accent" : "text-ink-2",
            )}
          >
            <Pin className="size-5" aria-hidden="true" />
          </button>
        )}
        {!isOwn && <ReportContentAction communityId={post.communityId} targetType="post" targetId={post.id} />}
      </header>

      {post.title && <h3 className="m-0 text-[17px] font-semibold leading-snug">{post.title}</h3>}
      <p className="m-0 whitespace-pre-wrap break-words text-base leading-normal">{post.content}</p>
      {post.longContent && <p className="m-0 whitespace-pre-wrap text-[15px] leading-normal text-ink-2">{post.longContent}</p>}

      {/* Anuncios viejos del RRPP pueden traer imagen; las publicaciones nuevas del muro son solo texto. */}
      {isAnnouncement && post.headerImageUrl && (
        <div className="relative h-[200px] w-full overflow-hidden rounded-xl bg-surface-2 sm:h-64">
          <Image
            src={post.headerImageUrl}
            alt={post.title || "Imagen del anuncio"}
            fill
            unoptimized
            sizes="(min-width: 768px) 768px, 100vw"
            className="object-cover"
          />
        </div>
      )}

      {post.eventId && (
        <Link
          href={eventPath({ id: post.eventId })}
          className="flex h-11 items-center gap-2 self-start rounded-xl bg-accent/12 px-3.5 text-sm font-semibold text-accent transition-colors hover:bg-accent/20"
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          Ver evento
        </Link>
      )}

      {post.reactions.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Reacciones">
          {post.reactions.map((reaction) => (
            <li key={reaction.emoji}>
              <button
                type="button"
                aria-pressed={reaction.reacted}
                aria-label={`${reaction.emoji} ${reaction.count}${reaction.reacted ? ", la pusiste vos" : ""}`}
                onClick={() => run(() => onReact(reaction.emoji))}
                className={cn(
                  "flex h-8 items-center gap-1 rounded-full border px-2.5 text-sm transition-[background-color,border-color,transform] active:scale-95",
                  reaction.reacted ? "border-accent/40 bg-accent/12 text-ink" : "border-line bg-surface-2 text-ink-2 hover:border-line-strong",
                )}
              >
                <span className="text-base leading-none">{reaction.emoji}</span>
                <span className="num-mono text-[13px]">{reaction.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative -mx-1 flex items-center gap-0.5 border-t border-line pt-1">
        <button
          type="button"
          aria-pressed={post.isLiked}
          aria-label={`Me gusta, ${post.likesCount}`}
          onClick={() => run(onLike)}
          className={cn(
            "flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm transition-colors hover:bg-white/[0.06]",
            post.isLiked ? "text-accent" : "text-ink-2",
          )}
        >
          <Heart className={cn("size-5 transition-transform duration-200", post.isLiked && "scale-110 fill-current")} aria-hidden="true" />
          <span className="num-mono">{post.likesCount}</span>
        </button>
        <button
          type="button"
          onClick={openComposer}
          className="flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm text-ink-2 transition-colors hover:bg-white/[0.06]"
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          Comentar
        </button>
        <ReactionPicker onPick={(emoji) => run(() => onReact(emoji))} />
      </div>

      {actionError && (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {actionError}
        </p>
      )}

      {(post.commentsCount > 0 || commentsOpen) && (
        <button
          type="button"
          aria-expanded={commentsOpen}
          aria-controls={`wall-comments-${post.id}`}
          onClick={() => setCommentsOpen((open) => !open)}
          className="-mt-1 self-start text-sm font-semibold text-ink-2 transition-colors hover:text-ink"
        >
          {commentsOpen ? "Ocultar comentarios" : commentsLabel(post.commentsCount)}
        </button>
      )}

      {commentsOpen && (
        <div id={`wall-comments-${post.id}`}>
          <WallComments ref={commentsRef} communityId={post.communityId} postId={post.id} viewer={viewer} onCommented={onCommented} />
        </div>
      )}
    </article>
  );
}
