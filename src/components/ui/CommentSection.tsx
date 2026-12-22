"use client";

import { FormEvent, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Ban, Flag, Loader2, LogIn, MessageCircle, MoreHorizontal } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useComments } from "@/hooks/useComments";
import { useBlockActions } from "@/hooks/useBlocks";
import { ActionSheet } from "./ActionSheet";
import { ReportSheet } from "./ReportSheet";
import { ConfirmModal } from "./Modal";
import type { EventComment } from "@/types/events";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { MessageComposer } from "@/components/ui/MessageComposer";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { loginHref } from "@/lib/loginDestination";

interface CommentSectionProps {
  targetId: string;
  title?: string;
  isMock?: boolean;
  mockComments?: EventComment[];
  className?: string;
  endpointType?: "events" | "posts";
  reportCommunityId?: string;
  fixedInput?: boolean;
  /** Título como etiqueta lima, igual que el resto de las secciones del detalle del evento. */
  accentTitle?: boolean;
}


const RIOPLATENSE_INSULT_REGEX =
  /\b(mierda+s?|pelotud[oa]s?|pelotudeces|bolud[oa]s?|forr[oa]s?|orti[bv]as?|mogolic[oa]s?|garcas?|soretes?|hdp|hij[oa]s?\s+de\s+(mil\s+|re\s*mil\s+)?putas?|concha\s+de\s+(tu|su|la)\s+(madre|hermana|lora)|conchud[oa]s?|put[oa]s?|trol[oa]s?|chupapijas?|pijas?|porongas?|vergas?|chot[oa]s?|cagada|cagar(\s+a\s+(palos|trompadas|piñas|tiros))?|hacer\s+mierda|manga\s+de\s+(giles|ladrones|chorros|forros|garcas|pelotudos)|gil(es)?\s+de\s+mierda|una\s+bosta|estafadores?|chorr[oa]s?|cornud[oa]s?|tarad[oa]s?|imbecil(es)?|idiotas?|estupid[oa]s?|negr[oa]s?\s+de\s+mierda|ojala\s+se\s+mueran|matar(los|las|te)?)\b/i;

function containsRioplatenseProfanity(input: string): boolean {
  const normalized = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[0]/g, "o")
    .replace(/[1]/g, "i")
    .replace(/[3]/g, "e")
    .replace(/[4@]/g, "a")
    .replace(/[$]/g, "s")
    .replace(/([a-bd-km-qtu-z])\1+/g, "$1");
  return RIOPLATENSE_INSULT_REGEX.test(normalized);
}

