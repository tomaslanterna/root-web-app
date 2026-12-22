"use client";

import "./event-detail.css";
import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface EventTicketBarProps {
  going: boolean;
  onToggleGoing: () => void;
  /** null cuando no se sabe el precio. */
  price: { caption: string; value: string } | null;
  /** null: sin link de entradas. Quedan Voy y, en `price`, cómo se entra ("Entradas en puerta"). */
  onGetTicket: (() => void) | null;
  /** La barra abre la hoja de entradas (varios lotes o RRPP) en vez de salir directo. */
  opensSheet: boolean;
}

const press = "transition-transform active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Precio, Voy y "Conseguir ticket". En escritorio va debajo del afiche; en el celular, `FloatingTicketBar`. */
export function EventTicketBar({ going, onToggleGoing, price, onGetTicket, opensSheet }: EventTicketBarProps) {
  const voyLabel = (
    <>
      {going && <Check className="size-[15px]" strokeWidth={3} aria-hidden="true" />}
      Voy
    </>
  );

  const priceBlock = price && (
    <div className={cn("min-w-0", onGetTicket ? "flex-1 max-[345px]:hidden" : "shrink-0")}>
      <div className="text-[11px] leading-tight text-[#8E8E93]">{price.caption}</div>
      <div
        className={cn(
          "truncate font-bold leading-tight tracking-[-0.01em] tabular-nums text-[#F5F5F7]",
          price.value.length > 11 ? "text-[12px]" : price.value.length > 8 && onGetTicket ? "text-[14px] max-[379px]:text-[13px]" : "text-[17px]",
        )}
      >
        {price.value}
      </div>
    </div>
  );

  if (!onGetTicket) {
    return (
      <div className={cn("event-bar flex items-center gap-5 pr-2.5", price ? "pl-5" : "pl-2.5")}>
        {priceBlock}
        <button
          type="button"
          aria-pressed={going}
          onClick={onToggleGoing}
          className={cn("flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full text-[15px] font-bold", press, going ? "bg-accent/[0.14] text-accent" : "bg-accent text-[#0A0A0D]")}
        >
          {voyLabel}
        </button>
      </div>
    );
  }

  const voyButton = (
    <button
      type="button"
      aria-pressed={going}
      onClick={onToggleGoing}
      className={cn(
        "relative flex h-12 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold max-[379px]:gap-1 max-[379px]:px-2.5 focus-visible:outline-2 focus-visible:outline-accent",
        going ? "bg-accent/[0.14] text-accent" : "text-[#F5F5F7]",
      )}
    >
      {voyLabel}
    </button>
  );

  return (
    <div className={cn("event-bar flex items-center gap-2 pr-2.5", price ? "pl-5 max-[379px]:pl-4" : "pl-2.5")}>
      {priceBlock}
      {going ? voyButton : <span className="glass shrink-0 rounded-full">{voyButton}</span>}
      <button
        type="button"
        onClick={onGetTicket}
        aria-haspopup={opensSheet ? "dialog" : undefined}
        className={cn(
          "flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-4 text-[14.5px] font-bold text-[#0A0A0D] max-[379px]:px-3",
          press,
          price ? "max-[345px]:flex-1" : "flex-1",
        )}
      >
        Conseguir ticket
        <ArrowUpRight className="size-[15px] max-[379px]:hidden" strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * La barra flotando abajo. Va en `body`: dentro de la página, el gesto de volver y el de actualizar (que corren la
 * pantalla con `transform`) la mandaban al final del contenido.
 */
export function FloatingTicketBar(props: EventTicketBarProps) {
  // Con cacheComponents la pantalla queda guardada al irse, pero un portal no se esconde solo: la marca de abajo se
  // suelta cuando la pantalla se esconde y la barra se va con ella.
  const [shown, setShown] = useState(false);
  const marker = useCallback((node: HTMLSpanElement | null) => setShown(node !== null), []);
  return (
    <>
      <span ref={marker} hidden />
      {shown &&
        createPortal(
          <div className="event-detail fixed inset-x-3 bottom-0 z-30 mx-auto max-w-[520px] pb-[var(--event-bar-bottom)] pointer-events-none lg:hidden">
            <div className="pointer-events-auto">
              <EventTicketBar {...props} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
