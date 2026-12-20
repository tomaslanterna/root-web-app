"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ChevronRight,
  Crown,
  Loader2,
  Search,
  UserX,
  ShieldAlert,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/context/AuthContext";
import { useCommunityMembers } from "@/hooks/useCommunities";
import type { Community, CommunityMember } from "@/types/communities";
import { cn } from "@/lib/utils";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { INFO_LABEL, INFO_ROW, INFO_SECTION } from "./infoStyles";

interface MembersListProps {
  communityId: string;
  community?: Community | null;
  isRRPP: boolean;
  isGuest: boolean;
}

export function MembersList({
  communityId,
  community,
  isRRPP,
  isGuest,
}: MembersListProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const {
    members,
    totalCount,
    searchQuery,
    setSearchQuery,
    isLoading,
    isRemoving,
    error,
    loadMembers,
    removeMember,
  } = useCommunityMembers(communityId, community);

  const [memberToKick, setMemberToKick] = useState<CommunityMember | null>(null);
  const currentCommunityUrl = `${pathname}${searchParams.size > 0 ? `?${searchParams.toString()}` : ""}`;

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const confirmKick = async () => {
    if (!memberToKick) return;
    await removeMember(memberToKick.id);
    setMemberToKick(null);
  };

  return (
    <section className="flex flex-col gap-2">
      <h3 className={INFO_LABEL}>
        {totalCount.toLocaleString("es-AR")} {totalCount === 1 ? "integrante" : "integrantes"}
      </h3>

      {/* Buscador en píldora de vidrio, como el de Chats. */}
      <label className="glass flex h-10 items-center gap-2 rounded-full px-3.5">
        <Search className="size-4 shrink-0 text-white/50" aria-hidden="true" />
        <span className="sr-only">Buscar integrantes</span>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-white outline-none placeholder:text-white/45"
        />
      </label>

      {error && (
        <p role="alert" className="m-0 px-1 text-xs text-red-400">
          {error}
        </p>
      )}

      {isLoading && members.length === 0 ? (
        <div className={`${INFO_SECTION} flex justify-center py-8`}>
          <Loader2 className="size-6 animate-spin text-[#D4FF00]" aria-label="Cargando integrantes" />
        </div>
      ) : members.length === 0 ? (
        <p className={`${INFO_SECTION} m-0 px-4 py-4 text-sm text-white/50`}>
          {searchQuery ? `No encontramos a nadie con "${searchQuery}".` : "Todavía no hay integrantes."}
        </p>
      ) : (
        <ul className={`${INFO_SECTION} m-0 list-none divide-y divide-white/[0.06] p-0`}>
          {members.map((member) => {
            const memberRoleUpper = member.role?.toUpperCase();
            const isMemberRRPP =
              memberRoleUpper === "RRPP" ||
              memberRoleUpper === "ADMIN" ||
              (community?.prOwnerId && community.prOwnerId === member.id) ||
              (community?.contact?.id && community.contact.id === member.id);

            const isSelf = Boolean(user && member.id === user.id);
            const canKick = isRRPP && !isMemberRRPP && !isSelf;

            return (
              <li key={member.id} className="flex items-center">
                <Link
                  href={`/profile/${encodeURIComponent(member.username)}?from=communities&returnTo=${encodeURIComponent(currentCommunityUrl)}`}
                  aria-label={`Ver perfil de ${member.name}`}
                  className={cn(INFO_ROW, "min-w-0 flex-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4FF00]/70")}
                >
                  <Avatar src={member.avatarUrl} fallback={member.name} name={member.name} className="shrink-0" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-1 text-[15px] font-medium text-white">
                      <span className="truncate">{isSelf ? "Vos" : member.name}</span>
                      {member.isKycVerified && <VerifiedBadge />}
                    </span>
                    <span className="truncate text-xs text-white/45">@{member.username}</span>
                  </span>
                  {isMemberRRPP && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#D4FF00]/12 px-2 py-0.5 text-[11px] font-semibold text-[#D4FF00]">
                      <Crown className="size-3" aria-hidden="true" /> RRPP
                    </span>
                  )}
                  {!canKick && !isMemberRRPP && <ChevronRight className="size-4 shrink-0 text-white/30" aria-hidden="true" />}
                </Link>

                {canKick && (
                  <button
                    type="button"
                    disabled={isRemoving === member.id}
                    onClick={() => setMemberToKick(member)}
                    title="Expulsar de la comunidad"
                    aria-label={`Expulsar a ${member.name}`}
                    className="mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-red-500/15 hover:text-red-400"
                  >
                    {isRemoving === member.id ? (
                      <Loader2 className="size-4 animate-spin text-red-400" aria-hidden="true" />
                    ) : (
                      <UserX className="size-4" aria-hidden="true" />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Confirmation Modal to Kick Member */}
      {memberToKick && (
        <Modal
          isOpen={Boolean(memberToKick)}
          onClose={() => setMemberToKick(null)}
          title="Expulsar miembro"
          footer={
            <div className="flex justify-end gap-2 w-full pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMemberToKick(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="bg-red-600 hover:bg-red-700 text-white border-none"
                onClick={confirmKick}
              >
                Expulsar
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-center sm:text-left">
            <div className="mx-auto sm:mx-0 flex h-10 w-10 items-center justify-center rounded-full bg-red-500/10 text-red-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h4 className="text-[17px] font-semibold text-white">
              ¿Expulsar a {memberToKick.name}?
            </h4>
            <p className="text-xs text-neutral-400 leading-relaxed">
              El usuario ya no tendrá acceso al canal de difusión ni al muro de la
              comunidad. Podrá volver a solicitar unirse si la comunidad es pública.
            </p>
          </div>
        </Modal>
      )}
    </section>
  );
}