export function CommentSection({
  targetId,
  title = "Comentarios",
  isMock = false,
  mockComments = [],
  className = "",
  endpointType = "events",
  reportCommunityId,
  fixedInput = false,
  accentTitle = false,
}: CommentSectionProps) {
  const router = useRouter();
  const { user } = useAuth();
  
  const [content, setContent] = useState("");
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const commentsTopRef = useRef<HTMLDivElement>(null);
  // ⋯ de un comentario ajeno: denunciarlo o bloquear a quien lo escribió.
  const [menuComment, setMenuComment] = useState<EventComment | null>(null);
  const [reportComment, setReportComment] = useState<EventComment | null>(null);
  const [blockComment, setBlockComment] = useState<EventComment | null>(null);
  const [blockError, setBlockError] = useState<string | null>(null);
  const blockActions = useBlockActions();

  const { comments, total, hasMore, hasLoaded, fetchComments, hideAuthor, postComment, isLoadingComments, isPostingComment, commentsError } = useComments(targetId, endpointType, isMock, mockComments);

  const requireLogin = (action: () => void) => () => {
    if (!user) {
      router.push(loginHref());
      return;
    }
    action();
  };

  const confirmBlockAuthor = async () => {
    const comment = blockComment;
    if (!comment?.authorUsername) return;
    setBlockError(null);
    try {
      await blockActions.block(comment.authorUsername);
      hideAuthor(comment.authorId);
      setBlockComment(null);
    } catch {
      setBlockError("No pudimos bloquear la cuenta. Intentá nuevamente.");
    }
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    if (policyError) setPolicyError(null);
    if (generalError) setGeneralError(null);
  };

  const submitComment = (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = content.trim();
    if (!user) {
      router.push(loginHref());
      return;
    }
    if (trimmed && trimmed.length <= 1000 && !isPostingComment) {
      setPolicyError(null);
      setGeneralError(null);

      if (containsRioplatenseProfanity(trimmed)) {
        setPolicyError("Este comentario está fuera de lugar.");
        return;
      }

      void postComment(trimmed)
        .then(() => {
          setContent("");
          setPolicyError(null);
          setGeneralError(null);
          commentsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        })
        .catch((err: any) => {
          const status = err?.response?.status;
          const errMsg =
            err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            "";
          if (
            status === 422 ||
            (typeof errMsg === "string" &&
              (errMsg.toLowerCase().includes("políticas de violencia") ||
                errMsg.toLowerCase().includes("politicas de violencia") ||
                errMsg.toLowerCase().includes("fuera de lugar") ||
                errMsg.toLowerCase().includes("violencia")))
          ) {
            setPolicyError("Este comentario está fuera de lugar.");
          } else {
            setGeneralError("No pudimos publicar el comentario. Intentá nuevamente.");
          }
        });
    }
  };

  return (
    <>
      <section className={`max-w-2xl mx-auto w-full ${className}`}>
      {/* Header */}
      <div className={`flex items-center justify-between ${accentTitle ? "mb-4" : "mb-8"}`}>
        {accentTitle ? (
          <h2 className="m-0 font-display text-[12px] leading-none tracking-[0.02em] text-accent">{title}</h2>
        ) : (
          <h2 className="tech-label text-sm flex items-center gap-2 text-white">
            <MessageCircle className="w-4 h-4 text-[#D4FF00]" /> {title}
          </h2>
        )}
        {/* Número y texto separados por un espacio, igual que el contador de "Me gusta". */}
        {(!accentTitle || total > 0) && <span className="shrink-0 inline-flex items-baseline gap-1.5 whitespace-nowrap bg-[#D4FF00]/10 px-2.5 py-1 rounded-full border border-[#D4FF00]/20">
          <span className="num-display text-xs text-white">{total}</span>{" "}
          <span className="tech-label text-[9px] text-[#D4FF00]">{total === 1 ? "Respuesta" : "Respuestas"}</span>
        </span>}
      </div>

      {/* Input box (Inline si fixedInput es false) */}
      {!fixedInput && (
        user ? (
          <MessageComposer
            className="mb-10"
            value={content}
            onChange={handleContentChange}
            onSubmit={() => submitComment()}
            placeholder="Dejá tu opinión…"
            label="Escribir comentario"
            sendLabel="Enviar comentario"
            sending={isPostingComment}
            maxLength={1000}
            error={policyError}
          />
        ) : (
          <div className="mb-10">
            <button
              type="button"
              onClick={() => router.push(loginHref())}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#D4FF00]/25 bg-[#D4FF00]/10 px-4 py-3 text-[11px] font-black uppercase tracking-wider text-[#D4FF00] transition-colors hover:bg-[#D4FF00]/20"
            >
              <LogIn className="h-4 w-4" /> Iniciá sesión para comentar
            </button>
          </div>
        )
      )}

      {generalError && (
        <p className="text-center text-[11px] font-semibold text-rose-400 mb-6">
          {generalError}
        </p>
      )}

      {/* Lista de comentarios */}
      <div ref={commentsTopRef} className="space-y-6">
        {!hasLoaded && isLoadingComments ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[#D4FF00]" />
          </div>
        ) : commentsError && comments.length === 0 ? (
          <div className="space-y-3 py-8 text-center">
            <p className="text-xs font-semibold text-rose-400">No pudimos cargar los comentarios.</p>
            <Button size="sm" variant="outline" onClick={() => void fetchComments(0).catch(() => undefined)}>
              Reintentar
            </Button>
          </div>
        ) : comments.length === 0 ? (
          <p className="text-center text-sm text-neutral-500 py-8 italic font-medium">No hay comentarios todavía. ¡Sé el primero!</p>
        ) : (
          comments.map((comment) => {
            const timestamp = new Date(comment.timestamp);
            const formattedTime = Number.isNaN(timestamp.getTime())
              ? comment.timestamp
              : new Intl.DateTimeFormat("es-AR", {
                  month: "short",
                  day: "numeric",
                }).format(timestamp);
                
            return (
              <div key={comment.id} className="flex gap-3 group">
                <Avatar 
                  src={comment.authorAvatar} 
                  fallback={comment.authorName?.charAt(0) || "U"}
                  username={comment.authorUsername}
                  name={comment.authorName}
                  size="sm" 
                  className="ring-1 ring-white/5 shrink-0" 
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 mb-1">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="min-w-0 truncate text-sm font-bold text-neutral-200">{comment.authorName || "Usuario"}</span>
                      {comment.isVerified && <VerifiedBadge />}
                    </span>
                    <span className="shrink-0 flex items-center gap-1">
                      <span className="tech-mono text-[10px] text-neutral-500">
                        {formattedTime}
                      </span>
                      {comment.authorId !== user?.id && !isMock && (
                        <button
                          type="button"
                          onClick={() => setMenuComment(comment)}
                          aria-label={`Opciones del comentario de ${comment.authorName || "Usuario"}`}
                          aria-haspopup="menu"
                          className="-my-2 -mr-2 size-8 rounded-full flex items-center justify-center text-neutral-500 hover:text-white hover:bg-white/5 transition-colors focus-visible:outline-2 focus-visible:outline-[#D4FF00]"
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  </div>
                  <p className="break-words text-sm text-neutral-400 font-medium leading-relaxed">{comment.content}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {hasMore && (
        <div className="pt-6">
          <Button
            type="button"
            variant="outline"
            size="full"
            disabled={isLoadingComments}
            onClick={() => void fetchComments(comments.length).catch(() => undefined)}
          >
            {isLoadingComments ? "Cargando..." : "Cargar más respuestas"}
          </Button>
        </div>
      )}
    </section>

    <ActionSheet
      isOpen={!!menuComment}
      onClose={() => setMenuComment(null)}
      actions={menuComment ? [
        {
          id: "report",
          label: "Denunciar comentario",
          icon: <Flag />,
          destructive: true,
          onSelect: requireLogin(() => setReportComment(menuComment)),
        },
        ...(menuComment.authorUsername ? [{
          id: "block",
          label: `Bloquear a ${menuComment.authorName || menuComment.authorUsername}`,
          icon: <Ban />,
          destructive: true,
          onSelect: requireLogin(() => { setBlockError(null); setBlockComment(menuComment); }),
        }] : []),
      ] : []}
    />
    <ReportSheet
      isOpen={!!reportComment}
      onClose={() => setReportComment(null)}
      target={{ targetType: "comment", targetId: reportComment?.id ?? "", communityId: reportCommunityId }}
    />
    <ConfirmModal
      isOpen={!!blockComment}
      onClose={() => { if (!blockComment?.authorUsername || !blockActions.pending[blockComment.authorUsername]) setBlockComment(null); }}
      title={`¿Bloquear a ${blockComment?.authorName || blockComment?.authorUsername || "esta cuenta"}?`}
      message="No va a ver tu perfil ni tus publicaciones, no te va a poder escribir y se dejan de seguir. Sus comentarios dejan de aparecerte. No le avisamos."
      confirmText="Bloquear"
      variant="danger"
      isLoading={!!blockComment?.authorUsername && blockActions.pending[blockComment.authorUsername]}
      onConfirm={() => void confirmBlockAuthor()}
    >
      {blockError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">{blockError}</p>}
    </ConfirmModal>

    {/* Fixed bottom comment bar */}
    {fixedInput && (
      <footer className="fixed bottom-0 inset-x-0 z-40 liquid-glass-bar shadow-[0_-12px_40px_rgba(0,0,0,0.8)] overflow-hidden">
        <div className="liquid-glass-specular" />
        <div className="relative z-10 mx-auto w-full max-w-xl px-3.5 pt-2.5 pb-[calc(0.75rem+var(--root-safe-bottom,env(safe-area-inset-bottom,0px)))] sm:px-6 sm:py-3.5">
          {generalError && (
            <p className="mb-2 text-xs font-semibold text-rose-400 pl-1">
              {generalError}
            </p>
          )}
          {user ? (
            <MessageComposer
              value={content}
              onChange={handleContentChange}
              onSubmit={() => submitComment()}
              placeholder="Dejá tu opinión…"
              label="Escribir comentario"
              sendLabel="Enviar comentario"
              sending={isPostingComment}
              maxLength={1000}
              error={policyError}
            />
          ) : (
            <button
              type="button"
              onClick={() => router.push(loginHref())}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#D4FF00]/25 bg-[#D4FF00]/10 px-4 py-3 text-[11px] font-black uppercase tracking-wider text-[#D4FF00] transition-colors hover:bg-[#D4FF00]/20"
            >
              <LogIn className="h-4 w-4" /> Iniciá sesión para comentar
            </button>
          )}
        </div>
      </footer>
    )}
  </>
  );
}
