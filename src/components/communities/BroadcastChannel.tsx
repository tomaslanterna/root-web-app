"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Crown,
  MessageSquare,
  Radio,
  Volume2,
  Loader2,
  SmilePlus,
  Flag,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCommunityChat } from "@/hooks/useCommunities";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";
import { MessageComposer } from "@/components/ui/MessageComposer";
import { loginHref } from "@/lib/loginDestination";
import { ReportSheet } from "@/components/ui/ReportSheet";

const QUICK_REACTION_EMOJIS = ["🔥", "❤️", "⚡", "🙌", "🎧", "🚀", "👏", "🖤"];

interface BroadcastChannelProps {
  communityId: string;
  communityName: string;
  isRRPP: boolean;
  isMember: boolean;
}

export function BroadcastChannel({
  communityId,
  isRRPP,
}: BroadcastChannelProps) {
  const router = useRouter();
  const { user } = useAuth();
  const {
    messages,
    chatMode,
    isLoading,
    isSending,
    isUpdatingMode,
    error,
    loadChat,
    toggleChatMode,
    sendMessage,
    reactToMessage,
  } = useCommunityChat(communityId, user, isRRPP);

  const [inputText, setInputText] = useState("");
  const [pickerOpenMsgId, setPickerOpenMsgId] = useState<string | null>(null);
  // Denunciar un mensaje del canal (en modo chat abierto escribe cualquier miembro): va a POST /v1/reports.
  const [reportMsgId, setReportMsgId] = useState<string | null>(null);
  const chatAreaRef = useRef<HTMLDivElement>(null);
  const isInitialScrollRef = useRef(true);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  // Scroll to bottom inside the chat container without moving the window
  useEffect(() => {
    const area = chatAreaRef.current;
    if (!area) return;
    if (isInitialScrollRef.current) {
      area.scrollTop = area.scrollHeight;
      if (messages.length > 0) {
        isInitialScrollRef.current = false;
      }
    } else {
      area.scrollTo({ top: area.scrollHeight, behavior: "smooth" });
    }
  }, [messages]);

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || isSending) return;

    await sendMessage(trimmed);
    setInputText("");
    // Ensure scroll after sending
    requestAnimationFrame(() => {
      if (chatAreaRef.current) {
        chatAreaRef.current.scrollTo({
          top: chatAreaRef.current.scrollHeight,
          behavior: "smooth",
        });
      }
    });
  };

  const handleReactionClick = (messageId: string, emoji: string) => {
    if (!user) {
      router.push(loginHref());
      return;
    }
    void reactToMessage(messageId, emoji);
  };

  const isInputDisabled = !isRRPP && chatMode === "broadcast_only";

  const getPlaceholder = () => {
    if (isRRPP) {
      return "Enviá un comunicado a la comunidad…";
    }
    return "Escribí un mensaje…";
  };

  // Ocupa todo el alto de la tab: los mensajes scrollean adentro y la caja para escribir queda fija abajo.
  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-4xl flex-1 flex-col px-4 sm:px-6 lg:max-w-none lg:px-0">
        <section
          data-testid="community-chat"
          className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 flex flex-col gap-2.5 border-b border-line py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent/12 text-accent">
                <Radio className="size-[18px]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="m-0 text-[15px] font-semibold text-ink truncate">Canal de difusión</h2>
                  {chatMode === "broadcast_only" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                      <Volume2 className="size-3" aria-hidden="true" /> Solo difusión
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      Chat abierto
                    </span>
                  )}
                </div>
                <p className="m-0 mt-0.5 text-[13px] text-ink-3 truncate">
                  {chatMode === "broadcast_only"
                    ? "Solo el RRPP publica acá"
                    : "Todos los miembros pueden escribir"}
                </p>
              </div>
            </div>

            {/* RRPP Controls: Mode Switch Toggle */}
            {isRRPP && (
              <div className="flex items-center justify-between sm:justify-end gap-2.5 rounded-xl border-0 bg-white/[0.04] px-2.5 py-1 sm:px-3 sm:py-1.5 shrink-0">
                <span className="text-xs font-medium text-ink-2">
                  {chatMode === "broadcast_only" ? "Abrir chat a miembros" : "Chat abierto a miembros"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={chatMode === "open_chat"}
                  disabled={isUpdatingMode}
                  onClick={() =>
                    void toggleChatMode(
                      chatMode === "broadcast_only" ? "open_chat" : "broadcast_only",
                    )
                  }
                  className={cn(
                    "relative inline-flex h-5 w-9 sm:h-6 sm:w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                    chatMode === "open_chat" ? "bg-[#D4FF00]" : "bg-neutral-700",
                    isUpdatingMode && "opacity-60",
                  )}
                >
                  <span className="sr-only">Cambiar modo de canal</span>
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-4 w-4 sm:h-5 sm:w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out",
                      chatMode === "open_chat" ? "translate-x-4 sm:translate-x-5" : "translate-x-0",
                    )}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Messages area */}
          <div
            ref={chatAreaRef}
            className="flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain py-4 space-y-2"
          >
            {isLoading && messages.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-16">
                <Loader2 className="h-7 w-7 animate-spin text-[#D4FF00]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-surface-2 text-ink-3">
                  <MessageSquare className="size-6" aria-hidden="true" />
                </span>
                <p className="m-0 text-[15px] font-semibold text-ink">Todavía no hay mensajes</p>
                <p className="m-0 max-w-xs text-[13px] text-ink-3">
                  {isRRPP
                    ? "Compartí el primer comunicado con tus miembros."
                    : "Cuando el RRPP publique algo, lo vas a ver acá."}
                </p>
              </div>
            ) : (
              messages.map((message) => {
                const senderRoleUpper = message.senderRole?.toUpperCase();
                const isMsgRRPP = senderRoleUpper === "RRPP" || senderRoleUpper === "ADMIN";
                const isMine = user && message.senderId === user.id;

                return (
                  <div
                    key={message.id}
                    className={cn(
                      "flex w-fit min-w-0 max-w-[85%] items-start gap-2",
                      isMine ? "ml-auto flex-row-reverse" : "mr-auto",
                    )}
                  >
                    {!isMine && (
                      <Avatar
                        src={message.senderAvatar}
                        fallback={message.senderName || "U"}
                        username={message.senderUsername}
                        size="sm"
                        className="mt-0.5 size-7 shrink-0"
                      />
                    )}

                    <div className={cn("flex min-w-0 flex-col gap-1", isMine ? "items-end" : "items-start")}>
                      <div
                        className={cn(
                          "min-w-0 break-words rounded-2xl px-4 py-2.5 text-sm",
                          isMine ? "bg-[#D4FF00] font-medium text-black" : "border border-white/10 bg-[#14171F] text-white",
                        )}
                      >
                        {!isMine && (
                          <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold text-[#D4FF00]">{message.senderName}</span>
                            {isMsgRRPP && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#D4FF00]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#D4FF00]">
                                <Crown className="size-2.5" aria-hidden="true" /> RRPP
                              </span>
                            )}
                            {/* Denunciar (en modo chat abierto escribe cualquier miembro): va a POST /v1/reports. */}
                            <button
                              type="button"
                              aria-label={`Denunciar mensaje de ${message.senderName || "este usuario"}`}
                              onClick={() => (user ? setReportMsgId(message.id) : router.push(loginHref()))}
                              className="-my-1.5 -mr-2 ml-auto flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
                            >
                              <Flag className="size-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        <p className="m-0 whitespace-pre-wrap leading-relaxed">{message.content}</p>
                        <span className={cn("mt-1 block text-right text-[11px] tabular-nums", isMine ? "text-black/55" : "text-ink-3")}>
                          {new Date(message.timestamp).toLocaleTimeString("es-AR", {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })}
                        </span>
                      </div>

                      {/* Emoji Reactions for RRPP messages (sin línea divisoria) */}
                      {isMsgRRPP && message.reactions && message.reactions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {message.reactions.map((reaction) => {
                            const hasReacted = Boolean(
                              user && reaction.users.includes(user.id),
                            );

                            return (
                              <button
                                key={reaction.emoji}
                                type="button"
                                onClick={() =>
                                  handleReactionClick(message.id, reaction.emoji)
                                }
                                className={cn(
                                  "group/reaction inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold transition-all select-none active:scale-95 cursor-pointer",
                                  hasReacted
                                    ? "border-0 bg-[#D4FF00]/20 text-[#D4FF00] shadow-[0_0_12px_rgba(212,255,0,0.2)]"
                                    : "border-0 bg-white/5 text-neutral-300 hover:bg-white/10 shadow-sm",
                                )}
                                title={
                                  hasReacted
                                    ? "Quitar reacción"
                                    : `Reaccionar con ${reaction.emoji}`
                                }
                              >
                                <span className="text-xs transition-transform group-hover/reaction:scale-110">
                                  {reaction.emoji}
                                </span>
                                <span className="num-display text-[11px]">
                                  {reaction.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Botón de reaccionar flotando al lado del mensaje (estilo Instagram) */}
                    {isMsgRRPP && (
                      <div className="relative self-center shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerOpenMsgId(
                              pickerOpenMsgId === message.id ? null : message.id,
                            )
                          }
                          className={cn(
                            "flex h-7 w-7 items-center justify-center rounded-full transition-all active:scale-90 cursor-pointer",
                            pickerOpenMsgId === message.id
                              ? "bg-[#D4FF00]/20 text-[#D4FF00] shadow-sm"
                              : "bg-white/[0.04] text-neutral-500 hover:bg-white/10 hover:text-white",
                          )}
                          title="Reaccionar al comunicado del RRPP"
                          aria-label="Reaccionar"
                        >
                          <SmilePlus className="h-3.5 w-3.5" />
                        </button>

                        {/* Floating Emoji Picker Popover */}
                        {pickerOpenMsgId === message.id && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setPickerOpenMsgId(null)}
                            />
                            <div
                              className={cn(
                                "absolute bottom-full mb-1.5 z-40 flex items-center gap-1 rounded-full border border-white/10 bg-[#16171D] p-1 shadow-2xl backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150",
                                isMine ? "left-0" : "right-0 sm:left-1/2 sm:-translate-x-1/2",
                              )}
                            >
                              {QUICK_REACTION_EMOJIS.map((emoji) => {
                                const hasReacted = Boolean(
                                  user &&
                                    message.reactions
                                      ?.find((r) => r.emoji === emoji)
                                      ?.users.includes(user.id),
                                );

                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      handleReactionClick(message.id, emoji);
                                      setPickerOpenMsgId(null);
                                    }}
                                    className={cn(
                                      "flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform hover:scale-125 active:scale-110 cursor-pointer",
                                      hasReacted &&
                                        "bg-[#D4FF00]/20 ring-1 ring-[#D4FF00]/40",
                                    )}
                                    title={emoji}
                                  >
                                    {emoji}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Caja para escribir: al pie de la tab, siempre visible */}
      <footer
        data-testid="community-chat-footer"
        className="relative z-10 w-full shrink-0 border-t border-line bg-bg"
      >
        <div className="mx-auto w-full min-w-0 max-w-4xl px-3 pt-3 pb-[calc(0.75rem+var(--root-safe-bottom,env(safe-area-inset-bottom,0px)))] sm:px-6 lg:max-w-none lg:px-4">
          {error && (
            <p className="mb-2 text-xs font-bold text-red-400" role="alert">
              {error}
            </p>
          )}

          {/* La misma caja que en todos los chats; en solo difusión queda deshabilitada y el placeholder avisa por qué. */}
          <MessageComposer
            value={isInputDisabled ? "" : inputText}
            onChange={setInputText}
            onSubmit={() => void handleSend()}
            placeholder={isInputDisabled ? "Solo el RRPP puede escribir acá" : getPlaceholder()}
            label="Escribir mensaje en el canal"
            sendLabel="Enviar mensaje"
            sending={isSending}
            disabled={isInputDisabled}
            maxLength={1000}
          />
        </div>
      </footer>

      <ReportSheet
        isOpen={reportMsgId !== null}
        onClose={() => setReportMsgId(null)}
        target={{ targetType: "message", targetId: reportMsgId ?? "" }}
        title="Denunciar mensaje"
      />
    </div>
  );
}
