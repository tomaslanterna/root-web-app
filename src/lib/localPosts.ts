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

/**
 * La copia local de las publicaciones de un perfil. Es solo para cuando el backend no contestó: si contestó
 * (`answered`), manda lo que dijo y la copia se borra. Antes se sumaba siempre, y una foto borrada o moderada seguía
 * apareciendo en ese teléfono.
 */
export function takeLocalPosts(username: string, answered: boolean): Post[] {
  if (typeof window === "undefined") return [];
  const key = LOCAL_POSTS_PREFIX + username;
  try {
    if (answered) {
      localStorage.removeItem(key);
      return [];
    }
    const posts = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(posts) ? posts : [];
  } catch {
    return [];
  }
}

/** Al cerrar sesión: la próxima cuenta que use este teléfono no tiene que ver esas fotos. */
export function forgetAllLocalPosts(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) if (key?.startsWith(LOCAL_POSTS_PREFIX)) localStorage.removeItem(key);
  } catch {
    // Storage no disponible.
  }
}
