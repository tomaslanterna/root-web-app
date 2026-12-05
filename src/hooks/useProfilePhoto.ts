import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { usersApi } from "@/services/users";
import type { AuthUser } from "@/types/auth";
import { isValidImageUrl } from "@/lib/utils";

type ApiErrorBody = { message?: string; error?: string } | undefined;

/**
 * Cambiar o quitar la foto de perfil de la cuenta con sesión. Al terminar actualiza el usuario de la sesión
 * (así la foto cambia en toda la app) y devuelve el usuario nuevo.
 */
export function useProfilePhoto() {
  const { user, token, login } = useAuth();

  const { mutate: uploadMutate, isLoading: uploading } = useMutation(usersApi.updateAvatar, {
    onSuccess: (res) => {
      if (user && token) login(token, { ...user, ...res });
    },
  });
  const { mutate: removeMutate, isLoading: removing } = useMutation(usersApi.removeAvatar, {
    onSuccess: (res) => {
      if (user && token) login(token, { ...user, ...res, avatarUrl: undefined });
    },
  });

  /** Sube la foto (ya comprimida a JPEG). Si falla, tira un Error con un mensaje para mostrar. */
  const uploadPhoto = useCallback(async (file: File): Promise<AuthUser> => {
    try {
      return await uploadMutate(file);
    } catch (err) {
      const e = err as { response?: { data?: ApiErrorBody }; message?: string };
      throw new Error(e.response?.data?.error || e.response?.data?.message || e.message || "Error al guardar la foto.");
    }
  }, [uploadMutate]);

  /** Quita la foto. Si falla, tira un Error con un mensaje para mostrar. */
  const removePhoto = useCallback(async (): Promise<AuthUser> => {
    try {
      return await removeMutate(undefined);
    } catch (err) {
      const e = err as { response?: { status?: number; data?: ApiErrorBody } };
      const status = e.response?.status;
      throw new Error(
        status === 404 || status === 405
          ? "Todavía no se puede quitar la foto. Probá de nuevo más tarde."
          : e.response?.data?.message || e.response?.data?.error || "No pudimos quitar la foto. Probá de nuevo.",
      );
    }
  }, [removeMutate]);

  return { uploadPhoto, removePhoto, uploading, removing };
}

/**
 * URL de tu foto de perfil para mostrarla mientras `enabled` (por ejemplo, con la hoja abierta).
 *
 * La sesión no sirve para esto: el login (email, Google, Apple) devuelve `avatarUrl` como la clave de S3 sin convertir
 * en URL, y aunque sea una URL, es firmada y vence a los 7 días. Por eso se pide `GET /v1/users/{username}`, que
 * devuelve la URL lista, y de paso se guarda en la sesión para que el resto de la app también la tenga.
 * `known` es una URL que ya se tiene (la que muestra el perfil): se usa mientras llega la nueva.
 */
export function useCurrentProfilePhoto(enabled: boolean, known?: string): string {
  const { user, token, login } = useAuth();
  const username = user?.username;
  const [fetched, setFetched] = useState<{ username: string; url: string } | null>(null);
  // Lo último de la sesión, para guardar la URL nueva sin depender de la sesión del momento en que se pidió.
  const session = useRef({ user, token, login });
  useEffect(() => {
    session.current = { user, token, login };
  }, [user, token, login]);

  // Al cerrar se olvida: la próxima vez se vuelve a pedir (después de cambiarla o quitarla la anterior ya no vale).
  if (!enabled && fetched) setFetched(null);

  useEffect(() => {
    if (!enabled || !username) return;
    let active = true;
    usersApi
      .getUserProfile(username)
      .then((data: { user?: AuthUser }) => {
        if (!active) return;
        const url = data?.user?.avatarUrl?.trim() ?? "";
        setFetched({ username, url });
        // Una sola vez por pedido: la URL nueva pasa a la sesión (si sigue siendo la misma cuenta).
        const { user: current, token: currentToken, login: save } = session.current;
        if (current && currentToken && current.username === username && isValidImageUrl(url) && url !== current.avatarUrl) {
          save(currentToken, { ...current, avatarUrl: url });
        }
      })
      .catch(() => undefined); // Sin red: queda la que ya se tenía.
    return () => {
      active = false;
    };
  }, [enabled, username]);

  if (fetched && fetched.username === username) {
    if (isValidImageUrl(fetched.url)) return fetched.url;
    if (!fetched.url) return ""; // No tiene foto.
  }
  if (isValidImageUrl(known)) return known.trim();
  return isValidImageUrl(user?.avatarUrl) ? user.avatarUrl.trim() : "";
}
