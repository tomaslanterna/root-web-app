"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Info } from "lucide-react";
import { CommunityDetailSkeleton } from "@/components/communities/CommunityDetailSkeleton";
import { BroadcastChannel } from "@/components/communities/BroadcastChannel";
import { CommunityInfoPanel } from "@/components/communities/CommunityInfoPanel";
import { CommunityWall } from "@/components/communities/CommunityWall";
import { CommunityLockedContent } from "@/components/communities/CommunityLockedContent";
import { Button } from "@/components/ui/Button";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { useAuth } from "@/context/AuthContext";
import {
  useCommunityDetail,
  useCommunityRole,
} from "@/hooks/useCommunities";
import { useCommunityContact } from "@/hooks/useCommunityModeration";
import type { CommunityTab } from "@/types/communities";
import { cn } from "@/lib/utils";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { loginHref } from "@/lib/loginDestination";

interface CommunityDetailPageProps {
  params: Promise<{ id: string }>;
}

const stripButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-accent";

// Canal primero: es la pestaña que se abre por defecto (anuncios del equipo; ahí llevan las notificaciones). Antes
// "Muro" estaba primera pero se abría "Canal" y parecía un error.
const TABS: { id: CommunityTab; label: string }[] = [
  { id: "channel", label: "Canal" },
  { id: "wall", label: "Muro" },
];

export default function CommunityDetailPage({ params }: CommunityDetailPageProps) {
  const { id } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const origin = searchParams.get("origin");
  const tabParam = searchParams.get("tab");

  const { user, isLoading: isAuthLoading } = useAuth();
  const {
    community,
    refresh,
    membership,
    isLoading,
    isChangingMembership,
    error,
    membershipError,
    setMuted,
    isMuting,
    muteError,
    saveCover,
    isSavingCover,
    coverError,
  } = useCommunityDetail(id);

  const contact = useCommunityContact();

  // Active navigation tab
  const [activeTab, setActiveTab] = useState<CommunityTab>(
    tabParam === "wall" ? "wall" : "channel",
  );
  const [isInfoOpen, setIsInfoOpen] = useState(
    tabParam === "events" || tabParam === "members",
  );

  // Role resolution
  const { isRRPP, isMember, isGuest } = useCommunityRole(community, user);

  // Volver de verdad en el historial (si no, desde el buscador quedaba un bucle evento ↔ buscador);
  // `origin` solo se usa si se entró directo, sin pantalla previa en la app. Va antes de los return de carga y
  // error: si no, al llegar la comunidad cambiaba la cantidad de hooks entre renders.
  const goBack = useBackNavigation(origin || "/communities");

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  const changeMembership = () => {
    if (!user) {
      router.push(loginHref());
      return;
    }
    if (!community) return;
    void membership(community.isMember ? "leave" : "join").catch(() => undefined);
  };

  if (isLoading && !community) {
    return <CommunityDetailSkeleton />;
  }

  if (!community) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-bg p-6 text-center text-ink">
        <p className="text-lg font-semibold">
          {error
            ? "No pudimos cargar esta comunidad"
            : "Comunidad no encontrada"}
        </p>
        <div className="mt-4 flex gap-2">
          {error && (
            <Button
              size="sm"
              onClick={() => void refresh().catch(() => undefined)}
            >
              Reintentar
            </Button>
          )}
          <Link
            href="/communities"
            className="h-11 px-4 rounded-control bg-surface-2 border border-line-strong text-sm font-semibold flex items-center"
          >
            Volver
          </Link>
        </div>
      </div>
    );
  }

  // La pantalla no scrollea: arriba la franja (volver + info) y las tabs; lo que scrollea es el contenido de cada
  // tab, y la caja para escribir queda fija abajo.
  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-bg text-ink md:h-[calc(100dvh-6rem)]">
      <header className="shrink-0 pt-[var(--root-safe-top)] md:pt-0">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center gap-2 px-2 sm:px-4 lg:max-w-none lg:px-0">
          <SwipeBack onBack={goBack} />
          <button type="button" onClick={goBack} aria-label="Volver" className={stripButton}>
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="m-0 min-w-0 flex-1 truncate text-center text-base font-semibold">{community.name}</h1>
          <button
            type="button"
            onClick={() => setIsInfoOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isInfoOpen}
            aria-label={`Ver información de ${community.name}`}
            className={stripButton}
          >
            <Info className="size-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <nav aria-label="Navegación de la comunidad" className="mx-auto w-full max-w-4xl shrink-0 px-4 pb-3 sm:px-6 lg:max-w-none lg:px-0">
        <div role="tablist" className="relative flex p-[2px] rounded-lg bg-surface border border-line">
          <TabIndicator variant="pill" />
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                aria-controls={`community-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative z-[1] h-7 flex-1 rounded-[6px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                  isActive ? "text-bg" : "text-ink-2 hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <main className="flex min-h-0 w-full flex-1 flex-col">
        {TABS.map((tab) =>
          activeTab === tab.id ? (
            <div key={tab.id} id={`community-tab-${tab.id}`} role="tabpanel" aria-label={tab.label} className="flex min-h-0 flex-1 flex-col">
              {isGuest ? (
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <div className="mx-auto w-full max-w-4xl px-4 pb-[calc(1.5rem+var(--root-safe-bottom))] sm:px-6 lg:max-w-none lg:px-0">
                    <CommunityLockedContent
                      sectionName={tab.id === "channel" ? "el Canal de Difusión" : "el Muro de Publicaciones"}
                      membersCount={community.membersCount}
                      onJoin={changeMembership}
                      isJoining={isChangingMembership}
                      onViewMembers={() => setIsInfoOpen(true)}
                      isLoggedIn={Boolean(user)}
                    />
                  </div>
                </div>
              ) : tab.id === "channel" ? (
                <BroadcastChannel
                  communityId={community.id}
                  communityName={community.name}
                  isRRPP={isRRPP}
                  isMember={isMember}
                />
              ) : (
                <CommunityWall communityId={community.id} isRRPP={isRRPP} isMember={isMember} />
              )}
            </div>
          ) : null,
        )}
      </main>

      <CommunityInfoPanel
        isOpen={isInfoOpen}
        onClose={() => setIsInfoOpen(false)}
        community={community}
        isRRPP={isRRPP}
        isMember={isMember}
        isGuest={isGuest}
        isLoggedIn={Boolean(user)}
        isAuthLoading={isAuthLoading}
        isChangingMembership={isChangingMembership}
        hasMembershipError={Boolean(membershipError)}
        isMuting={isMuting}
        hasMuteError={Boolean(muteError)}
        isContacting={contact.isLoading}
        canContact={Boolean(community.contact && community.contact.id !== user?.id)}
        onChangeMembership={changeMembership}
        onToggleMuted={() => void setMuted(!community.muted).catch(() => undefined)}
        onContact={() => {
          if (!user) {
            router.push(loginHref());
            return;
          }
          if (!community.contact || community.contact.id === user.id) return;
          void contact
            .mutate(community.contact.id)
            .then((chat) => router.push(`/chat/${chat.id}`))
            .catch(() => undefined);
        }}
        onSaveCover={saveCover}
        isSavingCover={isSavingCover}
        coverError={coverError}
      />
    </div>
  );
}
