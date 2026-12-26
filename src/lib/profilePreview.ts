/** Datos de un perfil para la vista previa de su link (`app/profile/[username]/layout.tsx`). Corre en el servidor. */

/** Quien arma vistas previas: iMessage y la hoja de compartir de iOS se presentan como facebookexternalhit y Twitterbot. */
export function isLinkPreviewBot(userAgent: string | null): boolean {
  return /facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|instagram.*bot/i.test(userAgent ?? "");
}

export interface ProfilePreview {
  name: string;
  avatarUrl?: string;
}

/** null si no existe o no se pudo leer a tiempo: el link se comparte igual, solo con el usuario. */
export async function fetchProfilePreview(username: string): Promise<ProfilePreview | null> {
  const backend = process.env.NEXT_PUBLIC_BACKEND_API_URL || process.env.BACKEND_PUBLIC_API_URL;
  if (!backend) return null;
  try {
    const response = await fetch(`${backend.replace(/\/$/, "")}/v1/users/${encodeURIComponent(username)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const { user } = (await response.json()) as { user?: { name?: string; avatarUrl?: string } };
    if (!user?.name) return null;
    const avatarUrl = user.avatarUrl?.startsWith("https://") ? user.avatarUrl : undefined;
    return { name: user.name, avatarUrl };
  } catch {
    return null;
  }
}
