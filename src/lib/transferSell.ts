/**
 * Formulario de "Vender una entrada" (W3). Lógica pura, sin imports: tests en `transferSell.test.mjs`
 * (`npm run test:transfers`). Las reglas copian las del backend (`domain/transfer_publish.go`, `ticket_tiers.go`,
 * `ticket_currency.go`) para avisar antes de mandar; igual el backend decide.
 */

export type SellCurrency = "UYU" | "USD";
export type SellDeliveryMethod = "nominal" | "file";

interface TierLike {
  name: string;
  price: number | null;
  currency: string;
  soldOut?: boolean;
}

interface EventLike {
  date: string;
  country?: string | null;
  ticketTiers?: TierLike[] | null;
  ticketUrl?: string | null;
}

/** Una tanda que se puede revender: con precio, en pesos uruguayos o dólares, que no es cortesía ni canje. */
export interface SellableTier {
  name: string;
  /** Lo que salió la entrada: el precio de reventa no lo puede superar. */
  faceValue: number;
  currency: SellCurrency;
  soldOut: boolean;
}

function foldTierName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[áà]/g, "a")
    .replace(/[éè]/g, "e")
    .replace(/[íì]/g, "i")
    .replace(/[óò]/g, "o")
    .replace(/[úùü]/g, "u");
}

/** Cortesías (invitaciones): no se venden. Igual que `domain.IsCourtesyTier`. */
export function isCourtesyTier(name: string): boolean {
  return foldTierName(name).includes("cortesia");
}

/** Canjes de bancos: sin precio en plata. Igual que `domain.IsExchangeTier`. */
export function isExchangeTier(name: string): boolean {
  return foldTierName(name).includes("canje");
}

/** Igual que `domain.TicketCurrencyCode`, más la regla de publicar: "$" (o nada) en un evento de Uruguay son pesos. */
export function tierCurrency(raw: string | null | undefined, country: string | null | undefined): string {
  const s = (raw ?? "").trim().toUpperCase().replace(/[\s.]/g, "");
  if (["USD", "US$", "U$S", "U$D", "U$", "DOLAR", "DOLARES", "DÓLARES", "DÓLAR", "USDOLLAR"].includes(s)) return "USD";
  if (["ARS", "AR$", "$AR", "ARG", "PESOSARGENTINOS"].includes(s)) return "ARS";
  if (["UYU", "$U", "UY$", "$UY", "PESOSURUGUAYOS"].includes(s)) return "UYU";
  if (s === "" || s === "$") return eventCountry(country) === "AR" ? "ARS" : "UYU";
  return "";
}

/** Un evento sin país es de Uruguay (igual que el backend). */
export function eventCountry(country: string | null | undefined): string {
  return (country ?? "").trim().toUpperCase() || "UY";
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sellableTiers(event: EventLike): SellableTier[] {
  const tiers: SellableTier[] = [];
  for (const tier of event.ticketTiers ?? []) {
    const name = (tier.name ?? "").trim();
    if (!name || isCourtesyTier(name) || isExchangeTier(name)) continue;
    if (tier.price === null || tier.price === undefined || !(tier.price > 0)) continue;
    const currency = tierCurrency(tier.currency, event.country);
    if (currency !== "UYU" && currency !== "USD") continue;
    tiers.push({ name, faceValue: roundMoney(tier.price), currency, soldOut: Boolean(tier.soldOut) });
  }
  return tiers;
}

/** Por qué no se puede vender una entrada de este evento (null si se puede). */
export function eventSellBlocker(event: EventLike, now = Date.now()): string | null {
  if (eventCountry(event.country) !== "UY") return "Por ahora solo se pueden vender entradas de eventos en Uruguay.";
  // El backend manda la hora de Montevideo escrita como UTC (`Event.StartsAt` en Go hace lo mismo).
  const start = Date.parse(`${event.date.replace(/(?:Z|[+-]\d{2}:?\d{2})$/i, "")}-03:00`);
  if (Number.isNaN(start) || start <= now) return "El evento ya empezó.";
  if (sellableTiers(event).length === 0) return "Este evento no tiene tandas con precio publicado: no se puede revender.";
  return null;
}

export interface Ticketera {
  slug: string;
  label: string;
}

/** Ticketeras de Uruguay más usadas. Cualquier otra se escribe a mano (el backend acepta cualquier slug válido,
 * salvo que `TRANSFERS_TICKETERAS` limite la lista). */
export const TICKETERAS: readonly Ticketera[] = [
  { slug: "tickantel", label: "Tickantel" },
  { slug: "redtickets", label: "RedTickets" },
  { slug: "passline", label: "Passline" },
  { slug: "venti", label: "Venti" },
  { slug: "entraste", label: "Entraste" },
];

/**
 * Ticketeras que no dan comprobante (solo se ve la compra en su app): para ellas se acepta una captura, y quien compra
 * ve "Comprobante sin verificar". Igual que la lista del backend (`TRANSFER_PROOF_SCREENSHOT_TICKETERAS`).
 */
export const SCREENSHOT_PROOF_TICKETERAS: readonly string[] = ["entraste"];

export function acceptsScreenshotProof(ticketera: string | null | undefined): boolean {
  return Boolean(ticketera) && SCREENSHOT_PROOF_TICKETERAS.includes(ticketera as string);
}

/** Qué subir como comprobante, según la ticketera. */
export function purchaseProofHint(ticketera: string | null | undefined): string {
  if (acceptsScreenshotProof(ticketera)) {
    return `${ticketeraLabel(ticketera)} no manda comprobante: subí una captura de la compra en su app donde se vean el evento, la tanda y el precio. Quien compra va a ver que el comprobante no está verificado.`;
  }
  if (ticketera === "redtickets") {
    return "El PDF que te llegó adjunto en el mail de compra de RedTickets, tal cual, o el mail (.eml). Lo comparamos con la tanda y el precio que elegiste. Capturas y fotos no sirven.";
  }
  return "El PDF que te mandó la ticketera o el mail de la compra (.eml), tal como llegaron. Lo comparamos con la tanda y el precio que elegiste. Capturas y fotos no sirven.";
}

const TICKETERA_SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;

/** "Red Tickets" → "red-tickets". null si no queda un slug válido (igual que `ticketeraSlug` del backend). */
export function normalizeTicketeraSlug(text: string | null | undefined): string | null {
  const slug = (text ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return TICKETERA_SLUG.test(slug) ? slug : null;
}

/** La ticketera del link de entradas del evento: una conocida por su dominio, o el nombre del dominio. */
export function ticketeraFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  for (const known of TICKETERAS) {
    if (host === known.slug || host.startsWith(`${known.slug}.`) || host.includes(`.${known.slug}.`)) return known.slug;
  }
  return normalizeTicketeraSlug(host.split(".")[0]);
}

export function ticketeraLabel(slug: string | null | undefined): string {
  if (!slug) return "";
  return TICKETERAS.find((t) => t.slug === slug)?.label ?? slug;
}

/**
 * "1.200", "1200,50", "1200.5" → número; null si no es un precio. El punto con tres cifras detrás es de miles
 * (como se escribe en Uruguay); la coma, de decimales.
 */
export function parsePriceInput(text: string | null | undefined): number | null {
  let s = (text ?? "").trim().replace(/\s/g, "").replace(/^(\$|US\$|U\$S)/i, "");
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "");
  s = s.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const value = Number(s);
  return Number.isFinite(value) && value > 0 ? roundMoney(value) : null;
}

