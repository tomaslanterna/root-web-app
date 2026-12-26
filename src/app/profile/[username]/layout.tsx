import type { ReactNode } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { fetchProfilePreview, isLinkPreviewBot } from "@/lib/profilePreview";

interface ProfileLayoutProps {
  children: ReactNode;
  params: Promise<{ username: string }>;
}

/**
 * Vista previa del link de un perfil (hoja de compartir de iOS, iMessage, WhatsApp, Instagram): foto, nombre y @usuario.
 * El perfil se pide al backend solo cuando lee la página quien arma esa vista previa: así abrir la app no suma un
 * pedido por persona.
 */
export async function generateMetadata({ params }: ProfileLayoutProps): Promise<Metadata> {
  const username = decodeURIComponent((await params).username);
  const profile = isLinkPreviewBot((await headers()).get("user-agent")) ? await fetchProfilePreview(username) : null;
  const title = profile?.name ? `${profile.name} (@${username})` : `@${username}`;
  const description = "Mirá su perfil en root.";
  const images = profile?.avatarUrl ? [{ url: profile.avatarUrl, alt: title }] : undefined;
  return {
    title: `${title} | Root`,
    description,
    openGraph: { type: "profile", siteName: "root", title, description, username, images },
    twitter: { card: "summary", title, description, images },
  };
}

export default function ProfileLayout({ children }: ProfileLayoutProps) {
  return children;
}
