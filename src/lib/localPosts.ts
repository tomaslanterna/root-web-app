import type { Post } from "@/types/posts";

/** Prefijo de las copias locales de publicaciones por perfil (`root_user_posts_<usuario>`). */
export const LOCAL_POSTS_PREFIX = "root_user_posts_";

/** Evento que avisa a las pantallas abiertas que se eliminó una publicación (`detail.id`). */
export const POST_DELETED_EVENT = "root:post-deleted";

/** Saca una publicación de todas las copias locales, para que no vuelva a aparecer en el perfil ni en su detalle. */
export function forgetLocalPost(id: string): void {
  if (typeof window === "undefined" || !id) return;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(LOCAL_POSTS_PREFIX)) continue;
    try {
      const posts: Post[] = JSON.parse(localStorage.getItem(key) || "[]");
      const kept = posts.filter((post) => post.id !== id);
      if (kept.length !== posts.length) localStorage.setItem(key, JSON.stringify(kept));
    } catch {
      // Copia rota: se deja como está.
    }
  }
}
