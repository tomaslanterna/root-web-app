"use client";

import { useCallback, useSyncExternalStore } from "react";
import { readLocal, subscribeLocal, writeLocal } from "@/lib/localStore";

/**
 * Etiqueta "Nuevo" de una función hasta la primera vez que se usa en este teléfono (`localStorage` `root.new.<id>`).
 * En el servidor y antes de hidratar no se muestra, así no aparece y desaparece a quien ya la vio.
 */
export function useNewBadge(id: string) {
  const key = `root.new.${id}`;
  const isNew = useSyncExternalStore(
    subscribeLocal,
    () => readLocal(key) !== "seen",
    () => false,
  );
  const markSeen = useCallback(() => writeLocal(key, "seen"), [key]);
  return [isNew, markSeen] as const;
}
