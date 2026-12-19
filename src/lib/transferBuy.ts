/**
 * Comprar una entrada (W4). Lógica pura, sin imports: tests en `transferBuy.test.mjs` (`npm run test:transfers`).
 *
 * Flujo: "Comprar" reserva la entrada 15 min (`POST /v1/transfers/{id}/reserve`) → "Pagar con Mercado Pago" crea el
 * checkout (`POST /pay`) y lo abre fuera de la WebView → Mercado Pago vuelve a `/transfers/{id}?status=…` → se
 * consulta la transferencia hasta que el webhook la pase a PAID. El `?status=` solo elige qué mostrar mientras
 * tanto: el estado real lo da siempre el backend.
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

/** Lo que pone el backend en las `back_urls` del checkout (`transfer_checkout.go`). */
export type CheckoutReturn = "success" | "pending" | "failure";

export function parseCheckoutReturn(raw: string | null | undefined): CheckoutReturn | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "success" || value === "approved") return "success";
  if (value === "pending" || value === "in_process") return "pending";
  if (value === "failure" || value === "rejected" || value === "null") return "failure";
  return null;
}

/**
 * Qué ve quien compra (o puede comprar):
 * - `buy`: a la venta. "Comprar".
 * - `pay`: reservada para vos, con contador. "Pagar con Mercado Pago".
 * - `confirming`: pagaste (o volviste del checkout) y se espera el aviso de Mercado Pago.
 * - `expired`: se te venció la reserva (el backend la libera en menos de 1 min).
 * - `taken`: la reservó o la compró otra persona.
 * - `paid`: ya está paga; lo que sigue (entrega, confirmar) es de W5.
 * null: no es una pantalla de compra (sos quien vende, o una transferencia vieja con chat).
 */
export type BuyPhase = "buy" | "pay" | "confirming" | "expired" | "taken" | "paid";

export function buyPhase(input: {
  status: Status;
  role: Role;
  /** Segundos que le quedan a la reserva (`reservationSecondsLeft`). */
  secondsLeft: number;
  /** Lo que trajo la vuelta del checkout, si se volvió en esta visita. */
  checkoutReturn: CheckoutReturn | null;
}): BuyPhase | null {
  const { status, role, secondsLeft, checkoutReturn } = input;
  if (role === "seller") return null;
  if (role === "viewer") return status === "AVAILABLE" ? "buy" : "taken";
  switch (status) {
    case "AVAILABLE":
      return "buy";
    case "RESERVED":
      // Se volvió del checkout aprobado o pendiente: el webhook puede tardar unos segundos.
      if (checkoutReturn === "success" || checkoutReturn === "pending") return "confirming";
      return secondsLeft > 0 ? "pay" : "expired";
    case "PAYMENT_PENDING":
      return "confirming";
    case "NEGOTIATING":
      return null;
    default:
      return "paid";
  }
}

/** Pasado este tiempo confirmando, se avisa que puede tardar más (pagos en efectivo, demoras de Mercado Pago). */
export const CONFIRMING_SLOW_MS = 90_000;

/** Qué decir mientras se confirma el pago. */
export function confirmingText(checkoutReturn: CheckoutReturn | null, slow: boolean): { title: string; body: string } {
  if (checkoutReturn === "pending") {
    return {
      title: "Pago pendiente",
      body: "Mercado Pago todavía está procesando el pago. Te avisamos cuando se acredite; no hace falta que esperes acá.",
    };
  }
  if (slow) {
    return {
      title: "Esto está tardando",
      body: "Todavía no nos llegó la confirmación de Mercado Pago. Si el pago salió, te avisamos apenas llegue. Si no lo hiciste, no se te cobra nada.",
    };
  }
  return { title: "Confirmando el pago…", body: "Estamos esperando la confirmación de Mercado Pago. Son unos segundos." };
}

interface RulesSource {
  delivery_method?: string | null;
  ticketera?: string | null;
}

/** Las reglas que se muestran antes de comprar: entrega, plazo y reembolso. */
export function buyRules(transfer: RulesSource, ticketeraName: string): string[] {
  const where = ticketeraName ? ` en ${ticketeraName}` : " en la ticketera";
  const delivery =
    transfer.delivery_method === "nominal"
      ? `Quien vende te la pasa a tu nombre${where}. Vas a necesitar una cuenta${where} con tus datos.`
      : transfer.delivery_method === "file"
        ? "Quien vende te manda el archivo o el QR de la entrada por root."
        : "Quien vende te la entrega por root.";
  return [
    delivery,
    "Tiene 24 horas desde que pagás para entregarla (o hasta 6 horas antes del evento). Si no, te devolvemos el total.",
    "Si la entrada no funciona, tenés hasta 24 horas después del evento para reclamar desde esta pantalla.",
    "La plata va directo a quien vende por Mercado Pago. root cobra solo el cargo de servicio.",
  ];
}

const TRANSFER_PATH = /^\/transfers\/([0-9a-fA-F-]{36})\/?$/;

/** El id de `/transfers/{uuid}`, o null. */
export function transferIdFromPath(pathname: string | null | undefined): string | null {
  return TRANSFER_PATH.exec(pathname ?? "")?.[1] ?? null;
}

/** Vuelta del checkout sin sesión: en la app cae en el navegador de adentro. */
export function isCheckoutReturn(pathname: string | null | undefined, status: string | null | undefined): boolean {
  return transferIdFromPath(pathname) !== null && parseCheckoutReturn(status) !== null;
}

/** Link para volver a la app desde el navegador de adentro. */
export function appTransferUrl(transferId: string, checkoutReturn: CheckoutReturn | null): string {
  return `root://transfers/${transferId}${checkoutReturn ? `?status=${checkoutReturn}` : ""}`;
}

/** Texto de la vuelta del checkout cuando no hay sesión (navegador de adentro de la app). */
export function checkoutReturnMessage(checkoutReturn: CheckoutReturn | null): { tone: "success" | "error"; title: string; body: string } {
  switch (checkoutReturn) {
    case "success":
      return { tone: "success", title: "Pago hecho", body: "Mercado Pago aprobó el pago. Volvé a root para ver tu entrada." };
    case "pending":
      return { tone: "success", title: "Pago en proceso", body: "Mercado Pago está procesando el pago. Te avisamos en root cuando se acredite." };
    default:
      return { tone: "error", title: "El pago no salió", body: "No se cobró nada. Si la reserva sigue vigente, podés intentar de nuevo desde root." };
  }
}
