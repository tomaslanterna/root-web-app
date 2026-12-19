/**
 * Lógica pura de transferencias (reventa de entradas con Mercado Pago Split). Sin imports, así los tests la cargan
 * transpilada (`node --test src/lib/transfers.test.mjs`). El contrato es el del backend (B4–B11): ver
 * `docs/plan-transferencias-mp-split.md`.
 */

/** Estados de `domain.TransferStatus`. NEGOTIATING es de las transferencias viejas (antes de Mercado Pago Split). */
export type TransferStatus =
  | "AVAILABLE"
  | "NEGOTIATING"
  | "RESERVED"
  | "PAYMENT_PENDING"
  | "PAID"
  | "TICKET_SENT"
  | "COMPLETED"
  | "DISPUTED"
  | "REFUNDED"
  | "CHARGEBACK"
  | "CANCELLED";

/** Cómo se entrega: `nominal` = se transfiere a nombre del comprador en la ticketera; `file` = se sube el archivo o QR. */
export type TransferDeliveryMethod = "nominal" | "file";

/** Lo que hay que mostrar al comprador antes de pagar y al vendedor antes de publicar. */
export interface PaymentBreakdown {
  /** Precio de la entrada: es lo que recibe el vendedor, entero. */
  price: number;
  /** Cargo de servicio de root, lo paga el comprador. */
  serviceFee: number;
  /** Lo que paga el comprador. */
  total: number;
  currency: string;
}

/** Cargo de servicio por defecto del backend (`TRANSFERS_SERVICE_FEE_PERCENT`, 15 %). Solo para la vista previa al
 * publicar: una transferencia publicada trae su `service_fee` y manda esa. */
export const DEFAULT_SERVICE_FEE_PERCENT = 15;

/** Minutos que dura la reserva antes de pagar (`TRANSFERS_RESERVATION_MINUTES`). Solo de referencia: manda
 * `reserved_until`. */
export const RESERVATION_MINUTES = 15;

/** Redondeo a centésimos, igual que `domain.RoundMoney` (`math.Round(v*100)/100`; los montos nunca son negativos).
 * Sin `Number.EPSILON`: con él 1,005 daría 1,01 y el backend 1. */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Igual que `domain.TransferServiceFee`. */
export function serviceFeeFor(price: number, percent = DEFAULT_SERVICE_FEE_PERCENT): number {
  if (!(price > 0) || !(percent > 0)) return 0;
  return roundMoney((price * percent) / 100);
}

interface BreakdownSource {
  price_agreed: number;
  service_fee?: number | null;
  currency?: string | null;
}

/** Desglose de una transferencia publicada. Las viejas no tienen cargo ni moneda: total = precio, en UYU. */
export function transferBreakdown(transfer: BreakdownSource): PaymentBreakdown {
  const price = roundMoney(transfer.price_agreed || 0);
  const serviceFee = roundMoney(transfer.service_fee ?? 0);
  return { price, serviceFee, total: roundMoney(price + serviceFee), currency: transfer.currency || "UYU" };
}

/** Vista previa al publicar ("quien compra paga X, vos recibís Y"). */
export function previewBreakdown(price: number, currency: string, percent = DEFAULT_SERVICE_FEE_PERCENT): PaymentBreakdown {
  const p = roundMoney(price > 0 ? price : 0);
  const serviceFee = serviceFeeFor(p, percent);
  return { price: p, serviceFee, total: roundMoney(p + serviceFee), currency: currency || "UYU" };
}

/** "$ 1.380" / "US$ 25,50": sin decimales si son ,00. */
export function formatMoney(amount: number, currency: string): string {
  const symbol = currency === "USD" ? "US$" : "$";
  const negative = amount < 0;
  const cents = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const rest = cents % 100;
  const text = rest ? `${whole},${String(rest).padStart(2, "0")}` : whole;
  return `${negative ? "-" : ""}${symbol} ${text}`;
}

export type TransferRole = "seller" | "buyer" | "viewer";

export function transferRole(transfer: { seller_id: string; buyer_id?: string | null }, userId?: string | null): TransferRole {
  if (!userId) return "viewer";
  if (transfer.seller_id === userId) return "seller";
  if (transfer.buyer_id && transfer.buyer_id === userId) return "buyer";
  return "viewer";
}

/** Estados en los que ya no pasa nada más. */
export const FINAL_STATUSES: readonly TransferStatus[] = ["COMPLETED", "REFUNDED", "CHARGEBACK", "CANCELLED"];

export function isFinalStatus(status: TransferStatus): boolean {
  return FINAL_STATUSES.includes(status);
}

/**
 * Estados en los que la pantalla tiene que volver a consultar sola: el cambio llega por el webhook de Mercado Pago
 * o por los trabajos del backend, no por una acción de quien mira. Al volver del checkout el comprador ve RESERVED
 * o PAYMENT_PENDING hasta que el webhook confirma el pago; nunca se confía en `?status=` de la URL.
 */
export function shouldPollTransfer(status: TransferStatus): boolean {
  return status === "RESERVED" || status === "PAYMENT_PENDING";
}

/** Cada cuánto se consulta mientras se espera el pago (pausado en segundo plano). */
export const TRANSFER_POLL_MS = 4000;

