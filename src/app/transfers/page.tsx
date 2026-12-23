"use client";

import { TabScreen } from "@/components/TabScreen";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Plus, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useScreenState } from "@/hooks/useScreenState";
import { useTransfers } from "@/hooks/useTransfers";
import { TransferListSkeleton } from "@/components/transfers/TransferSkeletons";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { formatMoney, transferBreakdown, transferRole, transferStatusLabel } from "@/lib/transfers";
import { useBackNavigation } from "@/hooks/useBackNavigation";

export default function TransfersPage() {
  return (
    <TabScreen tab="/transfers">
      <TransfersScreen />
    </TabScreen>
  );
}

function TransfersScreen() {
  const router = useRouter();
  const goBack = useBackNavigation();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useScreenState<"explorar" | "mis-ofertas">(`transfers-tab:${user?.id ?? ""}`, "explorar");
  
  const { transfers, isLoading } = useTransfers(activeTab);

  const filteredTransfers = transfers.filter(t =>
    (t.event_name || t.event_id || "").toLowerCase().includes(search.toLowerCase())
  );

  const formatDate = (raw?: string) => {
    if (!raw) return "Fecha a confirmar";
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return "Fecha a confirmar";
    return new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Montevideo" })
      .format(date)
      .replace(/\./g, "");
  };

  return (
    <div className="flex flex-col min-h-screen bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">

      <div className="w-full max-w-2xl mx-auto px-4">
        <header className="sticky top-0 z-30 -mx-4 px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 bg-bg flex items-center gap-3">
          {/* Sin SwipeBack: /transfers es una pestaña y el swipe lo maneja TabSwipe (a la derecha, Crews). Con los dos,
              el gesto también hacía "volver" y quedaba en la pestaña anterior (Perfil). */}
          <button
            type="button"
            onClick={goBack}
            aria-label="Volver"
            className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          {/* "Transfers" es más ancho que "Reventa": se achica en celulares angostos para que "Vender" no se salga. */}
          <h1 className="font-display text-[clamp(20px,5.8vw,26px)] m-0 flex-1 min-w-0 truncate">Transfers</h1>
          <Button onClick={() => router.push("/transfers/sell")} className="h-11 pl-2.5 pr-3.5 shrink-0">
            <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden="true" /> Vender
          </Button>
        </header>

        <div className="mt-4 p-3.5 flex gap-3 rounded-card bg-info/[0.08] border border-info/25">
          <ShieldCheck className="size-[22px] shrink-0 text-info" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold">Nunca más caro que en la ticketera</span>
            <span className="text-sm leading-snug text-ink-2">
              Se paga con Mercado Pago. Si no te entregan la entrada a tiempo o un reclamo sale a tu favor, te devolvemos el
              total.{" "}
              <Link href="/transfers/help" className="text-ink underline underline-offset-4">
                Cómo funciona
              </Link>
            </span>
          </div>
        </div>

        <div role="tablist" aria-label="Entradas" className="relative mt-4 flex p-[2px] rounded-lg bg-surface border border-line">
          <TabIndicator variant="pill" />
          {([
            { id: "explorar", label: "Explorar" },
            { id: "mis-ofertas", label: "Mis ofertas" },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "relative z-[1] flex-1 h-7 rounded-[6px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                activeTab === tab.id ? "text-bg" : "text-ink-2 hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-3 h-9 md:h-10 px-3 flex items-center gap-2 rounded-xl bg-surface border border-line text-ink-3 focus-within:border-accent">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar evento"
            placeholder="Buscar evento"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-xs md:text-sm text-ink placeholder:text-ink-3"
          />
        </div>

        <div className="mt-4 flex flex-col gap-3">
          {isLoading ? (
            <TransferListSkeleton />
          ) : filteredTransfers.length > 0 ? (
            filteredTransfers.map((transfer) => {
              const role = transferRole(transfer, user?.id);
              const isAvailable = transfer.status === "AVAILABLE";
              const breakdown = transferBreakdown(transfer);
              // Quien vende ve lo que recibe; el resto, lo que paga (con el cargo de servicio).
              const shownPrice = role === "seller" ? breakdown.price : breakdown.total;
              return (
                <button
                  key={transfer.id}
                  type="button"
                  onClick={() => router.push(`/transfers/${transfer.id}`)}
                  className={cn(
                    "flex gap-3 p-3 rounded-card bg-surface border border-line text-left transition-colors hover:bg-surface-2 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent",
                    !isAvailable && role === "viewer" && "opacity-75",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-[72px] shrink-0 rounded-xl bg-surface-2 bg-cover bg-center"
                    style={{ backgroundImage: `url(${transfer.event_image || FALLBACK_IMAGE})` }}
                  />
                  <span className="flex-1 min-w-0 flex flex-col gap-1">
                    <span className="text-base font-semibold truncate">{transfer.event_name || "Entrada"}</span>
                    <span className="label-mono text-accent">{formatDate(transfer.event_date)}</span>
                    <span className="text-[13px] text-ink-2 truncate">
                      {transfer.ticket_tier_name ? `${transfer.ticket_tier_name} · ` : ""}Vende {transfer.seller?.name || "usuario verificado"}
                    </span>
                    {transfer.proof_verified === false && (
                      // Corto: en la columna angosta "Comprobante sin verificar" se partía en dos líneas. El detalle lo explica.
                      <span className="text-[12px] font-semibold text-amber-300 truncate">Sin verificar</span>
                    )}
                  </span>
                  <span className="shrink-0 flex flex-col items-end justify-between">
                    <span className="num-mono text-[17px] font-semibold">
                      {shownPrice > 0 ? formatMoney(shownPrice, breakdown.currency) : "—"}
                    </span>
                    <span
                      className={cn(
                        "label-mono px-2 py-1 rounded-full",
                        isAvailable ? "bg-accent/12 text-accent" : "bg-surface-2 text-ink-2",
                      )}
                    >
                      {transferStatusLabel(transfer.status, role)}
                    </span>
                  </span>
                </button>
              );
            })
          ) : (
            <p className="py-12 text-center text-[15px] text-ink-2">
              {activeTab === "mis-ofertas" ? "Todavía no vendiste ni compraste entradas." : "No hay entradas disponibles."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?q=80&w=600&auto=format&fit=crop";
