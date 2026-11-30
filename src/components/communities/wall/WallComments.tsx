"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ReportContentAction } from "@/components/communities/ReportContentAction";
import { useWallComments } from "@/hooks/useCommunityWall";
import { timeAgo } from "@/lib/afters";
import { cn } from "@/lib/utils";
import { wallErrorMessage } from "./wallErrors";

export interface WallCommentsHandle {
  focusComposer: () => void;
}

interface WallCommentsProps {
  communityId: string;
  postId: string;
  viewer: { id: string; name?: string; avatarUrl?: string };
  /** Se llama con +1 cada vez que se publica un comentario (para el contador de la publicación). */
  onCommented: () => void;
}

/**
 * Los comentarios desplegados de una publicación: todos juntos, del más viejo al más nuevo, y el campo para comentar
 * al final (como un muro de Facebook). Se monta al desplegar y se desmonta al contraer.
 */
export const WallComments = forwardRef<WallCommentsHandle, WallCommentsProps>(function WallComments(
  { communityId, postId, viewer, onCommented },
  ref,
) {
  const { comments, hasMore, hasLoaded, load, loadMore, isLoading, error, comment, isCommenting } = useWallComments(communityId, postId);
  const [content, setContent] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({ focusComposer: () => inputRef.current?.focus() }), []);

  // Al desplegar se traen todos los comentarios juntos.
  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || isCommenting) return;
    setSendError(null);
    try {
      await comment(trimmed);
      setContent("");
      onCommented();
    } catch (err) {
      setSendError(wallErrorMessage(err, "comentario"));
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      {!hasLoaded && isLoading ? (
        <div className="flex justify-center py-3">
          <Loader2 className="size-5 animate-spin text-accent" aria-label="Cargando comentarios" />
        </div>
      ) : error && !hasLoaded ? (
        <p className="m-0 text-sm text-ink-2">
          No pudimos cargar los comentarios.{" "}
          <button type="button" onClick={() => void load().catch(() => undefined)} className="font-semibold text-accent underline-offset-2 hover:underline">
            Reintentar
          </button>
        </p>
      ) : (
        comments.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Comentarios">
            {comments.map((item) => (
              <li key={item.id} className="flex gap-2">
                <Avatar
                  src={item.authorAvatar ?? undefined}
                  fallback={item.authorName?.charAt(0) || "U"}
                  name={item.authorName}
                  username={item.authorUsername}
                  className="size-8 shrink-0 rounded-full"
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="inline-block max-w-full rounded-2xl bg-surface-2 px-3 py-2">
                    <p className="m-0 text-[13px] font-semibold leading-tight text-ink">{item.authorName}</p>
                    <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-snug text-ink">{item.content}</p>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 pl-3 text-[12px] text-ink-3">
                    <time dateTime={item.timestamp}>{timeAgo(item.timestamp)}</time>
                    {item.authorId !== viewer.id && (
                      <ReportContentAction communityId={communityId} targetType="comment" targetId={item.id} />
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      {hasMore && (
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void loadMore().catch(() => undefined)}
          className="self-start text-sm font-semibold text-ink-2 hover:text-ink"
        >
          Ver más comentarios
        </button>
      )}

      <form onSubmit={submit} className="flex items-end gap-2">
        <Avatar src={viewer.avatarUrl} fallback={viewer.name || "Vos"} className="size-8 shrink-0 rounded-full" size="sm" />
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              "flex items-end rounded-2xl border bg-bg pl-3 pr-1 transition-colors",
              sendError ? "border-danger/60" : "border-line focus-within:border-line-strong",
            )}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">Escribí un comentario</span>
              <textarea
                ref={inputRef}
                rows={1}
                value={content}
                maxLength={1000}
                placeholder="Escribí un comentario…"
                aria-invalid={Boolean(sendError)}
                onChange={(event) => {
                  setContent(event.target.value);
                  if (sendError) setSendError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                className="block max-h-32 w-full resize-none bg-transparent py-2.5 text-[15px] leading-snug text-ink placeholder:text-ink-3 focus:outline-none [field-sizing:content]"
              />
            </label>
            <button
              type="submit"
              disabled={!content.trim() || isCommenting}
              aria-label="Enviar comentario"
              className="my-1 flex size-9 shrink-0 items-center justify-center rounded-xl text-accent transition-[opacity,transform] active:scale-95 disabled:opacity-30"
            >
              {isCommenting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            </button>
          </div>
          {sendError && (
            <p role="alert" className="m-0 mt-1 pl-3 text-[13px] text-danger">
              {sendError}
            </p>
          )}
        </div>
      </form>
    </div>
  );
});
