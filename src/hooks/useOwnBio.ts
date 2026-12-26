"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { loadScreenData, readScreenData, writeScreenData } from "@/lib/screenData";
import { usersApi } from "@/services/users";
import type { AuthUser } from "@/types/auth";

/** Lo que guarda la pantalla de Perfil para el propio (ver `OwnProfileSnapshot`). */
type ProfileSnapshot = { user: AuthUser };

/**
 * La bio propia, leída del perfil (la sesión guardada no la trae). `supported` es true recién cuando el backend manda
 * la clave `bio`: uno anterior ignoraría el dato al guardar y parecería que se guardó.
 */
export function useOwnBio() {
  const { user } = useAuth();
  const username = user?.username;
  const key = user ? `own-bio:${user.id}` : null;
  // undefined = todavía no se sabe o el backend no la soporta.
  const [bio, setBio] = useState<string | undefined>(() => (key ? readScreenData<string>(key) : undefined));
  const { mutate, isLoading: isSaving } = useMutation(usersApi.updateMe);

  useEffect(() => {
    if (!username || !key) return;
    let cancelled = false;
    loadScreenData<ProfileSnapshot>(`profile-request:${username}`, () => usersApi.getUserProfile(username))
      .then(({ user: profile }) => {
        if (cancelled || profile?.bio === undefined) return;
        writeScreenData(key, profile.bio ?? "");
        setBio(profile.bio ?? "");
      })
      .catch(() => undefined); // Sin red la fila no aparece, o queda lo último que se vio.
    return () => {
      cancelled = true;
    };
  }, [username, key]);

  /** Guarda la bio ("" la borra). Lanza si el backend la rechaza. */
  const saveBio = useCallback(
    async (next: string) => {
      const saved = (await mutate({ bio: next })).bio ?? "";
      setBio(saved);
      if (!user) return;
      writeScreenData(`own-bio:${user.id}`, saved);
      // Perfil la muestra desde el primer cuadro, sin esperar a su pedido.
      const snapshot = readScreenData<ProfileSnapshot>(`profile:${user.id}`);
      if (snapshot) writeScreenData(`profile:${user.id}`, { ...snapshot, user: { ...snapshot.user, bio: saved || null } });
    },
    [mutate, user],
  );

  return { supported: bio !== undefined, bio: bio ?? "", saveBio, isSaving };
}
