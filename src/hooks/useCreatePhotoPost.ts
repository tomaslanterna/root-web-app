"use client";

import { useCallback } from "react";
import { useMutation } from "@/hooks/useMutation";
import { useAuth } from "@/context/AuthContext";
import { postsApi } from "@/services/posts";
import { getPostDetail } from "@/services/postDetail";
import type { Post } from "@/types/posts";

export interface CreatePhotoPostInput {
  /** Foto ya recortada y en JPEG. */
  image: File;
  caption: string;
  /** URL local de la foto, para mostrarla si el servidor todavía no devuelve una. */
  localPreviewUrl?: string;
}

function errorMessage(err: unknown, fallback: string) {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error || e?.message || fallback;
}

/** Sube la foto, crea la publicación y devuelve el post listo para mostrar en la grilla. */
export function useCreatePhotoPost() {
  const { user } = useAuth();

  const create = useCallback(
    async ({ image, caption, localPreviewUrl }: CreatePhotoPostInput): Promise<Post> => {
      let uploaded;
      try {
        uploaded = await postsApi.uploadPostImage(image);
      } catch (err) {
        throw new Error(`No pudimos subir la foto: ${errorMessage(err, "error de conexión")}`);
      }

      let created: Partial<Post>;
      try {
        created = await postsApi.createPhotoPost(caption.trim(), uploaded.key);
      } catch (err) {
        throw new Error(`No pudimos publicar la foto: ${errorMessage(err, "error del servidor")}`);
      }

      // La grilla necesita una URL que se pueda mostrar (no la clave del archivo).
      let imageUrl = uploaded.url || localPreviewUrl || "";
      if (created.headerImageUrl?.startsWith("http")) {
        imageUrl = created.headerImageUrl;
      } else if (created.id) {
        try {
          const detail = await getPostDetail(created.id);
          if (detail?.headerImageUrl?.startsWith("http")) imageUrl = detail.headerImageUrl;
        } catch {
          // Se queda con la URL que ya tenemos.
        }
      }

      return {
        id: created.id || `post_${Date.now()}`,
        authorId: created.authorId || user?.id || "user_me",
        authorName: created.authorName || user?.name || user?.username || "Usuario",
        authorUsername: created.authorUsername || user?.username,
        authorAvatar: created.authorAvatar || user?.avatarUrl,
        content: created.content ?? caption.trim(),
        headerImageUrl: imageUrl,
        timestamp: created.timestamp || new Date().toISOString(),
        likesCount: created.likesCount || 0,
      };
    },
    [user],
  );

  const mutation = useMutation<Post, CreatePhotoPostInput>(create);
  return {
    createPost: mutation.mutate,
    isPublishing: mutation.isLoading,
    error: mutation.error ? mutation.error.message : null,
  };
}
