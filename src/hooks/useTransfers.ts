import { useState, useEffect, useCallback, useRef } from "react";
import {
  transfersApi,
  paymentAccountApi,
  type PublishTransferRequest,
  type TransferCheckout,
  type TransferDisputeResolution,
  type TransferStatus,
} from "@/services/transfers";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { onExternalBrowserClosed, openExternalUrl } from "@/lib/externalBrowser";
import { isDocumentHidden, watchAppVisibility } from "@/lib/appVisibility";
import { apiErrorCode, apiErrorMessage } from "@/lib/apiErrors";
import { compressImageToJpeg } from "@/lib/compressImage";
import { isPdfFile, shouldPollTransfer, transferErrorMessage, TRANSFER_POLL_MS } from "@/lib/transfers";
import { paymentAccountState } from "@/lib/mercadoPagoConnect";
import { eventsApi } from "@/services/events";
import { loadScreenData, readScreenData } from "@/lib/screenData";

/** Texto para un error de transferencias o pagos: el del código conocido, si no el general. */
export function transferErrorText(error: unknown, fallback: string): string {
  return transferErrorMessage(apiErrorCode(error)) ?? apiErrorMessage(error, fallback);
}

/** Comprobantes, entregas y evidencias: las fotos pasan por canvas a JPEG (como el resto de las subidas); los PDF no.
 * 2000 px para que el QR de una entrada siga leyéndose. */
async function prepareUpload(file: File): Promise<File> {
  if (isPdfFile(file)) return file;
  return compressImageToJpeg(file, 2000, 0.88);
}

/**
 * Datos de una consulta atados a `key` (por ejemplo el id): al cambiar `key` no se muestra lo del anterior. `refresh`
 * vuelve a pedir (lo usan el polling y la vuelta a la app); el estado se toca solo en el callback de la promesa.
 * Con `screenKey` lo último que llegó queda en memoria y se muestra apenas se vuelve a la pantalla.
 */
function useRemoteData<T>(key: string | null, fetcher: () => Promise<T>, screenKey?: string) {
  const [loaded, setState] = useState<{ key: string | null; data: T | null; error: unknown }>({ key: null, data: null, error: null });
  const remembered = screenKey && loaded.key !== key ? readScreenData<T>(screenKey) : undefined;
  const state = remembered === undefined ? loaded : { key, data: remembered, error: null };
  const [tick, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!key) return;
    let active = true;
    const request = screenKey ? loadScreenData(screenKey, () => fetcherRef.current(), tick > 0) : fetcherRef.current();
    request.then(
      (data) => {
        if (active) setState({ key, data, error: null });
      },
      (error: unknown) => {
        if (!active) return;
        const shown = (screenKey ? readScreenData<T>(screenKey) : undefined) ?? null;
        setState((prev) => ({ key, data: prev.key === key ? prev.data : shown, error }));
      },
    );
    return () => {
      active = false;
    };
  }, [key, tick, screenKey]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((data: T | null) => setState({ key, data, error: null }), [key]);
  const current = key !== null && state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    isLoading: key !== null && !current,
    refresh,
    setData,
  };
}

export function useTransfers(activeTab: "explorar" | "mis-ofertas") {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const remote = useRemoteData(`${activeTab}:${userId ?? ""}`, async () => {
    const data = await transfersApi.getTransfers(activeTab === "explorar" ? "AVAILABLE" : undefined);
    // En "mis ofertas", solo las que vendo o compro.
    return activeTab === "mis-ofertas" && userId ? data.filter((t) => t.seller_id === userId || t.buyer_id === userId) : data;
  }, `transfers:${activeTab}:${userId ?? ""}`);
  const { refresh: fetchTransfers } = remote;
  const transfers = remote.data ?? [];
  const isLoading = remote.isLoading;

  const { mutate: reserve, isLoading: isReserving } = useMutation(transfersApi.reserveTransfer, { onSuccess: fetchTransfers });

  return { transfers, isLoading, fetchTransfers, reserve, isReserving };
}

/**
 * Una transferencia y todo lo que se puede hacer con ella. Mientras espera el pago (RESERVED / PAYMENT_PENDING)
 * vuelve a consultar cada 4 s, pausado en segundo plano, y al volver a la app (por ejemplo del checkout de
 * Mercado Pago): el estado lo cambia el webhook, nunca `?status=` de la URL.
 */
