import { api } from "@/lib/api";
import type { TransferDeliveryMethod, TransferStatus } from "@/lib/transfers";

export type { TransferDeliveryMethod, TransferStatus } from "@/lib/transfers";

/**
 * Transferencias (reventa de entradas) con Mercado Pago Split. Contrato del backend B4–B11; ver
 * `docs/plan-transferencias-mp-split.md`. Por ahora solo para ADMIN (`TRANSFERS_ENABLED`): al resto el backend
 * responde 404 (ver `src/lib/transfersAccess.ts`).
 */

/** Una transferencia tal como la devuelve `GET /v1/transfers` y `GET /v1/transfers/{id}` (`domain.Transfer`). */
export interface Transfer {
  id: string;
  event_id: string;
  seller_id: string;
  buyer_id?: string | null;
  chat_id?: string | null;
  /** URL firmada de la entrada; solo la ve el comprador después de la entrega. */
  ticket_file_url?: string | null;
  status: TransferStatus;
  /** Precio de la entrada: lo que recibe el vendedor. */
  price_agreed: number;
  created_at: string;
  updated_at: string;
  // Mercado Pago Split (migración 00015). Las transferencias viejas no los tienen.
  currency?: string | null;
  /** Precio de la tanda en la ticketera: tope del precio de reventa. */
  face_value?: number | null;
  ticket_tier_name?: string | null;
  /** Cargo de servicio que paga el comprador, además del precio. */
  service_fee?: number | null;
  delivery_method?: TransferDeliveryMethod | null;
  ticketera?: string | null;
  /** false: la ticketera no da comprobante y solo se vio una captura (Entraste). Ausente en las sin comprobante. */
  proof_verified?: boolean | null;
  /** Hasta cuándo dura la reserva para pagar (RESERVED / PAYMENT_PENDING). */
  reserved_until?: string | null;
  /** Hasta cuándo tiene el vendedor para entregar (PAID). */
  delivery_due_at?: string | null;
  /** Cuándo se completa sola si el comprador no reclama (TICKET_SENT). */
  auto_complete_at?: string | null;
  // Las pantallas los muestran si vienen, pero el backend de hoy todavía no los manda.
  price?: number;
  event_name?: string;
  event_date?: string;
  event_image?: string;
  seller?: { name?: string; avatar_url?: string };
}

/** `POST /v1/transfers` (`domain.PublishTransferInput`). Precio ≤ precio de la tanda. */
export interface PublishTransferRequest {
  event_id: string;
  ticket_tier_name: string;
  price: number;
  /** Slug de la ticketera (en minúsculas, sin espacios). */
  ticketera: string;
  delivery_method: TransferDeliveryMethod;
  /** Clave que devuelve `uploadTransferProof`. */
  proof_file_key: string;
}

/** `POST /v1/transfers/{id}/pay` (`domain.TransferCheckoutResult`). `init_point` se abre fuera de la WebView. */
export interface TransferCheckout {
  init_point: string;
  expires_at: string;
  total: number;
  currency: string;
}

/** `GET /v1/payments/mercadopago/account` (`domain.PaymentAccountView`). */
export interface PaymentAccount {
  provider: string;
  connected: boolean;
  /** `active`; `expired` = hay que volver a conectar; `revoked`. */
  status?: "active" | "expired" | "revoked" | string;
  country?: string;
  live_mode: boolean;
  expires_at?: string;
  connected_at?: string;
}

/** Reclamo del comprador (`domain.TransferDispute`, en camelCase). Las evidencias vienen como URLs firmadas. */
export interface TransferDispute {
  id: string;
  transferId: string;
  openedBy: string;
  reason: string;
  buyerEvidence: string[];
  sellerReply?: string;
  sellerEvidence: string[];
  sellerReplyDueAt?: string;
  resolution?: TransferDisputeResolution;
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
}

export type TransferDisputeResolution = "refund" | "release";

/** Un caso del panel de disputas: el reclamo con su transferencia. */
export interface TransferDisputeCase {
  dispute: TransferDispute;
  transfer: Transfer;
}

const transferPath = (id: string) => `/v1/transfers/${encodeURIComponent(id)}`;

/** Texto + archivos de un reclamo o su respuesta (multipart). Los archivos ya vienen comprimidos. */
function disputeForm(field: "reason" | "reply", text: string, files: File[]): FormData {
  const form = new FormData();
  form.append(field, text);
  for (const file of files) form.append("files", file);
  return form;
}

