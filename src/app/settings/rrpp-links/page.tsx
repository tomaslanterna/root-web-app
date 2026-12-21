"use client";

import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useRrppTicketLinks } from "@/hooks/useRrpp";
import { LoginRequired } from "@/components/ui/LoginRequired";
import { RrppTicketLinksScreen } from "@/components/rrpp/RrppTicketLinksScreen";
import { rrppTicketLinksMode } from "@/lib/rrppPermissions";

/**
 * /settings/rrpp-links: un RRPP edita su link de entradas en cada evento donde es RRPP oficial; un ADMIN, el de cada
 * RRPP oficial de los próximos eventos.
 */
export default function RrppLinksPage() {
  const { user, isLoading: authLoading } = useAuth();
  const goBack = useBackNavigation("/settings");
  const mode = rrppTicketLinksMode(user);
  const links = useRrppTicketLinks(mode);

  if (!authLoading && !user) return <LoginRequired />;
  return <RrppTicketLinksScreen mode={mode ?? "mine"} links={links} onBack={goBack} />;
}
