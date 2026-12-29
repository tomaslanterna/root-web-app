"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import { useKycGate } from "@/context/KycGateContext";
import { eventSubmissionsApi } from "@/services/eventSubmissions";
import { apiErrorCode } from "@/lib/apiErrors";
import { compressImageToJpeg } from "@/lib/compressImage";
import type { Event } from "@/types/events";
import type { AdminEventSubmission, EventSubmission, EventSubmissionInput, EventSubmissionStatus } from "@/types/eventSubmissions";

const SIMILAR_DEBOUNCE_MS = 400;

/** "¿Es este?": eventos parecidos mientras se escribe el nombre (400 ms después de la última tecla). */
export function useSimilarEvents(name: string, date?: string) {
  const [events, setEvents] = useState<Event[]>([]);
  const { mutate: fetchSimilar } = useMutation(eventSubmissionsApi.similar);
  const query = name.trim();

  useEffect(() => {
    if (query.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetchSimilar({ name: query, date }).then(
        (data) => {
          if (!cancelled) setEvents(data.slice(0, 3));
        },
        () => {
          if (!cancelled) setEvents([]);
        },
      );
    }, SIMILAR_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, date, fetchSimilar]);

  return query.length < 3 ? [] : events;
}

/** Sube el flyer (comprimido a JPEG con Canvas) y manda el evento. kyc_required abre la hoja. */
export function useSubmitEvent() {
  const { handleKycError } = useKycGate();
  return useMutation(
    async ({ input, flyer }: { input: Omit<EventSubmissionInput, "flyerKey">; flyer: File }): Promise<EventSubmission> => {
      const jpeg = await compressImageToJpeg(flyer, 1600, 0.85);
      const { key } = await eventSubmissionsApi.uploadFlyer(jpeg);
      return eventSubmissionsApi.create({ ...input, flyerKey: key });
    },
    { onError: (error) => void handleKycError(error) },
  );
}

export function useMySubmissions(enabled = true) {
  const [submissions, setSubmissions] = useState<EventSubmission[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const { mutate: fetchMine } = useMutation(() => eventSubmissionsApi.listMine());

  const reload = useCallback(
    () =>
      fetchMine(undefined).then(
        (data) => {
          setSubmissions(data);
          setStatus("ready");
        },
        () => setStatus("unavailable"),
      ),
    [fetchMine],
  );

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { submissions, status, reload };
}

/** Revisión de los eventos enviados (solo ADMIN): la lista de un estado, publicar y rechazar. */
export function useEventSubmissionReview(status: EventSubmissionStatus) {
  const [result, setResult] = useState<{ status: EventSubmissionStatus; submissions: AdminEventSubmission[] | null } | null>(null);
  const { mutate: fetchList } = useMutation(eventSubmissionsApi.listForReview);
  // Solo vale la respuesta del último pedido: al cambiar de pestaña puede llegar tarde la anterior.
  const lastRequest = useRef(0);

  const reload = useCallback(() => {
    const request = ++lastRequest.current;
    return fetchList(status).then(
      (submissions) => {
        if (request === lastRequest.current) setResult({ status, submissions });
      },
      () => {
        // Un refresco que falla no borra lo que ya se ve.
        if (request === lastRequest.current) setResult((prev) => (prev?.status === status && prev.submissions ? prev : { status, submissions: null }));
      },
    );
  }, [fetchList, status]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // `not_pending`: otro ADMIN ya lo revisó; la lista se actualiza igual.
  const options = {
    onSuccess: () => void reload(),
    onError: (error: unknown) => {
      if (apiErrorCode(error) === "not_pending") void reload();
    },
  };
  const publish = useMutation(eventSubmissionsApi.publish, options);
  const reject = useMutation(eventSubmissionsApi.reject, options);
  const [errorsHidden, setErrorsHidden] = useState(false);

  const current = result?.status === status ? result : null;
  return {
    submissions: current?.submissions ?? [],
    status: !current ? ("loading" as const) : current.submissions ? ("ready" as const) : ("error" as const),
    reload,
    publish: (id: string) => {
      setErrorsHidden(false);
      return publish.mutate(id);
    },
    isPublishing: publish.isLoading,
    publishError: errorsHidden ? null : publish.error,
    reject: (input: { id: string; reason: string }) => {
      setErrorsHidden(false);
      return reject.mutate(input);
    },
    isRejecting: reject.isLoading,
    rejectError: errorsHidden ? null : reject.error,
    /** Al abrir otro evento no se muestra el error del anterior. */
    clearErrors: () => setErrorsHidden(true),
  };
}

/** Cuántos eventos esperan revisión, para la fila de Configuración. null mientras no se sabe. */
export function usePendingSubmissionCount(enabled: boolean) {
  const [count, setCount] = useState<number | null>(null);
  const { mutate: fetchList } = useMutation(eventSubmissionsApi.listForReview);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void fetchList("pending").then(
      (list) => {
        if (!cancelled) setCount(list.length);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, fetchList]);

  return enabled ? count : null;
}
