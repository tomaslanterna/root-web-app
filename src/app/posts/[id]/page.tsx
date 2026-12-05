"use client";

import React, { useState, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  Heart,
  MessageCircle,
  Share2,
  Ban,
  Flag,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { CommentSection } from "@/components/ui/CommentSection";
import { DetailHeader } from "@/components/ui/DetailHeader";
import { usePostDetail } from "@/hooks/usePostDetail";
import { postsApi } from "@/services/posts";
import { useAuth } from "@/context/AuthContext";
import { ActionSheet, type ActionSheetAction } from "@/components/ui/ActionSheet";
import { ReportSheet } from "@/components/ui/ReportSheet";
import { ConfirmModal } from "@/components/ui/Modal";
import { useBlockActions } from "@/hooks/useBlocks";
import { PostDetailSkeleton } from "@/components/ui/PostDetailSkeleton";
import { cn } from "@/lib/utils";
import { appUrl, shareLink } from "@/lib/share";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { loginHref } from "@/lib/loginDestination";
import { useDeletePost } from "@/hooks/useDeletePost";
import { useBackNavigation } from "@/hooks/useBackNavigation";

export default function PostDetailPage({
  params,
}: {
  params: Promise<{ id: string }> | { id: string };
}) {
  const router = useRouter();
  const { user } = useAuth();

  // React.use() to unwrap params if it is a Promise (Next.js 15+)
  const unwrappedParams =
    params instanceof Promise ? React.use(params) : params;
  const id = unwrappedParams.id;

  const { post, hasLoaded, isLoading: isLoadingPost } = usePostDetail(id);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [isLiking, setIsLiking] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const lastTapRef = useRef<number>(0);
  const [showActions, setShowActions] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const blockActions = useBlockActions();
  // Eliminar una publicación propia: menú ⋯ → "Eliminar publicación" → confirmación. Después vuelve a la pantalla
  // anterior (o a tu perfil si entraste directo por un link).
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { deletePost, isDeleting, error: deleteError, clearError: clearDeleteError } = useDeletePost();
  const goBackAfterDelete = useBackNavigation(user?.username ? `/profile/${encodeURIComponent(user.username)}` : "/feed");

  // Sync post data when loaded
  useEffect(() => {
    if (post) {
      setLiked(Boolean(post.isLiked));
      setLikesCount(post.likesCount ?? 0);
    }
  }, [post?.id, post?.isLiked, post?.likesCount]);

  const handleLike = async () => {
    if (!post?.id || isLiking) return;
    if (!user) {
      router.push(loginHref());
      return;
    }

    const prevLiked = liked;
    const prevCount = likesCount;
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));

    // Optimistic update
    setLiked(nextLiked);
    setLikesCount(nextCount);
    setIsLiking(true);

    try {
      const res = await postsApi.likePost(post.id);
      if (res && typeof res.liked === "boolean") {
        setLiked(res.liked);
        if (typeof res.likesCount === "number") {
          setLikesCount(res.likesCount);
        }
      }
    } catch {
      // Revert if request fails
      setLiked(prevLiked);
      setLikesCount(prevCount);
    } finally {
      setIsLiking(false);
    }
  };

  const handleDoubleTap = async () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 800);

      if (!liked && post?.id && user && !isLiking) {
        const prevLiked = liked;
        const prevCount = likesCount;
        setLiked(true);
        setLikesCount(prevCount + 1);
        setIsLiking(true);
        try {
          const res = await postsApi.likePost(post.id);
          if (res && typeof res.liked === "boolean") {
            setLiked(res.liked);
            if (typeof res.likesCount === "number") {
              setLikesCount(res.likesCount);
            }
          }
        } catch {
          setLiked(prevLiked);
          setLikesCount(prevCount);
        } finally {
          setIsLiking(false);
        }
      }
    }
    lastTapRef.current = now;
  };

  const handleShare = () => {
    void shareLink({ title: "Publicación en root", url: appUrl(`/posts/${post?.id ?? id}`) });
  };

  const requireLogin = (action: () => void) => () => {
    if (!user) {
      router.push(loginHref());
      return;
    }
    action();
  };

  const handleBlockAuthor = async () => {
    const username = post?.authorUsername;
    if (!username) return;
    setBlockError(null);
    try {
      await blockActions.block(username);
      setConfirmBlock(false);
      // Ya no se ven sus publicaciones: se vuelve a la pantalla anterior.
      router.back();
    } catch {
      setBlockError("No pudimos bloquear la cuenta. Intentá nuevamente.");
    }
  };

  if (!hasLoaded && isLoadingPost) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D10] text-white flex flex-col">
        {/* Mismo header que la publicación cargada: volver funciona y el autor aparece como esqueleto. */}
        <DetailHeader
          position="sticky"
          className="max-w-xl"
          showBrand={false}
          showSave={false}
          showShare={false}
          onBack={() => router.back()}
        >
          <div aria-hidden="true" className="flex items-center gap-3 min-w-0 animate-pulse">
            <div className="size-10 shrink-0 rounded-full bg-white/10" />
            <div className="flex flex-col gap-1.5">
              <div className="h-3 w-28 rounded bg-white/10" />
              <div className="h-2.5 w-20 rounded bg-white/[0.06]" />
            </div>
          </div>
        </DetailHeader>
        <PostDetailSkeleton />
      </div>
    );
  }

  if (!post) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[#0B0D10] text-white">
        <DetailHeader
          showBrand={false}
          showSave={false}
          showShare={false}
          onBack={() => router.back()}
        />
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center pt-safe-header">
          <p className="text-sm font-bold uppercase text-neutral-300">
            No pudimos encontrar la publicación
          </p>
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-full bg-white/10 px-5 py-2 text-xs font-bold text-white hover:bg-white/20 transition-colors"
          >
            Volver
          </button>
        </div>
      </div>
    );
  }

  const isMyPost = !!user && post.authorId === user.id;
  const authorLabel = post.authorName || "Usuario";
  const handleDeletePost = async () => {
    if (await deletePost(post.id)) {
      setConfirmDelete(false);
      goBackAfterDelete();
    }
  };
  const postActions: ActionSheetAction[] = isMyPost ? [
    {
      id: "delete",
      label: "Eliminar publicación",
      icon: <Trash2 />,
      destructive: true,
      onSelect: () => { clearDeleteError(); setConfirmDelete(true); },
    },
  ] : [
    {
      id: "report",
      label: "Denunciar publicación",
      icon: <Flag />,
      destructive: true,
      onSelect: requireLogin(() => setShowReport(true)),
    },
    // Bloquear necesita el alias del autor (authorUsername); sin él solo se puede denunciar.
    ...(post.authorUsername
      ? [{
          id: "block",
          label: `Bloquear a ${authorLabel}`,
          icon: <Ban />,
          destructive: true,
          onSelect: requireLogin(() => { setBlockError(null); setConfirmBlock(true); }),
        }]
      : []),
  ];

  return (
    <div className="min-h-[100dvh] bg-[#0B0D10] text-white flex flex-col pb-[calc(6.5rem+var(--root-safe-bottom,env(safe-area-inset-bottom,0px)))] sm:pb-32 relative">
      {/* Header superior: volver, autor con su info y el menú ⋯ en una sola fila. Compartir está una sola vez,
          en la barra de acciones debajo de la publicación.
          Barra sólida que ocupa su propio lugar (sin degradé encima de la publicación). */}
      <DetailHeader
        position="sticky"
        className="max-w-xl"
        showBrand={false}
        showSave={false}
        showShare={false}
        onBack={() => router.back()}
        rightActions={(
          <button
            type="button"
            onClick={() => setShowActions(true)}
            aria-label="Más opciones"
            aria-haspopup="menu"
            className="w-10 h-10 rounded-full backdrop-blur-md border bg-black/40 border-white/10 text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      >
        <Link
          href={post.authorUsername || post.authorName ? `/profile/${encodeURIComponent(post.authorUsername || post.authorName || "")}` : "#"}
          className="flex items-center gap-3 min-w-0 group"
        >
          <Avatar
            src={post.authorAvatar}
            fallback={post.authorName?.charAt(0) || "U"}
            size="md"
            className="ring-1 ring-white/20 group-hover:ring-[#D4FF00]/50 transition-all shrink-0"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-black uppercase tracking-wider text-white group-hover:text-[#D4FF00] transition-colors flex items-center gap-1">
              <span className="truncate">{post.authorName || "Usuario"}</span>
              {post.isVerified && (
                <VerifiedBadge />
              )}
            </p>
            <p className="tech-mono text-[9px] text-neutral-500">
              {new Date(post.timestamp).toLocaleDateString("es-AR", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </Link>
      </DetailHeader>

      {/* Contenedor de la publicación */}
      <main className="w-full max-w-xl mx-auto flex-1 flex flex-col px-0 sm:px-4 sm:pt-4">
        <article className="overflow-hidden bg-[#111114] sm:rounded-3xl border-0 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7)]">
          {/* Imagen de la publicación (con soporte de doble tap para dar Me Gusta) */}
          {post.headerImageUrl && (
            <div
              className="relative w-full bg-black flex items-center justify-center select-none overflow-hidden cursor-pointer"
              onClick={handleDoubleTap}
            >
              {/* Respeta el formato elegido al recortar (1:1, 4:5 o 9:16), con tope de alto para que entren las acciones. */}
              <img
                src={post.headerImageUrl}
                alt={post.title || "Foto de publicación"}
                className="block w-full h-auto max-h-[80dvh] object-contain"
              />

              {/* Animación corazón neón al dar doble tap */}
              {showHeartBurst && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Heart className="h-28 w-28 fill-[#D4FF00] text-[#D4FF00] drop-shadow-[0_0_35px_rgba(212,255,0,0.85)] animate-in zoom-in-50 duration-200" />
                </div>
              )}
            </div>
          )}

          {/* Barra de Acciones debajo de la foto */}
          <div className="p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Botón Me Gusta */}
                <button
                  type="button"
                  onClick={handleLike}
                  className="p-1 text-neutral-300 hover:text-white transition-transform active:scale-90 cursor-pointer"
                  aria-label="Dar me gusta"
                >
                  <Heart
                    className={cn(
                      "h-6 w-6 transition-all",
                      liked
                        ? "fill-[#D4FF00] text-[#D4FF00] scale-110"
                        : "text-neutral-300 hover:text-white",
                    )}
                  />
                </button>

                {/* Botón Comentar */}
                <button
                  type="button"
                  className="p-1 text-neutral-300 hover:text-white transition-transform active:scale-90 cursor-pointer"
                  aria-label="Comentar"
                >
                  <MessageCircle className="h-6 w-6" />
                </button>

                {/* Botón Compartir */}
                <button
                  type="button"
                  onClick={handleShare}
                  className="p-1 text-neutral-300 hover:text-white transition-transform active:scale-90 cursor-pointer"
                  aria-label="Compartir"
                >
                  <Share2 className="h-6 w-6" />
                </button>
              </div>

            </div>

            {/* Contador de Likes */}
            <div className="flex items-baseline gap-1.5 text-xs font-black uppercase tracking-wider text-white">
              <span className="num-display">{likesCount}</span>{" "}
              Me gusta
            </div>

            {/* Pie de foto / Caption */}
            {post.content && (
              <div className="text-xs sm:text-sm leading-relaxed text-neutral-300 pt-0.5">
                <span className="font-black uppercase tracking-wider text-white mr-2">
                  {post.authorName || "Usuario"}
                </span>{" "}
                <span className="whitespace-pre-wrap">{post.content}</span>
              </div>
            )}

            {/* Si tiene título o contenido largo adicional (artículos editoriales) */}
            {post.title && (
              <h2 className="text-base font-black uppercase tracking-tight text-white pt-2">
                {post.title}
              </h2>
            )}
            {post.longContent && (
              <p className="text-xs leading-relaxed text-neutral-400 whitespace-pre-wrap pt-1">
                {post.longContent}
              </p>
            )}
          </div>

          {/* Muro de Comentarios con Moderación por IA */}
          <div className="border-t border-white/[0.06] p-3.5 sm:p-5">
            <CommentSection
              targetId={post.id}
              title="Comentarios"
              endpointType="posts"
              reportCommunityId={post.communityId}
              fixedInput={true}
            />
          </div>
        </article>
      </main>

      <ActionSheet isOpen={showActions} onClose={() => setShowActions(false)} actions={postActions} />
      {isMyPost && (
        <ConfirmModal
          isOpen={confirmDelete}
          onClose={() => { if (!isDeleting) setConfirmDelete(false); }}
          title="¿Eliminar publicación?"
          message="Se borra con sus comentarios y me gusta. No se puede deshacer."
          confirmText="Eliminar"
          variant="danger"
          isLoading={isDeleting}
          onConfirm={() => void handleDeletePost()}
        >
          {deleteError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">{deleteError}</p>}
        </ConfirmModal>
      )}
      {!isMyPost && (
        <>
          <ReportSheet
            isOpen={showReport}
            onClose={() => setShowReport(false)}
            target={{ targetType: "post", targetId: post.id, communityId: post.communityId }}
          />
          <ConfirmModal
            isOpen={confirmBlock}
            onClose={() => { if (!post.authorUsername || !blockActions.pending[post.authorUsername]) setConfirmBlock(false); }}
            title={`¿Bloquear a ${authorLabel}?`}
            message="No va a ver tu perfil ni tus publicaciones, no te va a poder escribir y se dejan de seguir. No le avisamos. Lo podés desbloquear cuando quieras desde Configuración."
            confirmText="Bloquear"
            variant="danger"
            isLoading={!!post.authorUsername && blockActions.pending[post.authorUsername]}
            onConfirm={() => void handleBlockAuthor()}
          >
            {blockError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">{blockError}</p>}
          </ConfirmModal>
        </>
      )}
    </div>
  );
}
