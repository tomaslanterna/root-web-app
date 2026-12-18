import { useState, useEffect, useCallback } from "react";
import { transfersApi, type Transfer, type TransferStatus } from "@/services/transfers";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { openExternalUrl } from "@/lib/externalBrowser";

export function useTransfers(activeTab: "explorar" | "mis-ofertas") {
  const { user } = useAuth();
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchTransfers = useCallback(async () => {
    setIsLoading(true);
    try {
      const status = activeTab === "explorar" ? "AVAILABLE" : undefined;
      let data = await transfersApi.getTransfers(status);

      // Si es mis-ofertas, filtrar por el usuario
      if (activeTab === "mis-ofertas" && user) {
        data = data.filter((t) => t.seller_id === user.id || t.buyer_id === user.id);
      }
      setTransfers(data);
    } catch (error) {
      console.error("Error fetching transfers:", error);
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, user]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers]);

  const { mutate: createTransfer, isLoading: isCreating } = useMutation(
    transfersApi.createTransfer,
    {
      onSuccess: () => {
        fetchTransfers();
      },
    }
  );

  const { mutate: startDeal, isLoading: isStartingDeal } = useMutation(
    transfersApi.startDeal,
    {
      onSuccess: () => {
        fetchTransfers();
      },
    }
  );

  return {
    transfers,
    isLoading,
    fetchTransfers,
    createTransfer,
    isCreating,
    startDeal,
    isStartingDeal,
  };
}

/** Acciones de una transferencia: cambiar su estado y pagarla. */
export function useTransferActions(transferId: string) {
  const { mutate: updateStatus, isLoading: isUpdatingStatus } = useMutation(
    (status: TransferStatus) => transfersApi.updateTransferStatus(transferId, status),
  );

  // El checkout de Mercado Pago se abre en el navegador del sistema: Mercado Pago no deja pagar dentro de un WebView.
  const { mutate: pay, isLoading: isPaying, error: payError } = useMutation(async () => {
    const checkoutUrl = await transfersApi.payTransfer(transferId);
    await openExternalUrl(checkoutUrl);
  });

  return { updateStatus, isUpdatingStatus, pay, isPaying, payError };
}
