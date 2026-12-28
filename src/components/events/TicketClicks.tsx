/** "412 clics a tus entradas": cuántas veces se salió de root al link de venta (son clics, no personas). */
export function TicketClicks({ count }: { count: number }) {
  return (
    <p className="m-0 flex items-baseline gap-2">
      <span className="text-[22px] font-bold leading-none tracking-[-0.03em] tabular-nums text-accent">{count.toLocaleString("es-UY")}</span>
      <span className="text-[13px] font-semibold text-ink">{count === 1 ? "clic" : "clics"} a tus entradas</span>
    </p>
  );
}
