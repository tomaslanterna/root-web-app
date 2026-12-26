"use client";

import { useRef, useState, type FormEvent } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useAuth } from "@/context/AuthContext";
import { useAliasCheck } from "@/hooks/useAliasCheck";
import { useMutation } from "@/hooks/useMutation";
import { ALIAS_MAX, aliasError, nextAlias } from "@/lib/alias";
import { apiErrorMessage, apiErrorStatus } from "@/lib/apiErrors";
import { FULL_NAME_ERROR, isFullName, normalizeFullName } from "@/lib/fullName";
import { cn } from "@/lib/utils";
import { usersApi } from "@/services/users";
import "./settings.css";

const FORM_ID = "name-username-form";
/** Lo que se espera sin escribir para consultar si el usuario está libre. */
const CHECK_DELAY_MS = 450;

/** Configuración → "Nombre y usuario". Manda solo lo que cambió. */
export function NameUsernameSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, token, login } = useAuth();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [nameLeft, setNameLeft] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alias = useAliasCheck(username, user?.username);
  const { mutate: save, isLoading: isSaving } = useMutation(usersApi.updateMe);

  // Cada vez que se abre arranca de lo guardado.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(user?.name ?? "");
      setUsername(user?.username ?? "");
      setNameLeft(false);
      setSaveError("");
    }
  }

  const cleanName = normalizeFullName(name);
  const nameChanged = cleanName !== normalizeFullName(user?.name ?? "");
  const nameInvalid = nameChanged && !isFullName(cleanName);
  const usernameChanged = username !== user?.username;
  const formatError = usernameChanged ? aliasError(username) : "";
  // Si no se pudo consultar se deja guardar igual: el backend valida de nuevo.
  const usernameOk = !usernameChanged || (!formatError && (alias.status === "valid" || alias.status === "error"));
  const canSave = (nameChanged || usernameChanged) && !nameInvalid && usernameOk && !isSaving;

  const changeUsername = (raw: string) => {
    const next = nextAlias(username, raw);
    setUsername(next);
    setSaveError("");
    clearTimeout(timer.current);
    if (next !== user?.username && !aliasError(next)) timer.current = setTimeout(() => alias.checkAlias(next), CHECK_DELAY_MS);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave || !user || !token) return;
    setSaveError("");
    try {
      const saved = await save({
        ...(nameChanged && { name: cleanName }),
        ...(usernameChanged && { username }),
      });
      // Solo estos dos: la foto de esta respuesta puede venir sin firmar.
      login(token, { ...user, name: saved.name || cleanName, username: saved.username || username });
      onClose();
    } catch (error) {
      if (apiErrorStatus(error) === 409) alias.markTaken(username);
      else setSaveError(apiErrorMessage(error, "No pudimos guardar los cambios. Probá de nuevo."));
    }
  };

  // El propio también cuenta como disponible.
  const available = !usernameChanged || (!formatError && alias.status === "valid");
  const usernameHint =
    formatError || (available ? "Disponible" : alias.status === "taken" ? "Ese usuario ya existe" : alias.message || "Revisando…");
  const usernameWrong = usernameChanged && (!!formatError || ["taken", "invalid", "error"].includes(alias.status));

  const label = "mb-2 block px-1 font-display text-[10.5px] uppercase leading-none tracking-[0.06em] text-[rgba(245,245,247,0.55)]";
  const field = "name-sheet__field flex h-[52px] items-center rounded-2xl px-4 text-[16px]";
  const input = "h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none";
  const soft = "text-[#FF8A80]";

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title="Nombre y usuario"
      className="name-sheet"
      footer={
        <button
          type="submit"
          form={FORM_ID}
          disabled={!canSave}
          className="h-[54px] w-full rounded-[27px] bg-accent text-[16px] font-bold text-on-accent transition-[opacity,scale] duration-200 active:scale-[0.98] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isSaving ? "Guardando…" : "Guardar"}
        </button>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={(event) => void submit(event)} className="px-3 pb-4 pt-3">
        <label htmlFor="settings-name" className={label}>Nombre</label>
        <div className={field}>
          <input
            id="settings-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSaveError("");
            }}
            onBlur={() => setNameLeft(true)}
            autoComplete="name"
            autoCapitalize="words"
            maxLength={80}
            aria-invalid={nameLeft && nameInvalid ? true : undefined}
            aria-describedby={nameLeft && nameInvalid ? "settings-name-error" : undefined}
            className={input}
          />
        </div>
        {nameLeft && nameInvalid && (
          <p id="settings-name-error" role="alert" className={cn("m-0 px-1 pt-2 text-[13px]", soft)}>{FULL_NAME_ERROR}</p>
        )}

        <label htmlFor="settings-username" className={cn(label, "mt-5")}>Usuario</label>
        <div className={field}>
          <span aria-hidden="true" className="text-[rgba(245,245,247,0.45)]">@</span>
          <input
            id="settings-username"
            value={username}
            onChange={(event) => changeUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={ALIAS_MAX}
            aria-invalid={usernameWrong ? true : undefined}
            aria-describedby="settings-username-hint"
            className={input}
          />
        </div>
        <p
          id="settings-username-hint"
          role="status"
          className={cn(
            "m-0 flex min-h-[26px] items-center gap-1.5 px-1 pt-2 text-[13px]",
            available ? "text-[rgba(245,245,247,0.55)]" : usernameWrong ? soft : "text-ink-3",
          )}
        >
          {available && (
            <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
          {usernameHint}
        </p>
        <p className="m-0 px-1 pt-1.5 text-[12.5px] leading-snug tracking-[-0.01em] text-[rgba(245,245,247,0.55)]">
          Si cambiás tu usuario, tus crews y seguidores no se pierden.
        </p>
        {saveError && <p role="alert" className={cn("m-0 px-1 pt-2 text-[13px]", soft)}>{saveError}</p>}
      </form>
    </GlassSheet>
  );
}
