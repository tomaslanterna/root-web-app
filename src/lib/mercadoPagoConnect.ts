/**
 * Conectar la cuenta de Mercado Pago del vendedor (W2). Lógica pura, sin imports: tests en
 * `mercadoPagoConnect.test.mjs` (`npm run test:transfers`).
 *
 * Flujo: "Conectar" pide la URL de autorización (`GET /v1/payments/mercadopago/connect`) y la abre fuera de la app.
 * Mercado Pago vuelve al backend (`/v1/payments/mercadopago/callback`), que guarda los tokens y redirige a
 * `/transfers/sell?mp=<resultado>`. En la web esa vuelta cae en la misma pestaña, con la sesión. En la app cae en el
 * navegador de adentro (SFSafariViewController / Custom Tabs), que no tiene la sesión: ahí se muestra "Volver a root"
 * con el link `root://transfers/sell?mp=…`, y la app además vuelve a consultar el estado al cerrarse ese navegador.
 * El resultado de la URL solo elige el mensaje: el estado real siempre sale de `GET /v1/payments/mercadopago/account`.
 */

/** Lo que pone el backend en `?mp=` (payment_account_handler.go). */
export type MercadoPagoConnectOutcome = "connected" | "denied" | "expired" | "taken" | "open_sales" | "error";

export function parseConnectOutcome(value: string | null | undefined): MercadoPagoConnectOutcome | null {
  switch ((value ?? "").trim().toLowerCase()) {
    case "connected":
      return "connected";
    case "denied":
      return "denied";
    case "expired":
      return "expired";
    case "taken":
      return "taken";
    case "open_sales":
      return "open_sales";
    case "error":
      return "error";
    default:
      return null;
  }
}

export interface ConnectOutcomeMessage {
  tone: "success" | "error";
  title: string;
  body: string;
}

export function connectOutcomeMessage(outcome: MercadoPagoConnectOutcome): ConnectOutcomeMessage {
  switch (outcome) {
    case "connected":
      return { tone: "success", title: "Mercado Pago conectado", body: "Ya podés cobrar tus transfers en tu cuenta de Mercado Pago." };
    case "denied":
      return { tone: "error", title: "No se conectó", body: "No autorizaste a root en Mercado Pago. Podés intentarlo de nuevo cuando quieras." };
    case "expired":
      return { tone: "error", title: "Se venció el link", body: "Pasó mucho tiempo o el link ya se usó. Tocá \"Conectar\" otra vez." };
    case "taken":
      return {
        tone: "error",
        title: "Esa cuenta ya está en uso",
        body: "Esa cuenta de Mercado Pago está conectada a otra persona en root. Conectá una cuenta tuya.",
      };
    case "open_sales":
      return {
        tone: "error",
        title: "Tenés transfers en curso",
        body: "No se puede cambiar la cuenta de Mercado Pago hasta que se cierren. Seguís cobrando en la de antes.",
      };
    case "error":
      return { tone: "error", title: "No se pudo conectar", body: "Algo falló con Mercado Pago. Probá de nuevo en un rato." };
  }
}

/** País de las cuentas que pueden cobrar (por ahora solo Uruguay, igual que `payment_account_country` al publicar). */
export const MERCADO_PAGO_COUNTRY = "UY";

interface AccountLike {
  connected: boolean;
  status?: string | null;
  country?: string | null;
}

/**
 * - `none`: nunca conectó (o desconectó).
 * - `active`: lista para cobrar.
 * - `reconnect`: el token venció o Mercado Pago lo revocó: hay que volver a autorizar.
 * - `wrong_country`: conectó una cuenta que no es de Uruguay (no puede publicar).
 */
export type PaymentAccountState = "none" | "active" | "reconnect" | "wrong_country";

export function paymentAccountState(account: AccountLike | null | undefined): PaymentAccountState {
  if (!account?.connected) return "none";
  if (account.status && account.status !== "active") return "reconnect";
  const country = (account.country ?? "").trim().toUpperCase();
  if (country && country !== MERCADO_PAGO_COUNTRY) return "wrong_country";
  return "active";
}

/** Texto corto para la fila de Ajustes. */
export function paymentAccountSummary(state: PaymentAccountState | null): string {
  switch (state) {
    case "active":
      return "Conectado: tus transfers se cobran ahí";
    case "reconnect":
      return "Volvé a conectar tu cuenta";
    case "wrong_country":
      return "La cuenta tiene que ser de Uruguay";
    case "none":
      return "Conectalo para vender entradas";
    default:
      return "Para cobrar tus transfers de entradas";
  }
}

/** A dónde redirige el backend después de autorizar. */
export const MERCADO_PAGO_RETURN_PATH = "/transfers/sell";

/** Link para volver a la app desde el navegador de adentro (el esquema `root://` lo abre la app en iOS y Android). */
export function appReturnUrl(outcome: MercadoPagoConnectOutcome | null): string {
  return `root://transfers/sell${outcome ? `?mp=${outcome}` : ""}`;
}

/** Vuelta del OAuth sin sesión: el navegador de adentro de la app. */
export function isConnectReturn(pathname: string | null | undefined, mp: string | null | undefined): boolean {
  return pathname === MERCADO_PAGO_RETURN_PATH && parseConnectOutcome(mp) !== null;
}
