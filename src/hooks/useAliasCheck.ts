"use client";

import { useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import { usersApi } from "@/services/users";
import { aliasError } from "@/lib/alias";

export type AliasStatus = "idle" | "loading" | "valid" | "taken" | "invalid" | "error";

/**
 * Disponibilidad del alias (botón "Validar"). El resultado se guarda junto con el alias que se consultó: si se edita
 * después, o mientras la consulta está en curso, vuelve a "idle" y una respuesta vieja no valida el alias nuevo.
 */
export function useAliasCheck(alias: string, currentAlias?: string) {
  const [result, setResult] = useState<{ alias: string; status: AliasStatus }>({ alias: "", status: "idle" });
  const settle = (checked: string, status: AliasStatus) =>
    setResult((previous) => (previous.alias === checked ? { alias: checked, status } : previous));

  const { mutate } = useMutation(usersApi.checkUsername, {
    onSuccess: (data, checked) => settle(checked, data.available ? "valid" : data.invalid ? "invalid" : "taken"),
    onError: (_error, checked) => settle(checked, "error"),
  });

  const status: AliasStatus = alias && result.alias === alias ? result.status : "idle";

  const check = () => {
    if (!alias || status === "loading") return;
    if (alias === currentAlias) return setResult({ alias, status: "valid" });
    if (aliasError(alias)) return setResult({ alias, status: "invalid" });
    setResult({ alias, status: "loading" });
    void mutate(alias).catch(() => undefined);
  };

  const message =
    status === "taken" ? "Ese alias ya está en uso."
    : status === "invalid" ? aliasError(alias) || "Ese alias no se puede usar. Elegí otro."
    : status === "error" ? "No pudimos validar el alias. Probá de nuevo."
    : "";

  /** El backend lo rechazó al guardar (409): otra persona lo tomó entre la validación y el envío. */
  const markTaken = (taken: string) => setResult({ alias: taken, status: "taken" });

  return { status, message, check, markTaken };
}
