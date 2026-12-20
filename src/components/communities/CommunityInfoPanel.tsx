"use client";

import { useState } from "react";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Crown,
  Loader2,
  MessageSquare,
  ShieldAlert,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CommunityCover } from "./CommunityCover";
import { CommunityCoverEditor } from "./CommunityCoverEditor";
import { CommunityLockedContent } from "./CommunityLockedContent";
import { CommunityModeration } from "./CommunityModeration";
import { MembersList } from "./MembersList";
import { PromotedEvents } from "./PromotedEvents";
import type { Community } from "@/types/communities";
import { INFO_LABEL, INFO_ROW, INFO_SECTION, INFO_TILE } from "./infoStyles";

interface CommunityInfoPanelProps {
  isOpen: boolean;
  onClose: () => void;
  community: Community;
  isRRPP: boolean;
  isMember: boolean;
  isGuest: boolean;
  isLoggedIn: boolean;
  isAuthLoading: boolean;
  isChangingMembership: boolean;
  hasMembershipError: boolean;
  isMuting: boolean;
  hasMuteError: boolean;
  isContacting: boolean;
  canContact: boolean;
  onChangeMembership: () => void;
  onToggleMuted: () => void;
  onContact: () => void;
  /** Cambiar (o con null quitar) la portada. Solo para quien gestiona la comunidad (`isRRPP`). */
  onSaveCover?: (image: File | null) => Promise<unknown>;
  isSavingCover?: boolean;
  coverError?: unknown;
}

