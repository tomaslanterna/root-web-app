/**
 * Textos y reglas del detalle del evento (`/events/[id]`): fechas con el día completo, precios de los lotes y a dónde
 * lleva "Conseguir ticket". Lógica pura, sin React: tests en `eventDetail.test.mjs`.
 */

const TIME_ZONE = "America/Montevideo";
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function dateParts(date: Date, month: "short" | "long") {
  const parts = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month, timeZone: TIME_ZONE }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value.replace(/\./g, "") ?? "";
  return { weekday: capitalize(get("weekday")), day: get("day"), month: get("month") };
}

/** "Martes 29 dic". El día va completo: "MAR" se confundía con marzo. */
export function eventDayLabel(date: Date): string {
  const { weekday, day, month } = dateParts(date, "short");
  return `${weekday} ${day} ${month}`;
}

/** "Martes 29 de diciembre". */
export function eventLongDateLabel(date: Date): string {
  const { weekday, day, month } = dateParts(date, "long");
  return `${weekday} ${day} de ${month}`;
}

/** El día suelto, para mostrarlo en grande: "Martes", "29", "dic". */
export function eventDayParts(date: Date): { weekday: string; day: string; month: string } {
  return dateParts(date, "short");
}

/** Lugar en dos partes: el nombre va en grande y la dirección, si viene después de una coma, debajo. */
export function placeParts(place: string): { name: string; address: string | null } {
  const comma = place.indexOf(",");
  const name = comma > 0 ? place.slice(0, comma).trim() : "";
  const address = place.slice(comma + 1).trim();
  return name && address ? { name, address } : { name: place.trim(), address: null };
}

export interface TierInput {
  name: string;
  price: number | null;
  currency: string;
  soldOut: boolean;
  fewRemaining: boolean;
}

/**
 * El backend solo dice si un lote está agotado o si quedan pocas. "Próximo" no se puede saber todavía, así que un lote
 * no agotado se muestra a la venta.
 */
export type TierStatus = "sold_out" | "limited" | "available";

export interface TierRow {
  id: string;
  name: string;
  /** null en los lotes sin precio (por ejemplo, los canjes de bancos). */
  priceLabel: string | null;
  status: TierStatus;
  statusLabel: string;
}

const CURRENCY_SYMBOL: Record<string, string> = { USD: "US$", UYU: "$", ARS: "AR$" };
const STATUS_LABEL: Record<TierStatus, string> = {
  sold_out: "Agotado",
  limited: "A la venta · quedan pocas",
  available: "A la venta",
};

/** "US$ 120", "$ 1.200", "AR$ 45.000". Otra moneda: "120 EUR". */
export function tierPriceLabel(price: number, currency: string): string {
  const amount = price.toLocaleString("es-AR");
  const symbol = CURRENCY_SYMBOL[currency?.toUpperCase()];
  return symbol ? `${symbol} ${amount}` : `${amount} ${currency}`.trim();
}

export function tierRows(tiers: readonly TierInput[]): TierRow[] {
  return tiers.map((tier, index) => {
    const status: TierStatus = tier.soldOut ? "sold_out" : tier.fewRemaining ? "limited" : "available";
    return {
      id: `tier_${index}`,
      name: tier.name,
      priceLabel: tier.price == null ? null : tierPriceLabel(tier.price, tier.currency),
      status,
      statusLabel: STATUS_LABEL[status],
    };
  });
}

/**
 * Precio de la barra de entradas: el del primer lote disponible con precio; si no hay, el precio general del evento.
 * null cuando no se sabe (la barra no muestra nada).
 */
export function barPrice(rows: readonly TierRow[], eventPrice: number | null | undefined): { caption: string; value: string } | null {
  const first = rows.find((row) => row.status !== "sold_out" && row.priceLabel != null);
  if (first?.priceLabel) return { caption: "Desde", value: first.priceLabel };
  if (rows.length > 0 && rows.every((row) => row.status === "sold_out")) return { caption: "Entradas", value: "Agotado" };
  if (eventPrice == null) return null;
  if (eventPrice === 0) return { caption: "Entrada", value: "Gratis" };
  return { caption: "Desde", value: `$ ${eventPrice.toLocaleString("es-AR")}` };
}

/**
 * Qué decir de las entradas cuando el evento no tiene ticketera: en puerta (con su precio si se sabe), con los RRPP que
 * cargaron su link, o gratis. Lo muestran la barra y la fila "Entradas".
 */
export function entryWithoutTicketera(event: { isFree?: boolean; price?: number | null }, rrppsSell: boolean) {
  if (event.isFree || event.price === 0) return { caption: "Entrada", value: "Gratis", title: "Gratis", detail: "No hace falta ticket" };
  if (rrppsSell) return { caption: "Entradas", value: "Con RRPP", title: "Con RRPP oficiales", detail: "Cada uno vende con su link" };
  const price = event.price == null ? null : `$ ${event.price.toLocaleString("es-AR")}`;
  return {
    caption: price ? "En puerta" : "Entradas",
    value: price ?? "En puerta",
    title: "En puerta",
    detail: price ? `${price} · se compran al llegar` : "Se compran al llegar",
  };
}

/** Un solo destino (sin varios lotes y sin RRPP): "Conseguir ticket" va directo a la ticketera. Si no, abre la hoja. */
export function ticketsGoDirect(tierCount: number, rrppCount: number): boolean {
  return tierCount <= 1 && rrppCount === 0;
}

export interface LineupInput {
  /** Nombres: ya vienen en el listado de la home. */
  lineup?: readonly string[] | null;
  /** Fichas con foto: solo en el detalle. */
  artists?: readonly { isHeadliner: boolean; artist?: { name?: string; avatarUrl?: string | null } }[] | null;
}

export interface LineupArtist {
  key: string;
  name: string;
  avatarUrl?: string;
  headliner: boolean;
}

/**
 * Artistas de la portada, con el headliner primero. Con la vista previa solo se saben los nombres; cuando llegan las
 * fichas se respeta ese mismo orden y la misma clave, así cada foto aparece en su lugar sin que la fila se mueva.
 */
export function lineupArtists({ lineup, artists }: LineupInput): LineupArtist[] {
  const id = (name: string) => name.trim().toLowerCase();
  const names = lineup ?? [];
  const seen = new Map<string, number>();
  const keyed = (name: string) => {
    const count = seen.get(id(name)) ?? 0;
    seen.set(id(name), count + 1);
    return count ? `${id(name)}-${count}` : id(name);
  };
  if (!artists?.length) return names.map((name) => ({ key: keyed(name), name, headliner: false }));
  const order = new Map(names.map((name, index) => [id(name), index]));
  const place = (name: string) => order.get(id(name)) ?? names.length;
  return artists
    .map(({ artist, isHeadliner }) => ({ name: artist?.name || "DJ", avatarUrl: artist?.avatarUrl ?? undefined, headliner: isHeadliner }))
    .sort((a, b) => Number(b.headliner) - Number(a.headliner) || place(a.name) - place(b.name))
    .map((artist) => ({ key: keyed(artist.name), ...artist }));
}
