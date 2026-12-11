"use client";

import { Avatar } from "@/components/ui/Avatar";
import { MessageComposer } from "@/components/ui/MessageComposer";
import { Ban, Check, CheckCheck, ChevronLeft, Clock3, Flag, MoreHorizontal, Pin, Trophy, UserRound } from "lucide-react";
import { TemporalTag, formatTempCrewEventDate } from "@/components/match/TempCrewCards";
import Link from "next/link";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useChat, useVisibleMessageReceipts, type ChatMessage } from "@/hooks/useChat";
import { useChatInfo } from "@/hooks/useChatDirectory";
import { resolveDeepLinkPath } from "@/lib/deepLinks";
import { ChatConversationSkeleton, ChatMessagesSkeleton } from "@/components/chat/ChatSkeletons";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { ActionSheet } from "@/components/ui/ActionSheet";
import { ReportSheet } from "@/components/ui/ReportSheet";
import { ConfirmModal } from "@/components/ui/Modal";
import { useBlockActions } from "@/hooks/useBlocks";
import type { ReportTarget } from "@/types/moderation";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { useKeyboardFrame } from "@/hooks/useKeyboardInset";
import { useBackNavigation } from "@/hooks/useBackNavigation";

/** Mantener presionado un mensaje ajeno este tiempo abre "Denunciar mensaje". */
const LONG_PRESS_MS = 500;
const LONG_PRESS_TOLERANCE_PX = 10;

