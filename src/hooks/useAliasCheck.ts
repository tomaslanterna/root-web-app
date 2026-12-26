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

  /** Consulta un alias recién escrito (sin esperar a que el campo se vuelva a dibujar). */
  const checkAlias = (value: string) => {
    if (!value) return;
    if (value === currentAlias) return setResult({ alias: value, status: "valid" });
    if (aliasError(value)) return setResult({ alias: value, status: "invalid" });
    setResult({ alias: value, status: "loading" });
    void mutate(value).catch(() => undefined);
  };

  const check = () => {
    if (status !== "loading") checkAlias(alias);
  };

  const message =
    status === "taken" ? "Ese alias ya está en uso."
    : status === "invalid" ? aliasError(alias) || "Ese alias no se puede usar. Elegí otro."
    : status === "error" ? "No pudimos validar el alias. Probá de nuevo."
    : "";

  /** El backend lo rechazó al guardar (409): otra persona lo tomó entre la validación y el envío. */
  const markTaken = (taken: string) => setResult({ alias: taken, status: "taken" });

  return { status, message, check, checkAlias, markTaken };
}
