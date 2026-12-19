"use client";

import { useState, useEffect, useRef, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronLeft, Clock, RotateCcw, ShieldCheck } from "lucide-react";
import { MessageComposer } from "@/components/ui/MessageComposer";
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
  const router = useRouter();
  const { user } = useAuth();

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
    return <div className="p-8 text-center text-white">Transferencia no encontrada o no autorizada.</div>;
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
  const counterpartyAvatar = isSeller ? null : transfer.seller?.avatar_url;

  return (
    <div className="flex flex-col h-[100dvh] bg-[#0B0D10] text-white">
      {/* Header */}
      <header className="shrink-0 sticky top-0 z-40 bg-[#0B0D10] border-b border-white/10 pt-safe-header pb-3">
        <div className="px-4 py-3 flex items-center justify-between">
          <SwipeBack />
          <button onClick={() => router.back()} className="p-2 -ml-2 rounded-full hover:bg-white/10 active:scale-95 transition-all">
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-1.5 text-[#D4FF00]">
              <ShieldCheck className="w-4 h-4" />
              <h1 className="tech-label text-sm text-[#D4FF00]">{role === "viewer" ? "Entrada a la venta" : "Transferencia"}</h1>
            </div>
          </div>

          <div className="w-10"></div> {/* Spacer */}
        </div>

        {/* Resumen del Evento */}
        <div className="px-4 pb-3 flex items-center justify-between bg-[#14171F] mx-4 rounded-xl border border-white/5 mb-3 p-3">
          <div>
            <h2 className="text-sm font-bold leading-tight">{transfer.event_name || "Evento Privado"}</h2>
            <p className="tech-mono text-[10px] text-neutral-400 mt-0.5">
              {formatDate(transfer.event_date)} • {formatTime(transfer.event_date)}
            </p>
          </div>
          <div className="text-right">
            <p className="tech-label text-[10px] text-neutral-500">{isSeller ? "Recibís" : "Total"}</p>
            <p className="num-display text-base text-[#D4FF00]">
              {formatMoney(isSeller ? breakdown.price : breakdown.total, breakdown.currency)}
            </p>
          </div>
        </div>
      </header>

      {/* Contraparte */}
      <div className="shrink-0 px-4 py-2 flex items-center justify-center gap-2">
        <span className="tech-label text-[10px] text-neutral-500">{role === "viewer" ? "Vende:" : "Tratando con:"}</span>
        <div className="flex items-center gap-1.5 bg-white/5 pr-3 pl-1 py-1 rounded-full border border-white/10">
          {counterpartyAvatar ? (
             <img src={counterpartyAvatar} className="w-5 h-5 rounded-full object-cover" alt="Avatar" />
          ) : (
             <div className="w-5 h-5 rounded-full bg-neutral-800 flex items-center justify-center text-[8px] font-bold">
               {counterpartyName.charAt(0)}
             </div>
          )}
          <span className="text-xs font-semibold">{counterpartyName}</span>
          <span className="tech-mono text-[10px] text-indigo-400 flex items-center ml-1 font-bold">
             ★ 5.0
          </span>
        </div>
      </div>

      {/* Chat Area */}
      <div ref={chatAreaRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        <div className="text-center mb-6">
          <span className="bg-neutral-800 text-neutral-400 text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full">
            La conversación está cifrada
          </span>
        </div>

        {/* Antes del pago (W4) y después (W5): el pago confirmado ya lo cuenta el panel de después. */}
        {buying && buying !== "paid" && (
          <TransferBuyPanel transfer={transfer} role={role} actions={transferState} checkoutReturn={checkoutReturn} />
        )}
        <TransferAfterPayPanel transfer={transfer} role={role} actions={transferState} />

        {role === "viewer" ? null : transfer.status === "AVAILABLE" ? (
          <div className="flex flex-col items-center justify-center py-10 space-y-3">
             <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center text-neutral-400">
               <ShieldCheck className="w-6 h-6" />
             </div>
             <p className="text-neutral-400 text-sm font-bold uppercase tracking-wider text-center px-6">
               Esperando a un comprador
             </p>
             <p className="text-xs text-neutral-500 text-center px-8">
               Tu oferta está pública. Cuando un comprador inicie el trato, este chat se habilitará automáticamente.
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
                <div key={msg.id} data-message-id={msg.id} className={cn("my-6 border rounded-xl p-4 text-center space-y-2 animate-fade-in", style.box)}>
                  <div className={cn("w-10 h-10 rounded-full flex items-center justify-center mx-auto bg-white/5", style.text)}>
                    <CardIcon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className={cn("font-bold text-sm", style.text)}>{card.title}</h3>
                  <p className="text-xs text-neutral-300 font-medium">{card.body}</p>
                </div>
              );
            }

            const isMe = msg.sender_id === user?.id;
            return (
              <div key={msg.id} data-message-id={msg.id} className={cn("flex w-full", isMe ? "justify-end" : "justify-start")}>
                <div className={cn(
                  "max-w-[75%] rounded-2xl px-4 py-2.5 relative",
                  isMe
                    ? "bg-[#D4FF00] text-black rounded-tr-sm"
                    : "bg-[#14171F] border border-white/10 text-white rounded-tl-sm"
                )}>
                  <p className="text-sm font-medium leading-snug">{msg.content}</p>
                  <span className={cn(
                    "text-[9px] font-bold mt-1 block text-right",
                    isMe ? "text-neutral-800" : "text-neutral-500"
                  )}>
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Escribir en el chat (no con la transferencia cerrada) */}
      <div className="shrink-0 bg-[#0B0D10] border-t border-white/10 p-4 pb-8 space-y-3 empty:hidden">
        {/* Chat Input (Oculto si el trato ya cerró o hay disputa) */}
        {role !== "viewer" && transfer.status !== "AVAILABLE" && !["COMPLETED", "REFUNDED", "CHARGEBACK", "CANCELLED"].includes(transfer.status) && (
          <MessageComposer
            value={message}
            onChange={setMessage}
            onSubmit={() => void handleSend()}
            placeholder="Escribí un mensaje…"
            label="Escribir mensaje"
            sendLabel="Enviar mensaje"
            maxLength={4000}
          />
        )}
      </div>
    </div>
  );
}

const CARD_STYLES: Record<CardTone, { box: string; text: string; icon: typeof CheckCircle2 }> = {
  info: { box: "border-white/15 bg-white/5", text: "text-white", icon: Clock },
  success: { box: "border-[#D4FF00]/30 bg-[#D4FF00]/10", text: "text-[#D4FF00]", icon: CheckCircle2 },
  warning: { box: "border-amber-400/30 bg-amber-400/10", text: "text-amber-300", icon: AlertTriangle },
  danger: { box: "border-red-500/30 bg-red-500/10", text: "text-red-400", icon: AlertTriangle },
  muted: { box: "border-neutral-500/30 bg-neutral-500/10", text: "text-neutral-400", icon: RotateCcw },
};