export function useTransfer(transferId: string | null | undefined) {
  const id = transferId ?? "";
  const remote = useRemoteData(transferId || null, () => transfersApi.getTransferById(id));
  const { refresh, setData: setTransfer } = remote;
  const transfer = remote.data;

  const status = transfer?.status;
  useEffect(() => {
    if (!status || !shouldPollTransfer(status)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      if (!isDocumentHidden()) refresh();
      timer = setTimeout(tick, TRANSFER_POLL_MS);
    };
    timer = setTimeout(tick, TRANSFER_POLL_MS);
    const stopWatching = watchAppVisibility((visible) => {
      if (visible) refresh();
    });
    return () => {
      clearTimeout(timer);
      stopWatching();
    };
  }, [status, refresh]);

  const reserve = useMutation(() => transfersApi.reserveTransfer(id), { onSuccess: setTransfer });

  // El checkout de Mercado Pago se abre en el navegador del sistema: Mercado Pago no deja pagar dentro de un WebView.
  const pay = useMutation(async (): Promise<TransferCheckout> => {
    const checkout = await transfersApi.payTransfer(id);
    await openExternalUrl(checkout.init_point);
    return checkout;
  });

  const deliver = useMutation(
    async (file: File | null) => transfersApi.markTicketSent(id, file ? await prepareUpload(file) : null),
    { onSuccess: setTransfer },
  );
  const confirm = useMutation(() => transfersApi.confirmReceived(id), { onSuccess: setTransfer });
  const cancel = useMutation(() => transfersApi.cancelTransfer(id), { onSuccess: refresh });

  return {
    transfer,
    isLoading: remote.isLoading,
    loadError: remote.error,
    refresh,
    reserve: reserve.mutate,
    isReserving: reserve.isLoading,
    reserveError: reserve.error,
    pay: pay.mutate,
    isPaying: pay.isLoading,
    payError: pay.error,
    deliver: deliver.mutate,
    isDelivering: deliver.isLoading,
    deliverError: deliver.error,
    confirm: confirm.mutate,
    isConfirming: confirm.isLoading,
    confirmError: confirm.error,
    cancel: cancel.mutate,
    isCancelling: cancel.isLoading,
    cancelError: cancel.error,
  };
}

/** Acciones de la pantalla vieja de la transferencia: cambiar su estado y pagarla. */
export function useTransferActions(transferId: string) {
  const { mutate: updateStatus, isLoading: isUpdatingStatus } = useMutation(
    (status: TransferStatus) => transfersApi.updateTransferStatus(transferId, status),
  );

  // El checkout de Mercado Pago se abre en el navegador del sistema: Mercado Pago no deja pagar dentro de un WebView.
  const { mutate: pay, isLoading: isPaying, error: payError } = useMutation(async () => {
    const checkout = await transfersApi.payTransfer(transferId);
    await openExternalUrl(checkout.init_point);
  });

  return { updateStatus, isUpdatingStatus, pay, isPaying, payError };
}

export interface PublishTransferInput extends Omit<PublishTransferRequest, "proof_file_key"> {
  /** PDF original de la ticketera o el mail de la compra (.eml). */
  proof: File;
}

/** Vender: sube el comprobante (foto → JPEG) y publica. */
export function usePublishTransfer() {
  const { mutate, isLoading, error, data } = useMutation(async ({ proof, ...input }: PublishTransferInput) => {
    // El PDF o el mail van tal cual (el backend revisa que no estén editados). Solo la captura de una ticketera sin
    // comprobante (Entraste) pasa por canvas a JPEG, como el resto de las fotos.
    const file = isPdfFile(proof) || /\.eml$/i.test(proof.name) || proof.type === "message/rfc822" ? proof : await prepareUpload(proof);
    const proofFileKey = await transfersApi.uploadTransferProof(file, input.ticketera);
    return transfersApi.createTransfer({ ...input, proof_file_key: proofFileKey });
  });
  return { publish: mutate, isPublishing: isLoading, publishError: error, published: data };
}

/** Cuánto esperar después de la última tecla antes de buscar eventos. */
const EVENT_SEARCH_DEBOUNCE_MS = 350;