export function ChatConversation({ chatId }: { chatId: string }) {
  const router = useRouter();

  const { user: currentUser } = useAuth();
  const { chatInfo, isLoadingInfo } = useChatInfo(chatId);

  const [message, setMessage] = useState("");
  const chatAreaRef = useRef<HTMLDivElement>(null);
  const hasScrolledToBottomRef = useRef(false);
  const nearBottomRef = useRef(true);
  // Cuánto falta para llegar al último mensaje. Al abrir o cerrar el teclado se mantiene (como WhatsApp):
  // lo último que estabas viendo sube con la caja de texto en vez de quedar tapado.
  const distanceFromBottomRef = useRef(0);
  const keyboard = useKeyboardFrame();
  // Volver regresa a donde estabas (Mensajes o Crews); solo si se entró directo (un aviso) va a Mensajes.
  const goBack = useBackNavigation("/chat");
  const previousLastIdRef = useRef<string | undefined>(undefined);

  const { messages, isLoading: isLoadingChat, sendMessage, retryMessage, hasMore, loadMore, isLoadingMore, error, refreshMessages, isBlocked } = useChat(chatId, currentUser?.id);
  const blockActions = useBlockActions();
  const [showActions, setShowActions] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ target: ReportTarget; title: string } | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  // Bloqueaste desde este chat: la caja de texto se reemplaza sin esperar a que falle un envío.
  const [blockedHereChat, setBlockedHereChat] = useState<string>();
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  // Si el mantener presionado abrió la denuncia, el clic que sigue al soltar no abre el link del mensaje.
  const longPressFired = useRef(false);
  const cancelLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current.timer);
    longPress.current = null;
  };
  useEffect(() => cancelLongPress, []);
  const reportMessage = (messageId: string) => {
    cancelLongPress();
    setReportTarget({ target: { targetType: "message", targetId: messageId }, title: "Denunciar mensaje" });
  };
  useVisibleMessageReceipts(chatId, messages, currentUser?.id, chatAreaRef, !isLoadingInfo);

  useEffect(() => {
    hasScrolledToBottomRef.current = false;
    nearBottomRef.current = true;
    previousLastIdRef.current = undefined;
  }, [chatId]);

  useEffect(() => {
    if (isLoadingInfo || isLoadingChat || messages.length === 0) return;
    const lastId = messages[messages.length - 1]?.id;
    const shouldScroll = !hasScrolledToBottomRef.current || (nearBottomRef.current && previousLastIdRef.current !== lastId);
    previousLastIdRef.current = lastId;
    if (!shouldScroll) return;

    const animationFrame = requestAnimationFrame(() => {
      const chatArea = chatAreaRef.current;
      if (!chatArea) return;

      chatArea.scrollTop = chatArea.scrollHeight;
      hasScrolledToBottomRef.current = true;
    });

    return () => cancelAnimationFrame(animationFrame);
  }, [isLoadingInfo, isLoadingChat, messages]);

  useEffect(() => {
    const area = chatAreaRef.current;
    if (isLoadingInfo || !area || typeof ResizeObserver === "undefined") return;
    let lastHeight = area.clientHeight;
    const observer = new ResizeObserver(() => {
      if (area.clientHeight === lastHeight) return;
      lastHeight = area.clientHeight;
      area.scrollTop = area.scrollHeight - area.clientHeight - distanceFromBottomRef.current;
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [isLoadingInfo, chatInfo]);

  const loadOlderMessages = async () => {
    const area = chatAreaRef.current;
    if (!area) return;
    const height = area.scrollHeight;
    const top = area.scrollTop;
    await loadMore();
    requestAnimationFrame(() => { area.scrollTop = top + area.scrollHeight - height; });
  };

  if (isLoadingInfo) {
    return <ChatConversationSkeleton />;
  }

  if (!chatInfo) {
    return <div className="p-6 text-center text-neutral-400 font-bold uppercase">Chat no encontrado</div>;
  }

  const otherUser = chatInfo.participants?.find((participant) => participant.id !== currentUser?.id) || chatInfo.participants?.[0];
  // Crew temporal: muestra su nombre, la etiqueta y el evento fijado arriba.
  const isTempCrew = chatInfo.type === "CREWS" && chatInfo.crew_type === "temporary";
  const tempEventBanner = chatInfo.event_image?.trim();

  const isDirect = chatInfo.type === "DIRECT" && !!otherUser && otherUser.id !== currentUser?.id;
  const otherUsername = otherUser?.username;
  const crewInfoHref = chatInfo.type === "CREWS" && chatInfo.squad_id ? `/crews/${chatInfo.squad_id}` : null;
  const composerBlocked = isBlocked || blockedHereChat === chatId;

  const handleBlock = async () => {
    if (!otherUsername) return;
    setBlockError(null);
    try {
      await blockActions.block(otherUsername);
      setConfirmBlock(false);
      setBlockedHereChat(chatId);
    } catch {
      setBlockError("No pudimos bloquear la cuenta. Intentá nuevamente.");
    }
  };

  const handleSend = async () => {
    if (!message.trim() || !currentUser) return;
    try {
      const content = message;
      setMessage("");
      await sendMessage(content, "text", currentUser.id);
    } catch (err) {
      console.error(err);
    }
  };

  const formatTime = (dateStr: string) => {
    if (!dateStr) return "";
    return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' }).format(new Date(dateStr));
  };

  return (
    // data-fixed-screen: la pantalla no rebota en iOS aunque no haya mensajes (ver globals.css).
    // Con el teclado abierto (iOS) la pantalla ocupa solo lo que queda visible: el encabezado no se va
    // para arriba y la caja de texto queda pegada al teclado (useKeyboardFrame).
    <div
      data-fixed-screen
      className={`flex flex-col h-[100dvh] bg-[#0B0D10] text-white${keyboard ? " max-md:fixed max-md:inset-x-0 max-md:z-50" : ""}`}
      style={keyboard ? { top: keyboard.top, height: keyboard.height } : undefined}
    >
      <header className="px-4 pb-3 pt-safe-header border-b border-white/10 flex items-center gap-3 glass-header-obsidian sticky top-0 z-40 shrink-0">
        <SwipeBack onBack={goBack} />
        <button type="button" onClick={goBack} aria-label="Volver" className="p-1 rounded-full hover:bg-white/10 text-white transition-colors md:hidden">
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        {/* En una crew, tocar la foto o el nombre abre la crew (integrantes, ranking), como la info de un grupo de WhatsApp. */}
        {crewInfoHref ? (
          <Link
            href={crewInfoHref}
            aria-label={`Ver la crew ${chatInfo.name || ""}`.trim()}
            className="min-w-0 flex-1 flex items-center gap-3 -my-1 py-1 -mx-1 px-1 rounded-xl hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:outline-[#D4FF00]"
          >
          {isTempCrew ? (
            <span
              aria-hidden="true"
              className="size-10 shrink-0 rounded-xl bg-surface-2 bg-cover bg-center border border-white/10"
              style={tempEventBanner ? { backgroundImage: `url(${tempEventBanner})` } : undefined}
            />
          ) : (
            <Avatar src={otherUser?.avatarUrl} fallback={otherUser?.name || "U"} username={crewInfoHref ? undefined : otherUser?.username} size="sm" className="ring-2 ring-[#D4FF00]/40" />
          )}
          <div className="min-w-0 flex-1">
            {isTempCrew ? (
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-[15px] font-bold truncate">{chatInfo.name || "Crew temporal"}</span>
                  <TemporalTag />
                </span>
                <span className="flex items-baseline gap-1 text-xs text-neutral-400">
                  <span className="font-semibold text-neutral-300 tabular-nums">{chatInfo.participants?.length ?? 0}</span>
                  <span>integrantes</span>
                </span>
              </div>
            ) : (
            <p className="text-xs font-black uppercase tracking-wider text-white truncate">
              {chatInfo.type === "CREWS" ? (
                <span className="inline-flex items-baseline gap-2">
                  <span>Crew</span>
                  <span aria-hidden="true" className="text-neutral-500">·</span>
                  <span className="inline-flex items-baseline gap-1.5">
                    <span className="num-display text-xs text-[#D4FF00] pr-px">{chatInfo.participants?.length ?? 0}</span>
                    <span className="tech-label text-[9px] text-neutral-400">integrantes</span>
                  </span>
                </span>
              ) : (
                <>
                  {otherUser?.name}
                  {otherUser?.isKycVerified && <VerifiedBadge className="ml-1" />}
                </>
              )}
            </p>
            )}
          </div>
          </Link>
        ) : (
          <>
          {isTempCrew ? (
            <span
              aria-hidden="true"
              className="size-10 shrink-0 rounded-xl bg-surface-2 bg-cover bg-center border border-white/10"
              style={tempEventBanner ? { backgroundImage: `url(${tempEventBanner})` } : undefined}
            />
          ) : (
            <Avatar src={otherUser?.avatarUrl} fallback={otherUser?.name || "U"} username={crewInfoHref ? undefined : otherUser?.username} size="sm" className="ring-2 ring-[#D4FF00]/40" />
          )}
          <div className="min-w-0 flex-1">
            {isTempCrew ? (
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-[15px] font-bold truncate">{chatInfo.name || "Crew temporal"}</span>
                  <TemporalTag />
                </span>
                <span className="flex items-baseline gap-1 text-xs text-neutral-400">
                  <span className="font-semibold text-neutral-300 tabular-nums">{chatInfo.participants?.length ?? 0}</span>
                  <span>integrantes</span>
                </span>
              </div>
            ) : (
            <p className="text-xs font-black uppercase tracking-wider text-white truncate">
              {chatInfo.type === "CREWS" ? (
                <span className="inline-flex items-baseline gap-2">
                  <span>Crew</span>
                  <span aria-hidden="true" className="text-neutral-500">·</span>
                  <span className="inline-flex items-baseline gap-1.5">
                    <span className="num-display text-xs text-[#D4FF00] pr-px">{chatInfo.participants?.length ?? 0}</span>
                    <span className="tech-label text-[9px] text-neutral-400">integrantes</span>
                  </span>
                </span>
              ) : (
                <>
                  {otherUser?.name}
                  {otherUser?.isKycVerified && <VerifiedBadge className="ml-1" />}
                </>
              )}
            </p>
            )}
          </div>
          </>
        )}
        {/* Acceso visible al ranking (antes solo una flecha): la crew y sus pasos en un toque. */}
        {crewInfoHref && (
          <Link
            href={crewInfoHref}
            className="h-8 shrink-0 px-2.5 rounded-full bg-white/[0.06] border border-white/10 flex items-center gap-1 text-xs font-semibold text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#D4FF00]"
          >
            <Trophy className="size-3.5 text-[#D4FF00]" aria-hidden="true" /> Ranking
          </Link>
        )}
        {chatInfo.event_id && !isTempCrew && <Link href={`/events/${chatInfo.event_id}`} className="shrink-0 tech-label text-[10px] text-[#D4FF00]">Ver evento</Link>}
        {isDirect && (
          <button
            type="button"
            onClick={() => setShowActions(true)}
            aria-label="Más opciones"
            aria-haspopup="menu"
            className="size-10 shrink-0 rounded-full flex items-center justify-center text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#D4FF00]"
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </button>
        )}
      </header>

      {isTempCrew && chatInfo.event_id && (
        <Link
          href={`/events/${chatInfo.event_id}`}
          className="mx-4 mt-2.5 shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[#14171F] border border-[#D4FF00]/25 text-white hover:bg-white/[0.06] transition-colors"
        >
          <Pin className="size-4 text-[#D4FF00] shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0 text-[13px] truncate">
            <b>{chatInfo.event_title || "Evento"}</b>
            {chatInfo.event_date && ` · ${formatTempCrewEventDate(chatInfo.event_date, true)}`}
            {chatInfo.event_location && ` · ${chatInfo.event_location}`}
          </span>
          <span className="text-[13px] font-semibold text-[#D4FF00] shrink-0">Ver</span>
        </Link>
      )}

      {/* Chat Area */}
      <div ref={chatAreaRef} onScroll={() => {
        const area = chatAreaRef.current;
        if (!area) return;
        const distance = Math.max(0, area.scrollHeight - area.scrollTop - area.clientHeight);
        distanceFromBottomRef.current = distance;
        nearBottomRef.current = distance < 100;
      }} className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {hasMore && <button onClick={() => void loadOlderMessages().catch(() => undefined)} disabled={isLoadingMore} className="mb-4 w-full text-xs text-neutral-400">{isLoadingMore ? "Cargando…" : "Cargar mensajes anteriores"}</button>}
        {error && <button onClick={() => void refreshMessages().catch(() => undefined)} className="mb-3 text-xs text-red-300">{error}</button>}
        {isLoadingChat && messages.length === 0 ? (
           <ChatMessagesSkeleton />
        ) : messages.length === 0 ? (
           <p className="text-center text-xs text-neutral-500 py-10 font-bold uppercase tracking-wider">No hay mensajes aún.</p>
        ) : (
          messages.map((msg: ChatMessage, index) => {
            const isMe = msg.sender_id === currentUser?.id;
            const previousMessage = messages[index - 1];
            const nextMessage = messages[index + 1];
            const hasPreviousFromSameSender = previousMessage?.sender_id === msg.sender_id;
            const hasNextFromSameSender = nextMessage?.sender_id === msg.sender_id;
            const spacingClass = index === 0 ? "" : hasPreviousFromSameSender ? "mt-1" : "mt-4";
            const deliveryStatus = msg.status ?? "sent";
            const deliveryLabel = { sending: "Enviando", sent: "Enviado", delivered: "Entregado", read: "Leído", failed: "No enviado" }[deliveryStatus];
            const bubbleShapeClass = isMe
              ? hasPreviousFromSameSender && hasNextFromSameSender
                ? "rounded-r-sm"
                : hasPreviousFromSameSender
                  ? "rounded-tr-sm"
                  : "rounded-br-sm"
              : hasPreviousFromSameSender && hasNextFromSameSender
                ? "rounded-l-sm"
                : hasPreviousFromSameSender
                  ? "rounded-tl-sm"
                  : "rounded-bl-sm";

            // Avisos del sistema (alguien entró, se creó la crew): centrados, sin globo.
            if (msg.type === "system") {
              return (
                <p key={msg.id} data-message-id={msg.id} className={`${spacingClass || "mt-0"} mx-auto max-w-[85%] w-fit px-3 py-1.5 rounded-full bg-[#14171F] border border-white/10 text-center text-xs text-neutral-400`}>
                  {msg.content}
                </p>
              );
            }

            // Mensaje ajeno: mantener presionado (táctil) o clic derecho abre "Denunciar mensaje".
            const reportGestures = isMe ? {} : {
              onContextMenu: (event: React.MouseEvent) => { event.preventDefault(); reportMessage(msg.id); },
              onPointerDown: (event: React.PointerEvent) => {
                if (event.pointerType === "mouse") return;
                cancelLongPress();
                longPressFired.current = false;
                longPress.current = {
                  timer: setTimeout(() => { longPressFired.current = true; reportMessage(msg.id); }, LONG_PRESS_MS),
                  x: event.clientX, y: event.clientY,
                };
              },
              onPointerMove: (event: React.PointerEvent) => {
                const press = longPress.current;
                if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_TOLERANCE_PX) cancelLongPress();
              },
              onPointerUp: cancelLongPress,
              onPointerCancel: cancelLongPress,
              onPointerLeave: cancelLongPress,
              onClickCapture: (event: React.MouseEvent) => {
                if (!longPressFired.current) return;
                longPressFired.current = false;
                event.preventDefault();
                event.stopPropagation();
              },
            };

            return (
              <div
                key={msg.id}
                data-message-id={msg.id}
                className={`flex flex-col max-w-[85%] ${spacingClass} ${isMe ? "ml-auto items-end" : "mr-auto items-start"}`}
              >
                <div
                  {...reportGestures}
                  className={`px-4 py-2.5 rounded-2xl text-sm ${isMe ? "" : "select-none [-webkit-touch-callout:none]"} ${
                    isMe
                      ? "bg-[#D4FF00] text-black font-medium"
                      : "bg-[#14171F] text-white border border-white/10"
                  } ${bubbleShapeClass}`}
                >
                  {!isMe && chatInfo.type === "CREWS" && !hasPreviousFromSameSender && (
                    <p className="mb-1 text-[10px] font-bold text-[#D4FF00]">{chatInfo.participants?.find((p) => p.id === msg.sender_id)?.name || "Integrante"}</p>
                  )}
                  <span className="whitespace-pre-wrap break-words">
                    {msg.content.split(/((?:https?:\/\/|root:\/\/)[^\s]+)/gi).map((part, idx) => {
                      if (/^(?:https?:\/\/|root:\/\/)/i.test(part)) {
                        const internalRoute = resolveDeepLinkPath(part);
                        return (
                          <a
                            key={idx}
                            href={part}
                            onClick={(e) => {
                              if (internalRoute) {
                                e.preventDefault();
                                router.push(internalRoute);
                              }
                            }}
                            className={`underline font-bold break-all ${
                              isMe ? "text-black decoration-black/70" : "text-[#D4FF00] decoration-[#D4FF00]/70"
                            }`}
                          >
                            {part}
                          </a>
                        );
                      }
                      return <React.Fragment key={idx}>{part}</React.Fragment>;
                    })}
                  </span>
                </div>
                {msg.status === "failed" && !composerBlocked && <button onClick={() => void retryMessage(msg.id).catch(() => undefined)} className="mt-1 text-[10px] text-red-300">No se envió. Reintentar</button>}
                {!hasNextFromSameSender && (
                  <span className="flex items-center gap-1 tech-mono text-[9px] text-neutral-500 mt-1 mx-1">
                    {formatTime(msg.timestamp)}
                    {isMe && (
                      <span
                        aria-label={deliveryLabel}
                        title={deliveryLabel}
                        className={deliveryStatus === "read" ? "text-[#D4FF00]" : "text-neutral-500"}
                      >
                        {deliveryStatus === "sending" ? (
                          <Clock3 className="h-3 w-3 animate-pulse" aria-hidden="true" />
                        ) : deliveryStatus === "sent" || deliveryStatus === "failed" ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                    )}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Input Area */}
      {/* Barra de escribir como la de WhatsApp: fondo oscuro sin línea arriba; con el teclado abierto no deja el
          espacio de la barra de inicio de iOS (lo tapa el teclado). */}
      <div className={`shrink-0 px-2 pt-2 bg-[#0B0D10] md:px-4 md:pt-3 ${keyboard ? "pb-2" : "pb-[calc(0.5rem+var(--root-safe-bottom))] md:pb-[calc(0.75rem+var(--root-safe-bottom))]"}`}>
        {composerBlocked ? (
          <p role="status" className="m-0 py-3 text-center text-sm text-neutral-400">
            No podés enviar mensajes a esta cuenta.
          </p>
        ) : (
        <MessageComposer
          value={message}
          onChange={setMessage}
          onSubmit={() => void handleSend()}
          placeholder="Escribí un mensaje…"
          label="Escribir mensaje"
          sendLabel="Enviar mensaje"
          maxLength={4000}
          variant="chat"
        />
        )}
      </div>

      {isDirect && otherUser && (
        <ActionSheet
          isOpen={showActions}
          onClose={() => setShowActions(false)}
          title={otherUser.name}
          actions={[
            ...(otherUsername
              ? [{ id: "profile", label: "Ver perfil", icon: <UserRound />, onSelect: () => router.push(`/profile/${encodeURIComponent(otherUsername)}`) }]
              : []),
            {
              id: "report",
              label: "Denunciar",
              icon: <Flag />,
              destructive: true,
              onSelect: () => setReportTarget({ target: { targetType: "user", targetId: otherUser.id }, title: "Denunciar cuenta" }),
            },
            ...(otherUsername && blockedHereChat !== chatId
              ? [{ id: "block", label: "Bloquear", icon: <Ban />, destructive: true, onSelect: () => { setBlockError(null); setConfirmBlock(true); } }]
              : []),
          ]}
        />
      )}
      <ReportSheet
        isOpen={!!reportTarget}
        onClose={() => setReportTarget(null)}
        target={reportTarget?.target ?? { targetType: "message", targetId: "" }}
        title={reportTarget?.title}
      />
      <ConfirmModal
        isOpen={confirmBlock}
        onClose={() => { if (!otherUsername || !blockActions.pending[otherUsername]) setConfirmBlock(false); }}
        title={`¿Bloquear a ${otherUser?.name || "esta cuenta"}?`}
        message="No va a ver tu perfil ni tus publicaciones, no te va a poder escribir y se dejan de seguir. No le avisamos. Lo podés desbloquear cuando quieras desde Configuración."
        confirmText="Bloquear"
        variant="danger"
        isLoading={!!otherUsername && blockActions.pending[otherUsername]}
        onConfirm={() => void handleBlock()}
      >
        {blockError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">{blockError}</p>}
      </ConfirmModal>
    </div>
  );
}
