"use client";

import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useRrppTicketLinks } from "@/hooks/useRrpp";
import { LoginRequired } from "@/components/ui/LoginRequired";
import { RrppTicketLinksScreen } from "@/components/rrpp/RrppTicketLinksScreen";

/** /settings/rrpp-links: el link de entradas propio de un RRPP para cada evento donde es RRPP oficial. */
export default function RrppLinksPage() {
  const { user, isLoading: authLoading } = useAuth();
  const goBack = useBackNavigation("/settings");
  const links = useRrppTicketLinks(Boolean(user));

  if (!authLoading && !user) return <LoginRequired />;
  return <RrppTicketLinksScreen links={links} onBack={goBack} />;
}
