/**
 * Después del pago (W5): entrega, confirmación, reclamo y devolución. Lógica pura, sin imports: tests en
 * `transferAfterPay.test.mjs` (`npm run test:transfers`). Las reglas copian las del backend
 * (`domain/transfer_delivery.go`, `transfer_dispute.go`); igual decide el backend.
 */

type Status =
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

type Role = "seller" | "buyer" | "viewer";

interface TransferLike {
  status: Status;
  delivery_method?: string | null;
  delivery_due_at?: string | null;
  auto_complete_at?: string | null;
}

interface DisputeLike {
  sellerReply?: string | null;
  sellerReplyDueAt?: string | null;
  resolution?: string | null;
}

/**
 * Qué toca después del pago:
 * - Quien vende: `deliver` (PAID), `delivered` (TICKET_SENT, esperando), `dispute_reply` (puede responder),
 *   `dispute_waiting`, `completed`, `refunded`, `chargeback`.
 * - Quien compra: `wait_delivery` (PAID), `check_ticket` (TICKET_SENT: confirmar o reclamar), `claim_closed` (ya pasó el
 *   plazo para reclamar), `dispute_waiting`, `completed`, `refunded`, `chargeback`.
 * null: todavía no se pagó (es W4) o no corresponde.
 */
export type AfterPayPhase =
  | "deliver"
  | "delivered"
  | "wait_delivery"
  | "check_ticket"
  | "claim_closed"
  | "dispute_reply"
  | "dispute_waiting"
  | "completed"
  | "refunded"
  | "chargeback";

function isBefore(iso: string | null | undefined, now: number): boolean {
  if (!iso) return true;
  const at = Date.parse(iso);
  return Number.isNaN(at) || now < at;
}

/** Igual que `CheckDisputeOpening`: con la entrada enviada y antes de `auto_complete_at`. */
export function canOpenDispute(transfer: TransferLike, now = Date.now()): boolean {
  return transfer.status === "TICKET_SENT" && isBefore(transfer.auto_complete_at, now);
}

/** Igual que `CheckDisputeReply`: una sola vez, sin resolver y dentro de las 48 h. */
export function canReplyDispute(dispute: DisputeLike | null | undefined, now = Date.now()): boolean {
  if (!dispute || dispute.resolution || dispute.sellerReply) return false;
  return isBefore(dispute.sellerReplyDueAt, now);
}

export function afterPayPhase(
  transfer: TransferLike,
  role: Role,
  dispute: DisputeLike | null | undefined,
  now = Date.now(),
): AfterPayPhase | null {
  if (role === "viewer") return null;
  const seller = role === "seller";
  switch (transfer.status) {
    case "PAID":
      return seller ? "deliver" : "wait_delivery";
    case "TICKET_SENT":
      if (seller) return "delivered";
      return canOpenDispute(transfer, now) ? "check_ticket" : "claim_closed";
    case "DISPUTED":
      return seller && canReplyDispute(dispute, now) ? "dispute_reply" : "dispute_waiting";
    case "COMPLETED":
      return "completed";
    case "REFUNDED":
      return "refunded";
    case "CHARGEBACK":
      return "chargeback";
    default:
      return null;
  }
}

const deadlineFormat = new Intl.DateTimeFormat("es-UY", {
  weekday: "long",
  day: "numeric",
  month: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "America/Montevideo",
});

/** "las 21:30 del viernes 18/12", hora de Uruguay (como los avisos del backend). "" si no hay fecha. */
export function formatDeadline(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts: Record<string, string> = {};
  for (const part of deadlineFormat.formatToParts(date)) parts[part.type] = part.value;
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `las ${hour}:${parts.minute} del ${parts.weekday} ${parts.day}/${parts.month}`;
}

/** Instrucciones para quien vende, según cómo se entrega. */
export function deliveryInstructions(method: string | null | undefined, ticketeraName: string): string[] {
  const ticketera = ticketeraName || "la ticketera";
  if (method === "nominal") {
    return [
      `Entrá a ${ticketera} y usá la opción de transferir la entrada.`,
      "Pasala a nombre de quien te la compró (pedile por el chat los datos que te pida la ticketera).",
      "Cuando esté hecho, marcala como entregada acá. Si podés, sumá una captura de la transferencia.",
    ];
  }
  return [
    "Subí la entrada: el PDF o una captura donde se lea bien el QR.",
    "Solo la ven quien te la compró y vos.",
    `Si ${ticketera} permite transferirla a su nombre, mejor: así el QR viejo deja de valer.`,
  ];
}

/** Para el formulario de entrega: con entrega por archivo el archivo es obligatorio (`ticket_required`). */
export function deliveryNeedsFile(method: string | null | undefined): boolean {
  return method !== "nominal";
}

export type CardTone = "info" | "success" | "warning" | "danger" | "muted";

/** Tarjeta del chat para cada mensaje de sistema (el contenido es el estado nuevo). */
export function systemMessageCard(content: string, role: Role): { title: string; body: string; tone: CardTone } {
  const seller = role === "seller";
  switch (content) {
    case "RESERVED":
      return { title: "Entrada reservada", body: "Hay 15 minutos para pagar con Mercado Pago.", tone: "info" };
    case "PAID":
      return {
        title: "Pago confirmado",
        body: seller
          ? "El pago entró a tu cuenta de Mercado Pago. Entregá la entrada a tiempo o se le devuelve el pago."
          : "Le avisamos a quien vende. Tiene que entregarte la entrada a tiempo o te devolvemos el total.",
        tone: "success",
      };
    case "TICKET_SENT":
      return {
        title: "Entrada enviada",
        body: seller
          ? "Le avisamos a quien te la compró. La transfer se cierra sola después del evento si no hay reclamos."
          : "Revisala. Si algo no anda, reclamá desde esta pantalla antes de que venza el plazo.",
        tone: "info",
      };
    case "COMPLETED":
      return { title: "Transferencia completada", body: "Listo. ¡Que disfruten el evento!", tone: "success" };
    case "DISPUTED":
      return {
        title: "Reclamo abierto",
        body: seller ? "Respondé con lo que tengas para mostrar dentro de las 48 horas." : "El equipo de root lo va a revisar.",
        tone: "warning",
      };
    case "REFUNDED":
      return { title: "Pago devuelto", body: "Mercado Pago devolvió el total a quien compró.", tone: "muted" };
    case "CHARGEBACK":
      return { title: "Pago desconocido", body: "Quien pagó lo desconoció ante su banco. El equipo de root lo está revisando.", tone: "danger" };
    case "CANCELLED":
      return { title: "Transferencia cancelada", body: "Esta transferencia ya no sigue.", tone: "muted" };
    case "AVAILABLE":
      return { title: "De nuevo publicada", body: "La reserva se venció sin pago.", tone: "muted" };
    default:
      return { title: "Actualización", body: content, tone: "muted" };
  }
}
