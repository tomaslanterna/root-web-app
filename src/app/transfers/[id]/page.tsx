"use client";

import { useState, useEffect, useRef, use } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronLeft, Clock, RotateCcw, ShieldCheck } from "lucide-react";
import { MessageComposer } from "@/components/ui/MessageComposer";
import { Avatar } from "@/components/ui/Avatar";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { TransferDealSkeleton } from "@/components/transfers/TransferSkeletons";
import { ChatMessagesSkeleton } from "@/components/chat/ChatSkeletons";
import { cn } from "@/lib/utils";
import { useTransfer } from "@/hooks/useTransfers";
import { TransferBuyPanel } from "@/components/transfers/TransferBuyPanel";
import { TransferAfterPayPanel } from "@/components/transfers/TransferAfterPayPanel";
import { systemMessageCard, type CardTone } from "@/lib/transferAfterPay";
import { buyPhase, parseCheckoutReturn } from "@/lib/transferBuy";
import { formatMoney, reservationSecondsLeft, transferBreakdown, transferRole } from "@/lib/transfers";
import { useAuth } from "@/context/AuthContext";
import { useChat, useVisibleMessageReceipts } from "@/hooks/useChat";

export default function TransferDealRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = useAuth();
  const goBack = useBackNavigation("/transfers");

  const resolvedParams = use(params);
  const transferId = resolvedParams.id;

  // Mientras espera el pago, `useTransfer` vuelve a consultar cada 4 s y al volver a la app.
  const transferState = useTransfer(transferId);
  const { transfer, refresh: refreshTransfer } = transferState;
  const isLoadingDeal = transferState.isLoading && !transfer;
  // Vuelta del checkout (`?status=success|pending|failure`): solo elige qué mostrar mientras llega el webhook. Se lee
  // una vez y se saca de la URL.
  const searchParams = useSearchParams();
  const [checkoutReturn] = useState(() => parseCheckoutReturn(searchParams.get("status")));
  useEffect(() => {
    if (searchParams.get("status") === null) return;
    window.history.replaceState(null, "", `/transfers/${transferId}`);
  }, [searchParams, transferId]);

  const [message, setMessage] = useState("");
  const chatAreaRef = useRef<HTMLDivElement>(null);

  // 2. Recibir actualizaciones por la conexión WebSocket compartida.
  const { messages, isLoading: isLoadingChat, sendMessage } = useChat(transfer?.chat_id ?? undefined);
  useVisibleMessageReceipts(transfer?.chat_id ?? "", messages, user?.id, chatAreaRef, !isLoadingDeal);

  // 3. Un mensaje de sistema nuevo en el chat (pagada, entregada…) avisa que cambió el estado: se vuelve a pedir.
  const lastSystemId = [...messages].reverse().find((m) => m.type === "system")?.id;
  useEffect(() => {
    if (lastSystemId) refreshTransfer();
  }, [lastSystemId, refreshTransfer]);

  const formatTime = (dateStr?: string) => {
    if (!dateStr) return "";
    return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' }).format(new Date(dateStr));
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    return new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(dateStr));
  };

  const handleSend = async () => {
    if (!message.trim() || !user) return;
    try {
      await sendMessage(message, "text", user.id);
      setMessage(""); // Limpiar input
    } catch (e) {
      console.error("Failed to send", e);
    }
  };

  if (isLoadingDeal) {
    return <TransferDealSkeleton />;
  }

  if (!transfer) {
    return (
      <div className="min-h-[100dvh] bg-bg text-ink-2 p-8 flex items-center justify-center text-center text-sm">
        Transferencia no encontrada o no autorizada.
      </div>
    );
  }

  const role = transferRole(transfer, user?.id);
  const isSeller = role === "seller";
  const buying = buyPhase({
    status: transfer.status,
    role,
    secondsLeft: reservationSecondsLeft(transfer.reserved_until),
    checkoutReturn,
  });
  const breakdown = transferBreakdown(transfer);
  const counterpartyName = isSeller ? "Comprador" : (transfer.seller?.name || "Vendedor");
  const counterpartyAvatar = isSeller ? undefined : transfer.seller?.avatar_url || undefined;
  const eventWhen = [formatDate(transfer.event_date), formatTime(transfer.event_date)].filter(Boolean).join(" · ");
  const canWrite =
    role !== "viewer" &&
    transfer.status !== "AVAILABLE" &&
    !["COMPLETED", "REFUNDED", "CHARGEBACK", "CANCELLED"].includes(transfer.status);

  return (
    <div data-fixed-screen className="flex flex-col h-[100dvh] bg-bg text-ink">
      {/* Mismo encabezado que el resto de Transfers (listado, vender, cobros). */}
      <header className="shrink-0 sticky top-0 z-40 bg-bg border-b border-line">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <SwipeBack onBack={goBack} />
            <button
              type="button"
              onClick={goBack}
              aria-label="Volver"
              className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ChevronLeft className="size-[22px]" aria-hidden="true" />
            </button>
            <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">
              {role === "viewer" ? "Entrada" : "Transferencia"}
            </h1>
          </div>

          {/* Resumen: evento, fecha y lo que se paga (o se recibe). */}
          <div className="rounded-card bg-surface border border-line p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="m-0 text-[15px] font-bold leading-tight text-ink truncate">
                {transfer.event_name || transfer.ticket_tier_name || "Entrada"}
              </h2>
              {eventWhen && <p className="m-0 mt-1 text-xs text-ink-3">{eventWhen}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="m-0 text-[11px] font-semibold text-ink-3">{isSeller ? "Recibís" : "Total"}</p>
              <p className="m-0 num-display text-base text-accent">
                {formatMoney(isSeller ? breakdown.price : breakdown.total, breakdown.currency)}
              </p>
            </div>
          </div>

          {/* Contraparte */}
          <div className="flex items-center gap-2 text-xs text-ink-3">
            <span>{role === "viewer" ? "Vende" : "Con"}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface border border-line py-1 pl-1 pr-3">
              <Avatar src={counterpartyAvatar} fallback={counterpartyName} size="sm" className="!size-6" />
              <span className="text-xs font-semibold text-ink">{counterpartyName}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Chat */}
      <div ref={chatAreaRef} className="flex-1 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-2xl mx-auto px-4 py-4 flex flex-col gap-4">
          <div className="text-center">
            <Link href="/transfers/help" className="text-xs text-ink-3 underline underline-offset-4 hover:text-ink">
              Cómo funcionan las transferencias
            </Link>
          </div>

          {/* Antes del pago (W4) y después (W5): el pago confirmado ya lo cuenta el panel de después. */}
          {buying && buying !== "paid" && (
            <TransferBuyPanel transfer={transfer} role={role} actions={transferState} checkoutReturn={checkoutReturn} />
          )}
          <TransferAfterPayPanel transfer={transfer} role={role} actions={transferState} />

          {role === "viewer" ? null : transfer.status === "AVAILABLE" ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
              <div className="size-12 rounded-full bg-surface border border-line flex items-center justify-center text-ink-3">
                <ShieldCheck className="size-6" aria-hidden="true" />
              </div>
              <p className="m-0 mt-1 text-[15px] font-semibold text-ink">Esperando a quien compre</p>
              <p className="m-0 px-6 text-sm text-ink-2 leading-snug">
                Tu entrada está publicada en Transfers. Cuando alguien la reserve, se abre este chat para coordinar la entrega.
              </p>
            </div>
          ) : isLoadingChat && messages.length === 0 ? (
            <ChatMessagesSkeleton />
          ) : (
            messages.map((msg) => {
              if (msg.type === "system") {
                const card = systemMessageCard(msg.content, role);
                const style = CARD_STYLES[card.tone];
                const CardIcon = style.icon;
                return (
                  <div
                    key={msg.id}
                    data-message-id={msg.id}
                    className={cn("my-2 rounded-card border p-4 flex flex-col items-center gap-2 text-center animate-fade-in", style.box)}
                  >
                    <div className={cn("size-10 rounded-full flex items-center justify-center bg-bg/40", style.text)}>
                      <CardIcon className="size-5" aria-hidden="true" />
                    </div>
                    <h3 className={cn("m-0 font-bold text-sm", style.text)}>{card.title}</h3>
                    <p className="m-0 text-[13px] text-ink-2 leading-snug">{card.body}</p>
                  </div>
                );
              }

              const isMe = msg.sender_id === user?.id;
              return (
                <div key={msg.id} data-message-id={msg.id} className={cn("flex w-full", isMe ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-4 py-2.5",
                      isMe ? "bg-accent text-on-accent rounded-br-md" : "bg-surface border border-line text-ink rounded-bl-md",
                    )}
                  >
                    <p className="m-0 text-sm leading-snug whitespace-pre-wrap break-words">{msg.content}</p>
                    <span className={cn("mt-1 block text-right text-[10px] tabular-nums", isMe ? "text-on-accent/60" : "text-ink-3")}>
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Escribir en el chat (no con la transferencia cerrada ni antes de que alguien la reserve). */}
      {canWrite && (
        <div className="shrink-0 bg-bg border-t border-line">
          <div className="w-full max-w-2xl mx-auto px-2 pt-2 pb-[calc(0.5rem+var(--root-safe-bottom))] md:px-4 md:pt-3">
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
          </div>
        </div>
      )}
    </div>
  );
}

// Tarjetas de los mensajes del sistema (pagada, entregada, reclamo…) con los colores de la app. No hay token de
// advertencia: queda el ámbar, como en el resto de Transfers.
const CARD_STYLES: Record<CardTone, { box: string; text: string; icon: typeof CheckCircle2 }> = {
  info: { box: "border-line bg-surface", text: "text-ink", icon: Clock },
  success: { box: "border-accent/30 bg-accent/10", text: "text-accent", icon: CheckCircle2 },
  warning: { box: "border-amber-400/30 bg-amber-400/10", text: "text-amber-300", icon: AlertTriangle },
  danger: { box: "border-danger/30 bg-danger/10", text: "text-danger", icon: AlertTriangle },
  muted: { box: "border-line bg-surface-2", text: "text-ink-3", icon: RotateCcw },
};