/** Vender, paso del evento: eventos próximos de Uruguay (por ahora solo ahí se puede revender), con búsqueda. */
export function useSellEventSearch(query: string, enabled = true) {
  const [debounced, setDebounced] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), EVENT_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const remote = useRemoteData(enabled ? `events:${debounced}` : null, async () => {
    const { data } = await eventsApi.getEvents({ country: "UY", query: debounced || undefined, limit: 20 });
    return data ?? [];
  });
  return { events: remote.data ?? [], isLoading: remote.isLoading, loadError: remote.error, refresh: remote.refresh };
}

/** El evento elegido completo (las tandas vienen en el detalle). */
export function useSellEvent(eventId: string | null) {
  const remote = useRemoteData(eventId, () => eventsApi.getEventById(eventId ?? ""));
  return { event: remote.data, isLoading: remote.isLoading, loadError: remote.error, refresh: remote.refresh };
}

/**
 * La cuenta de Mercado Pago para cobrar. `connect` abre la autorización fuera de la app; al volver (a la app o a
 * la pestaña) se vuelve a consultar el estado, porque la vuelta del OAuth puede no pasar por esta pantalla.
 */
export function usePaymentAccount(enabled = true) {
  const remote = useRemoteData(enabled ? "account" : null, paymentAccountApi.getPaymentAccount);
  const { refresh } = remote;
  const account = remote.data;

  useEffect(() => {
    if (!enabled) return;
    const stopWatching = watchAppVisibility((visible) => {
      if (visible) refresh();
    });
    // En la app la autorización se abre en el navegador de adentro: cerrarlo no pasa la página a segundo plano.
    const stopBrowser = onExternalBrowserClosed(refresh);
    return () => {
      stopWatching();
      stopBrowser();
    };
  }, [enabled, refresh]);

  const connect = useMutation(async () => {
    await openExternalUrl(await paymentAccountApi.connectMercadoPago());
  });
  const disconnect = useMutation(paymentAccountApi.disconnectMercadoPago, { onSuccess: refresh });

  return {
    account,
    /** `none`, `active`, `reconnect` o `wrong_country`; null mientras carga (o si falló). */
    state: account ? paymentAccountState(account) : null,
    isLoading: remote.isLoading,
    loadError: remote.error,
    refresh,
    connect: connect.mutate,
    isConnecting: connect.isLoading,
    connectError: connect.error,
    disconnect: disconnect.mutate,
    isDisconnecting: disconnect.isLoading,
    disconnectError: disconnect.error,
  };
}

/** El reclamo de una transferencia (solo las partes). `dispute` queda en null si no hay. */
export function useTransferDispute(transferId: string | null | undefined, enabled = true) {
  const id = transferId ?? "";
  const remote = useRemoteData(enabled && transferId ? transferId : null, () => transfersApi.getDispute(id));
  const { refresh, setData: setDispute } = remote;

  const open = useMutation(
    async ({ reason, files = [] }: { reason: string; files?: File[] }) =>
      transfersApi.openDispute(id, reason.trim(), await Promise.all(files.map(prepareUpload))),
    { onSuccess: setDispute },
  );
  const reply = useMutation(
    async ({ reply: text, files = [] }: { reply: string; files?: File[] }) =>
      transfersApi.replyDispute(id, text.trim(), await Promise.all(files.map(prepareUpload))),
    { onSuccess: setDispute },
  );

  return {
    dispute: remote.data,
    isLoading: remote.isLoading,
    loadError: remote.error,
    refresh,
    openDispute: open.mutate,
    isOpening: open.isLoading,
    openError: open.error,
    replyDispute: reply.mutate,
    isReplying: reply.isLoading,
    replyError: reply.error,
  };
}

/** Panel de disputas (solo ADMIN; el backend responde 403 al resto). */
export function useAdminTransferDisputes(status: "open" | "resolved" = "open", enabled = true) {
  const remote = useRemoteData(enabled ? status : null, () => transfersApi.listDisputes(status));
  const { refresh } = remote;

  const resolve = useMutation(
    ({ transferId, resolution, note }: { transferId: string; resolution: TransferDisputeResolution; note: string }) =>
      transfersApi.resolveDispute(transferId, resolution, note.trim()),
    { onSuccess: refresh },
  );

  return {
    cases: remote.data ?? [],
    isLoading: remote.isLoading,
    loadError: remote.error,
    refresh,
    resolve: resolve.mutate,
    isResolving: resolve.isLoading,
    resolveError: resolve.error,
  };
}
