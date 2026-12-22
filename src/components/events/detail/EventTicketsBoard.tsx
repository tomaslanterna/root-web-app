import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TierRow } from "@/lib/eventDetail";
import { SectionLabel } from "./DetailBits";

/** Cuántos lotes se ven sin abrir la hoja. */
const VISIBLE = 3;

interface EventTicketsBoardProps {
  /** null: sin ticketera. Entonces `entry` dice cómo se entra. */
  onGetTicket: (() => void) | null;
  opensSheet: boolean;
  tiers: TierRow[];
  price: { caption: string; value: string } | null;
  entry: { title: string; detail: string };
  className?: string;
}

/** Cartelera de precios: los lotes a la venta con su precio en grande, como en una boletería. */
export function EventTicketsBoard({ onGetTicket, opensSheet, tiers, price, entry, className }: EventTicketsBoardProps) {
  const onSale = tiers.filter((tier) => tier.status !== "sold_out");
  const visible = onSale.slice(0, VISIBLE);
  return (
    <section aria-labelledby="event-tickets" className={className}>
      <SectionLabel id="event-tickets">Entradas</SectionLabel>
      {onGetTicket && visible.length > 0 ? (
        <ul className="m-0 mt-2 list-none p-0">
          {visible.map((tier) => (
            <li key={tier.id} className="event-row flex min-h-[60px] items-center justify-between gap-4 py-2.5">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] font-medium leading-snug text-[#F5F5F7] [overflow-wrap:anywhere]">{tier.name}</span>
                {tier.status === "limited" && <span className="text-[13px] leading-snug text-accent">Quedan pocas</span>}
              </span>
              {tier.priceLabel && <span className="shrink-0 font-display text-[22px] leading-none tabular-nums text-[#F5F5F7]">{tier.priceLabel}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-3 font-display text-[28px] leading-[1.05] text-[#F5F5F7]">
          {onGetTicket ? (price ? `${price.caption} ${price.value}` : "En la ticketera") : entry.title}
        </p>
      )}
      {onGetTicket ? (
        <button
          type="button"
          onClick={onGetTicket}
          aria-haspopup={opensSheet ? "dialog" : undefined}
          className={cn("flex min-h-11 items-center gap-1 rounded text-[15px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent", visible.length > 0 ? "mt-1" : "mt-0.5")}
        >
          {opensSheet ? (tiers.length > visible.length ? `Ver los ${tiers.length} lotes` : "Ver dónde comprar") : "Ir a la ticketera"}
          {!opensSheet && <ArrowUpRight className="size-4" strokeWidth={2.2} aria-hidden="true" />}
        </button>
      ) : (
        <p className="m-0 mt-2 text-[15px] leading-snug text-[#AEAEB2]">{entry.detail}.</p>
      )}
    </section>
  );
}
