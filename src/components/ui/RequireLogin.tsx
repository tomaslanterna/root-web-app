"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { LoginRequired } from "@/components/ui/LoginRequired";

/** Para layouts de pantallas que no tienen sentido sin sesión (configuración, publicar, KYC...). */
export function RequireLogin({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) return <LoginRequired />;
  return <>{children}</>;
}
