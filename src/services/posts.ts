import { api } from "@/lib/api";
import { FeedsResponse, FetchFeedsParams, Post } from "@/types/posts";

export interface UploadedPostImage {
  /** Clave del archivo que se guarda en el post (`header_image_url`). */
  key: string;
  /** URL firmada para mostrarla enseguida, si la API la devuelve. */
  url?: string;
}

export const postsApi = {
  getFeeds: async (params: FetchFeedsParams): Promise<FeedsResponse> => {
    const { data } = await api.get("/v1/posts", { params });
    return data;
  },

  createPost: async (content: string, communityId?: string): Promise<any> => {
    const { data } = await api.post("/v1/posts", { content, communityId });
    return data;
  },

  /** Sube la foto de una publicación y devuelve la clave guardada en el servidor. */
  uploadPostImage: async (file: File): Promise<UploadedPostImage> => {
    const formData = new FormData();
    formData.append("image", file);
    const { data } = await api.post<{ key?: string; url?: string } | string>("/v1/posts/image", formData);
    if (typeof data === "string" && data) return { key: data };
    if (data && typeof data === "object" && data.key) return { key: data.key, url: data.url || undefined };
    throw new Error("El servidor no devolvió la foto subida.");
  },

  /** Crea una publicación con foto en el perfil del usuario. */
  createPhotoPost: async (content: string, imageKey: string): Promise<Partial<Post>> => {
    const { data } = await api.post<Partial<Post>>("/v1/posts", {
      content,
      header_image_url: imageKey,
    });
    return data ?? {};
  },

  likePost: async (postId: string): Promise<any> => {
    const { data } = await api.post(`/v1/posts/${postId}/like`);
    return data;
  },

  /** Elimina una publicación propia (`DELETE /v1/posts/{id}`, 204). 403 si es de otra persona, 404 si ya no existe. */
  deletePost: async (postId: string): Promise<void> => {
    await api.delete(`/v1/posts/${encodeURIComponent(postId)}`);
  },

  commentPost: async (postId: string, content: string): Promise<any> => {
    const { data } = await api.post(`/v1/posts/${postId}/comments`, { content });
    return data;
  }
};
