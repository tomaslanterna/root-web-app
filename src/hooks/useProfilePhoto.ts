import { useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { usersApi } from "@/services/users";
import type { AuthUser } from "@/types/auth";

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
