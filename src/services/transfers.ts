import { api } from "@/lib/api";

/** Estados de `domain.TransferStatus` del backend. */
export type TransferStatus =
  | "AVAILABLE"
  | "NEGOTIATING"
  | "PAID"
  | "TICKET_SENT"
  | "COMPLETED"
  | "DISPUTED"
  | "CANCELLED";

/** Una transferencia tal como la devuelve `GET /v1/transfers` y `GET /v1/transfers/{id}` (`domain.Transfer`). */
export interface Transfer {
  id: string;
  event_id: string;
  seller_id: string;
  buyer_id?: string | null;
  chat_id?: string | null;
  ticket_file_url?: string | null;
  status: TransferStatus;
  price_agreed: number;
  created_at: string;
  updated_at: string;
  // Las pantallas los muestran si vienen, pero el backend de hoy todavía no los manda.
  price?: number;
  event_name?: string;
  event_date?: string;
  event_image?: string;
  seller?: { name?: string; avatar_url?: string };
}

export interface CreateTransferRequest {
  event_id: string;
  price: number;
}

export const transfersApi = {
  getTransfers: async (status?: TransferStatus): Promise<Transfer[]> => {
    const url = status ? `/v1/transfers?status=${status}` : "/v1/transfers";
    const { data } = await api.get<Transfer[] | null>(url);
    return data || [];
  },

  createTransfer: async (params: CreateTransferRequest): Promise<Transfer> => {
    const { data } = await api.post<Transfer>("/v1/transfers", params);
    return data;
  },

  startDeal: async (id: string): Promise<void> => {
    await api.post(`/v1/transfers/${id}/start-deal`);
  },

  getTransferById: async (id: string): Promise<Transfer> => {
    const { data } = await api.get<Transfer>(`/v1/transfers/${id}`);
    return data;
  },

  updateTransferStatus: async (id: string, status: TransferStatus): Promise<void> => {
    await api.patch(`/v1/transfers/${id}/status`, { status });
  },

  /** Crea el pago en Mercado Pago y devuelve la URL del checkout (`init_point`). */
  payTransfer: async (id: string): Promise<string> => {
    const { data } = await api.post<{ init_point?: string }>(`/v1/transfers/${id}/pay`);
    if (!data?.init_point) throw new Error("El pago no devolvió la URL del checkout");
    return data.init_point;
  },
};
