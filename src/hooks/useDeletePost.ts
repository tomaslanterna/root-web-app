import { useCallback, useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import { postsApi } from "@/services/posts";
import { POST_DELETED_EVENT, forgetLocalPost } from "@/lib/localPosts";

/** Mensaje para mostrar según la respuesta del backend; null si la publicación ya no está (cuenta como eliminada). */
export function deletePostErrorMessage(status?: number): string | null {
  if (status === 404) return null;
  if (status === 403) return "Solo podés eliminar tus publicaciones.";
  // 405: el backend todavía no tiene DELETE /v1/posts/{id}.
  if (status === 405) return "Todavía no se puede eliminar la publicación. Probá de nuevo más tarde.";
  return "No pudimos eliminar la publicación. Revisá tu conexión y probá de nuevo.";
}

/**
 * Eliminar una publicación propia. Al terminar la saca de las copias locales y avisa a las pantallas abiertas
 * (POST_DELETED_EVENT). Devuelve true si quedó eliminada.
 */
export function useDeletePost() {
  const [error, setError] = useState<string | null>(null);
  const { mutate, isLoading } = useMutation(postsApi.deletePost);

  const deletePost = useCallback(async (postId: string): Promise<boolean> => {
    setError(null);
    try {
      await mutate(postId);
    } catch (err) {
      const message = deletePostErrorMessage((err as { response?: { status?: number } }).response?.status);
      if (message) {
        setError(message);
        return false;
      }
    }
    forgetLocalPost(postId);
    window.dispatchEvent(new CustomEvent(POST_DELETED_EVENT, { detail: { id: postId } }));
    return true;
  }, [mutate]);

  return { deletePost, isDeleting: isLoading, error, clearError: () => setError(null) };
}