/** Comprobante o entrega: foto o PDF, hasta 10 MB (las fotos igual se comprimen antes de subir). */
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;

export function proofFileProblem(file: { type?: string; name?: string; size?: number } | null | undefined): string | null {
  if (!file) return "Subí el comprobante de compra.";
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name ?? "");
  const isImage = (file.type ?? "").startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name ?? "");
  if (!isPdf && !isImage) return "Usá una foto o un PDF.";
  if (isPdf && (file.size ?? 0) > MAX_PROOF_BYTES) return "El PDF pesa más de 10 MB.";
  return null;
}

/**
 * Comprobante de compra al publicar: solo el PDF original de la ticketera o el mail de la compra (.eml). El backend
 * revisa que no esté editado (o la firma DKIM del mail) y compara el precio con el de la tanda; capturas y fotos no
 * sirven (Tomás, 19/12). La entrega (`proofFileProblem`) sigue aceptando fotos.
 */
export function purchaseProofProblem(
  file: { type?: string; name?: string; size?: number } | null | undefined,
  ticketera?: string | null,
): string | null {
  if (!file) return "Subí el comprobante de compra.";
  const name = file.name ?? "";
  const type = file.type ?? "";
  const isPdf = type === "application/pdf" || /\.pdf$/i.test(name);
  const isEml = type === "message/rfc822" || /\.eml$/i.test(name);
  const isImage = type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(name);
  // Las capturas se pasan a JPEG antes de subir: el tamaño no importa.
  if (isImage && acceptsScreenshotProof(ticketera)) return null;
  if (!isPdf && !isEml) {
    return isImage
      ? "Las capturas y fotos no sirven: subí el PDF o el mail original de la ticketera."
      : "Subí el PDF o el mail (.eml) de la compra.";
  }
  if ((file.size ?? 0) > MAX_PROOF_BYTES) return "El archivo pesa más de 10 MB.";
  return null;
}

export interface SellFormValues {
  eventId: string | null;
  tier: SellableTier | null;
  priceText: string;
  deliveryMethod: SellDeliveryMethod | null;
  ticketera: string | null;
  proof: { type?: string; name?: string; size?: number } | null;
}

export type SellFormField = "event" | "tier" | "price" | "deliveryMethod" | "ticketera" | "proof";

/** Errores por campo (vacío = se puede publicar). Mismos límites que `NormalizePublishInput` y `CheckPublishEvent`. */
export function validateSellForm(values: SellFormValues): Partial<Record<SellFormField, string>> {
  const errors: Partial<Record<SellFormField, string>> = {};
  if (!values.eventId) errors.event = "Elegí el evento.";
  if (!values.tier) errors.tier = "Elegí la tanda de tu entrada.";
  const price = parsePriceInput(values.priceText);
  if (price === null) errors.price = "Poné un precio mayor que cero.";
  else if (values.tier && price > values.tier.faceValue) errors.price = "No puede superar lo que salió la entrada.";
  if (!values.deliveryMethod) errors.deliveryMethod = "Elegí cómo la vas a entregar.";
  if (!values.ticketera || !normalizeTicketeraSlug(values.ticketera)) errors.ticketera = "Elegí la ticketera.";
  const proof = purchaseProofProblem(values.proof, values.ticketera);
  if (proof) errors.proof = proof;
  return errors;
}

export const DELIVERY_OPTIONS: readonly { value: SellDeliveryMethod; title: string; detail: string }[] = [
  {
    value: "nominal",
    title: "La paso a su nombre en la ticketera",
    detail: "Usás la opción de transferir de la ticketera. Se la mandás a quien compra cuando paga.",
  },
  {
    value: "file",
    title: "Le mando el archivo o el QR",
    detail: "Subís la entrada (PDF o captura) en root cuando te pagan.",
  },
];
