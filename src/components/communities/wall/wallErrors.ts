import type { AxiosError } from "axios";

/** Mensaje para el usuario cuando falla publicar o comentar en el muro. */
export function wallErrorMessage(error: unknown, what: "publicación" | "comentario"): string {
  const status = (error as AxiosError | undefined)?.response?.status;
  if (status === 422) return `Tu ${what} infringe las normas de la comunidad. Revisala y probá de nuevo.`;
  if (status === 403) return "Tenés que ser miembro de la comunidad para participar en el muro.";
  if (status === 404) return "Esta publicación ya no está disponible.";
  if (status === 400) return what === "publicación" ? "La publicación puede tener hasta 2000 caracteres." : "El comentario puede tener hasta 1000 caracteres.";
  return `No pudimos enviar tu ${what}. Intentá nuevamente.`;
}