/** Segundos que le quedan a la reserva (0 si venció o no hay). */
export function reservationSecondsLeft(reservedUntil: string | null | undefined, now = Date.now()): number {
  if (!reservedUntil) return 0;
  const until = Date.parse(reservedUntil);
  if (Number.isNaN(until)) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** "14:05" para el contador de la reserva. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Etiqueta corta del estado, según quién mira. */
export function transferStatusLabel(status: TransferStatus, role: TransferRole): string {
  switch (status) {
    case "AVAILABLE":
      return "Publicada";
    case "NEGOTIATING":
      return "En conversación";
    case "RESERVED":
      return role === "buyer" ? "Reservada para vos" : "Reservada";
    case "PAYMENT_PENDING":
      return "Pago en proceso";
    case "PAID":
      return role === "seller" ? "Pagada: entregala" : "Pagada: esperando la entrada";
    case "TICKET_SENT":
      return "Entrada enviada";
    case "COMPLETED":
      return "Completada";
    case "DISPUTED":
      return "En reclamo";
    case "REFUNDED":
      return "Pago devuelto";
    case "CHARGEBACK":
      return "Pago desconocido";
    case "CANCELLED":
      return "Cancelada";
    default:
      return status;
  }
}

/** Mensajes para los códigos de error de transferencias y pagos. */
const TRANSFER_ERROR_MESSAGES: Record<string, string> = {
  // Publicar
  payment_account_required: "Conectá tu cuenta de Mercado Pago para vender.",
  payment_account_reconnect: "Volvé a conectar tu cuenta de Mercado Pago.",
  payment_account_country: "Tu cuenta de Mercado Pago tiene que ser de Uruguay.",
  event_not_found: "No encontramos ese evento.",
  event_not_uruguay: "Por ahora solo se pueden vender entradas de eventos en Uruguay.",
  tier_not_found: "Elegí una tanda del evento.",
  tier_without_price: "Esa tanda no tiene precio cargado.",
  currency_unsupported: "Ese evento cobra en una moneda que todavía no aceptamos.",
  price_above_face_value: "El precio no puede ser mayor al de la tanda.",
  ticketera_unsupported: "Esa ticketera todavía no está habilitada.",
  proof_required: "Adjuntá el comprobante de compra.",
  // Comprobante (el backend lo revisa al subirlo y al publicar). proof_price_mismatch no va acá: el mensaje del
  // backend dice el precio que leyó y el de la tanda.
  proof_not_original: "Subí el PDF o el mail original de la ticketera, sin editar: capturas y fotos no sirven.",
  proof_unreadable: "No pudimos leer la compra en ese archivo. Subí el PDF o el mail que te mandó la ticketera.",
  proof_event_mismatch: "El comprobante es de otro evento.",
  proof_tier_mismatch: "El comprobante es de otra tanda. Elegí la tanda que compraste.",
  proof_check_unavailable: "No pudimos revisar el comprobante ahora. Probá de nuevo en un rato.",
  publish_limit: "Llegaste al máximo de entradas publicadas para este evento.",
  file_too_large: "El archivo pesa más de 10 MB.",
  invalid_file: "Usá una foto (JPG, PNG o WebP) o un PDF.",
  // Reservar y pagar
  transfer_not_found: "No encontramos esa entrada.",
  own_transfer: "No podés comprar tu propia entrada.",
  not_available: "Esa entrada ya no está disponible.",
  not_payable: "Esa entrada ya no se puede pagar.",
  event_started: "El evento ya empezó.",
  not_buyer: "Esta entrada está reservada para otra persona.",
  reservation_expired: "Se venció la reserva. Si sigue publicada, podés reservarla de nuevo.",
  payment_pending: "Ya hay un pago en proceso para esta entrada.",
  already_paid: "Esta entrada ya está paga.",
  seller_unavailable: "El vendedor no puede cobrar ahora. Probá más tarde.",
  payments_unavailable: "Los pagos no están disponibles ahora. Probá en un rato.",
  // Entrega y reclamos
  invalid_status: "La transferencia ya no está en ese paso.",
  dispute_not_found: "Esta transferencia no tiene reclamos.",
  dispute_window_closed: "Ya pasó el plazo para reclamar.",
  reply_window_closed: "Ya no se puede responder este reclamo.",
  already_replied: "Ya respondiste este reclamo.",
  already_resolved: "El reclamo ya está resuelto.",
  invalid_text: "Contá un poco más (entre 10 y 2000 caracteres).",
  too_many_files: "Podés adjuntar hasta 5 archivos.",
  // Cuenta de Mercado Pago
  open_transfers: "No podés desconectar Mercado Pago con transfers en curso.",
};

export function transferErrorMessage(code: string | null | undefined): string | null {
  return (code && TRANSFER_ERROR_MESSAGES[code]) || null;
}

/** Límites de los reclamos (iguales a `domain/transfer_dispute.go`). */
export const DISPUTE_MIN_CHARS = 10;
export const DISPUTE_MAX_CHARS = 2000;
export const DISPUTE_MAX_FILES = 5;

/** Texto válido para abrir o responder un reclamo (cuenta caracteres, no bytes, como el backend). */
export function isValidDisputeText(text: string): boolean {
  const length = [...text.trim()].length;
  return length >= DISPUTE_MIN_CHARS && length <= DISPUTE_MAX_CHARS;
}

/** Los comprobantes y entregas pasan por canvas a JPEG si son imágenes (HEIC incluido); los PDF van como vienen. */
export function isPdfFile(file: { type?: string; name?: string }): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name ?? "");
}
