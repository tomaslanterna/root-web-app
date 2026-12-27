"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { safeInternalPath } from "@/lib/kycRedirect";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { CommunityCover } from "@/components/communities/CommunityCover";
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

const glassRound =
  "glass flex size-11 shrink-0 items-center justify-center rounded-full text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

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
  const origin = safeInternalPath(searchParams.get("origin"));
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
      {/* Encabezado como el del chat de crew (iOS 26 / WhatsApp): volver redondo de vidrio y una cápsula con la portada,
          el nombre y los integrantes que abre la info. Debajo, Canal / Muro en un segmentado de vidrio. */}
      <header className="shrink-0 pt-[var(--root-safe-top)] md:pt-0">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 px-3 pt-2 pb-3 sm:px-6 lg:max-w-none lg:px-0">
          <SwipeBack onBack={goBack} />
          <button type="button" onClick={goBack} aria-label="Volver" className={glassRound}>
            <ChevronLeft className="size-6 -ml-0.5" aria-hidden="true" />
          </button>
          <div className="glass min-w-0 h-12 rounded-full">
            <button
              type="button"
              onClick={() => setIsInfoOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={isInfoOpen}
              aria-label={`Ver información de ${community.name}`}
              className="relative h-full max-w-full rounded-full pl-1.5 pr-4 flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="relative size-9 shrink-0 overflow-hidden rounded-full bg-surface-2">
                <CommunityCover coverImageUrl={community.coverImageUrl} category={community.category} sizes="36px" />
              </span>
              <span className="min-w-0 flex flex-col leading-tight">
                <h1 className="m-0 truncate text-[15px] font-bold text-ink">{community.name}</h1>
                <span className="truncate text-xs text-white/70">
                  {community.membersCount.toLocaleString("es-AR")} {community.membersCount === 1 ? "integrante" : "integrantes"}
                </span>
              </span>
            </button>
          </div>
        </div>

        <nav aria-label="Navegación de la comunidad" className="mx-auto w-full max-w-4xl px-3 pb-3 sm:px-6 lg:max-w-none lg:px-0">
          <div role="tablist" className="glass relative flex h-9 rounded-full p-[3px] !scale-100 md:w-72">
            <TabIndicator variant="pill" className="rounded-full bg-accent" />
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
                    "relative z-[1] flex-1 rounded-full text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                    isActive ? "text-on-accent" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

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