export function CommunityInfoPanel({
  isOpen,
  onClose,
  community,
  isRRPP,
  isMember,
  isGuest,
  isLoggedIn,
  isAuthLoading,
  isChangingMembership,
  hasMembershipError,
  isMuting,
  hasMuteError,
  isContacting,
  canContact,
  onChangeMembership,
  onToggleMuted,
  onContact,
  onSaveCover,
  isSavingCover = false,
  coverError,
}: CommunityInfoPanelProps) {
  const [showModeration, setShowModeration] = useState(false);
  const canContactRrpp = Boolean(community.contact && canContact);
  // Portada 5:2, igual que en la tarjeta del listado (estándar en src/lib/communityCover.ts).
  const coverImage = (
    <CommunityCover
      coverImageUrl={community.coverImageUrl}
      category={community.category}
      sizes="(min-width: 768px) 432px, 100vw"
      className="opacity-75"
    />
  );
  const coverOverlay = (
    <>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-black/15 to-transparent" />
      <div className="pointer-events-none absolute inset-x-4 bottom-4">
        {community.category && (
          <p className="text-[12px] font-semibold text-[#D4FF00]">{community.category}</p>
        )}
        <h2
          id="community-overview-heading"
          className="mt-0.5 line-clamp-2 text-[22px] font-bold leading-tight text-white"
        >
          {community.name}
        </h2>
      </div>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Información de ${community.name}`}
      presentation="screen"
      header={
        // Como la info de la crew: título centrado y cerrar en un botón redondo de vidrio, sin línea abajo.
        <div className="relative flex h-14 items-center justify-center px-14">
          <p className="m-0 truncate text-[15px] font-semibold text-white">Info de la comunidad</p>
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar información de la comunidad"
            className="glass flex size-10 items-center justify-center rounded-full text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4FF00]"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          </div>
        </div>
      }
    >
      <div className="space-y-7 pb-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-reduce:transform-none motion-reduce:transition-none">
        <section aria-labelledby="community-overview-heading" className="space-y-5">
          {isRRPP && onSaveCover ? (
            <CommunityCoverEditor
              cover={coverImage}
              hasCustomCover={Boolean(community.coverImageUrl?.trim())}
              isSaving={isSavingCover}
              error={coverError}
              onSave={onSaveCover}
            >
              {coverOverlay}
            </CommunityCoverEditor>
          ) : (
            <div className="relative aspect-[5/2] overflow-hidden rounded-[1.75rem] bg-[#111318]">
              {coverImage}
              {coverOverlay}
            </div>
          )}

          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="m-0 text-sm text-white/60">
              {[
                `${community.membersCount.toLocaleString("es-AR")} ${community.membersCount === 1 ? "integrante" : "integrantes"}`,
                community.zone,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {isRRPP ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#D4FF00]/12 px-2.5 py-1 text-[12px] font-semibold text-[#D4FF00]">
                <Crown className="size-3.5" aria-hidden="true" /> Administrás esta comunidad
              </span>
            ) : isMember ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[12px] font-semibold text-emerald-300">
                <CheckCircle2 className="size-3.5" aria-hidden="true" /> Sos miembro
              </span>
            ) : null}
          </div>

          {!isMember && !isRRPP && (
            <button
              type="button"
              onClick={onChangeMembership}
              disabled={isChangingMembership || isAuthLoading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-on-accent transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {isChangingMembership ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="size-4" aria-hidden="true" />
              )}
              {isLoggedIn ? "Unirme a la comunidad" : "Iniciá sesión para unirte"}
            </button>
          )}

          {(isMember || canContactRrpp || isRRPP) && (
            <div className="flex gap-2.5">
              {isMember && (
                <button
                  type="button"
                  onClick={onToggleMuted}
                  disabled={isMuting}
                  aria-pressed={community.muted}
                  className={INFO_TILE}
                >
                  {community.muted ? (
                    <BellOff className="size-5 text-white/60" aria-hidden="true" />
                  ) : (
                    <Bell className="size-5 text-[#D4FF00]" aria-hidden="true" />
                  )}
                  {community.muted ? "Silenciada" : "Avisos"}
                </button>
              )}
              {canContactRrpp && (
                <button type="button" onClick={onContact} disabled={isContacting} className={INFO_TILE}>
                  {isContacting ? (
                    <Loader2 className="size-5 animate-spin text-[#D4FF00]" aria-hidden="true" />
                  ) : (
                    <MessageSquare className="size-5 text-[#D4FF00]" aria-hidden="true" />
                  )}
                  Escribir al RRPP
                </button>
              )}
              {isRRPP && (
                <button
                  type="button"
                  onClick={() => setShowModeration((current) => !current)}
                  aria-expanded={showModeration}
                  className={INFO_TILE}
                >
                  <ShieldAlert className="size-5 text-[#D4FF00]" aria-hidden="true" />
                  Moderación
                </button>
              )}
            </div>
          )}

          {(hasMembershipError || hasMuteError) && (
            <p role="alert" className="m-0 text-center text-xs font-semibold text-red-400">
              No pudimos actualizar la comunidad. Intentá nuevamente.
            </p>
          )}

          {isRRPP && showModeration && <CommunityModeration communityId={community.id} />}

          <div className="flex flex-col gap-2">
            <h3 className={INFO_LABEL}>Acerca de</h3>
            <p className={`${INFO_SECTION} m-0 px-4 py-3.5 text-[15px] leading-relaxed text-white/85`}>
              {community.description || "Esta comunidad todavía no agregó una descripción."}
            </p>
          </div>
        </section>

        <section aria-labelledby="community-events-heading" >
          <h2 id="community-events-heading" className="sr-only">
            Eventos de la comunidad
          </h2>
          {isGuest ? (
            <CommunityLockedContent
              sectionName="los Eventos Promocionados"
              membersCount={community.membersCount}
              onJoin={onChangeMembership}
              isJoining={isChangingMembership}
              onViewMembers={() => undefined}
              isLoggedIn={isLoggedIn}
              showMembersActions={false}
            />
          ) : (
            <PromotedEvents
              communityId={community.id}
              isRRPP={isRRPP}
              isMember={isMember}
            />
          )}
        </section>

        <section aria-labelledby="community-members-heading" >
          <h2 id="community-members-heading" className="sr-only">
            Miembros de la comunidad
          </h2>
          <MembersList
            communityId={community.id}
            community={community}
            isRRPP={isRRPP}
            isGuest={isGuest}
          />
        </section>

        {isMember && !isRRPP && (
          // Como "Salir del grupo" de WhatsApp: al final, en rojo.
          <button
            type="button"
            onClick={onChangeMembership}
            disabled={isChangingMembership || isAuthLoading}
            className={`${INFO_SECTION} ${INFO_ROW} w-full text-left text-[15px] font-medium text-red-400 disabled:opacity-60`}
          >
            {isChangingMembership ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <UserMinus className="size-5" aria-hidden="true" />
            )}
            Salir de la comunidad
          </button>
        )}
      </div>
    </Modal>
  );
}