export const transfersApi = {
  getTransfers: async (status?: TransferStatus): Promise<Transfer[]> => {
    const url = status ? `/v1/transfers?status=${status}` : "/v1/transfers";
    const { data } = await api.get<Transfer[] | null>(url);
    return data || [];
  },

  getTransferById: async (id: string): Promise<Transfer> => {
    const { data } = await api.get<Transfer>(transferPath(id));
    return data;
  },

  /** Sube el comprobante de compra (foto ya en JPEG, o PDF) a la carpeta privada del vendedor. Requiere KYC. */
  /** `ticketera`: con una que no da comprobante (Entraste) el backend acepta una captura. */
  uploadTransferProof: async (file: File, ticketera?: string): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    if (ticketera) form.append("ticketera", ticketera);
    const { data } = await api.post<{ proof_file_key: string }>("/v1/transfers/proofs", form);
    return data.proof_file_key;
  },

  /** Publica la entrada. Requiere KYC y la cuenta de Mercado Pago conectada (`payment_account_required`). */
  createTransfer: async (params: PublishTransferRequest): Promise<Transfer> => {
    // Al publicar el backend lee el comprobante con Gemini (hasta ~20 s): más que los 15 s por defecto.
    const { data } = await api.post<Transfer>("/v1/transfers", params, { timeout: 45_000 });
    return data;
  },

  /** Reserva la entrada para quien compra (15 min); devuelve la transferencia con `reserved_until` y `chat_id`. */
  reserveTransfer: async (id: string): Promise<Transfer> => {
    const { data } = await api.post<Transfer>(`${transferPath(id)}/reserve`);
    return data;
  },

  /** Crea el cobro de la reserva en Mercado Pago. */
  payTransfer: async (id: string): Promise<TransferCheckout> => {
    const { data } = await api.post<TransferCheckout>(`${transferPath(id)}/pay`);
    if (!data?.init_point) throw new Error("El pago no devolvió la URL del checkout");
    return data;
  },

  /** El vendedor entrega: con archivo (PDF o imagen ya en JPEG) o, sin archivo, si la transfirió en la ticketera. */
  markTicketSent: async (id: string, file?: File | null): Promise<Transfer> => {
    if (!file) {
      const { data } = await api.post<Transfer>(`${transferPath(id)}/deliver`);
      return data;
    }
    const form = new FormData();
    form.append("file", file);
    const { data } = await api.post<Transfer>(`${transferPath(id)}/deliver`, form);
    return data;
  },

  /** El comprador confirma que la recibió y entró bien → COMPLETED. */
  confirmReceived: async (id: string): Promise<Transfer> => {
    const { data } = await api.post<Transfer>(`${transferPath(id)}/confirm`);
    return data;
  },

  /** Cancelar (vendedor con la entrada a la venta, o una transferencia vieja). El resto de los pasos tienen su ruta. */
  cancelTransfer: async (id: string): Promise<void> => {
    await api.patch(`${transferPath(id)}/status`, { status: "CANCELLED" });
  },

  /** @deprecated Solo para las pantallas viejas: usar las acciones de arriba. */
  updateTransferStatus: async (id: string, status: TransferStatus): Promise<void> => {
    await api.patch(`${transferPath(id)}/status`, { status });
  },

  /** El comprador reclama una entrada enviada, antes de `auto_complete_at`. Hasta 5 archivos. */
  openDispute: async (id: string, reason: string, files: File[] = []): Promise<TransferDispute> => {
    const { data } = await api.post<TransferDispute>(`${transferPath(id)}/dispute`, disputeForm("reason", reason, files));
    return data;
  },

  /** El último reclamo de la transferencia; `null` si no tiene (404 `dispute_not_found`). Solo las partes. */
  getDispute: async (id: string): Promise<TransferDispute | null> => {
    try {
      const { data } = await api.get<TransferDispute>(`${transferPath(id)}/dispute`);
      return data;
    } catch (error) {
      const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === "dispute_not_found") return null;
      throw error;
    }
  },

  /** El vendedor responde el reclamo (una vez, dentro de las 48 h). */
  replyDispute: async (id: string, reply: string, files: File[] = []): Promise<TransferDispute> => {
    const { data } = await api.post<TransferDispute>(`${transferPath(id)}/dispute/reply`, disputeForm("reply", reply, files));
    return data;
  },

  /** Panel de disputas (solo ADMIN). */
  listDisputes: async (status: "open" | "resolved" = "open"): Promise<TransferDisputeCase[]> => {
    const { data } = await api.get<{ disputes?: TransferDisputeCase[] | null }>(`/v1/admin/transfers/disputes?status=${status}`);
    return data?.disputes ?? [];
  },

  /** Solo ADMIN: `refund` devuelve el pago al comprador; `release` completa la venta. */
  resolveDispute: async (id: string, resolution: TransferDisputeResolution, note: string): Promise<TransferDispute> => {
    const { data } = await api.post<TransferDispute>(`/v1/admin/transfers/${encodeURIComponent(id)}/resolve`, { resolution, note });
    return data;
  },
};

export const paymentAccountApi = {
  /** URL de autorización de Mercado Pago (se abre con `openExternalUrl`). La vuelta llega a `/transfers/sell?mp=…`. */
  connectMercadoPago: async (): Promise<string> => {
    const { data } = await api.get<{ url?: string }>("/v1/payments/mercadopago/connect");
    if (!data?.url) throw new Error("Mercado Pago no devolvió la URL para conectar");
    return data.url;
  },

  getPaymentAccount: async (): Promise<PaymentAccount> => {
    const { data } = await api.get<PaymentAccount>("/v1/payments/mercadopago/account");
    return data;
  },

  /** 409 `open_transfers` si hay ventas en curso. */
  disconnectMercadoPago: async (): Promise<void> => {
    await api.delete("/v1/payments/mercadopago/account");
  },
};
