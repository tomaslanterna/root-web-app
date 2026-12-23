"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import { useAuth } from "@/context/AuthContext";
import { useEventCountry } from "@/hooks/useEventCountry";
import { loadScreenData, readScreenData, writeScreenData } from "@/lib/screenData";
import { compressImageToJpeg } from "@/lib/compressImage";
import {
  createCommunityAnnouncement,
  getCommunities,
  getCommunity,
  getCommunityAnnouncements,
  joinCommunity,
  leaveCommunity,
  uploadCommunityAnnouncementImage,
  setCommunityMuted,
  setAnnouncementPinned,
  markCommunityRead,
  getCommunityChatSettings,
  updateCommunityChatMode,
  getCommunityMessages,
  sendCommunityMessage,
  toggleMessageReaction,
  getCommunityMembers,
  removeCommunityMember,
  getCommunityPromotedEvents,
  updateCommunityPromotedEvents,
  getPlatformEventsCatalog,
  createCommunity,
  uploadCommunityCover,
  removeCommunityCover,
} from "@/services/communities";
import type {
  Community,
  CommunityAnnouncementsResponse,
  CommunityFilters,
  CommunitiesResponse,
  CreateCommunityAnnouncementInput,
  PaginationMeta,
  CommunityChatMode,
  CommunityChatMessage,
  CommunityChatReaction,
  CommunityMember,
  CommunityRoleState,
  CreateCommunityInput,
} from "@/types/communities";
import type { Post } from "@/types/posts";
import type { Event } from "@/types/events";
import type { AuthUser } from "@/types/auth";

interface DirectoryRequest {
  filters: CommunityFilters;
  append: boolean;
  sequence: number;
}

const EMPTY_META: PaginationMeta = {
  total: 0,
  limit: 12,
  offset: 0,
  hasMore: false,
};

/** Lo que hay en pantalla de cada pestaña del directorio, con las páginas de "Ver más". */
interface DirectorySnapshot {
  communities: Community[];
  meta: PaginationMeta;
}

/**
 * Directorio de comunidades. Al volver a la pestaña se vuelve a pedir, pero sin vaciar lo que ya se veía: `scope` es la
 * pestaña con la que arranca, para mostrar desde el primer cuadro lo último que se cargó.
 */
export function useCommunityDirectory(scope: CommunityFilters["scope"]) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const snapshotKey = useCallback((of: CommunityFilters["scope"]) => `communities:${userId}:${of ?? ""}`, [userId]);
  const [initial] = useState(() => readScreenData<DirectorySnapshot>(snapshotKey(scope)));
  const sequence = useRef(0);
  const [communities, setCommunities] = useState<Community[]>(initial?.communities ?? []);
  const [meta, setMeta] = useState<PaginationMeta>(initial?.meta ?? EMPTY_META);
  /** Pestaña de la última respuesta: distingue "no hay comunidades" de "todavía no llegó la lista". */
  const [loadedScope, setLoadedScope] = useState<CommunityFilters["scope"] | null>(initial ? scope : null);

  const mutation = useMutation<CommunitiesResponse, DirectoryRequest>(
    ({ filters }) =>
      loadScreenData(`communities-request:${userId}:${JSON.stringify(filters)}`, () => getCommunities(filters)),
    {
      onSuccess: (response, variables) => {
        if (variables.sequence !== sequence.current) return;
        const key = snapshotKey(variables.filters.scope);
        const page = response.data ?? [];
        const shown = readScreenData<DirectorySnapshot>(key);
        const pageMeta = response.meta ?? { ...EMPTY_META, total: page.length };
        const ids = new Set(page.map((community) => community.id));
        const others = (shown?.communities ?? []).filter((community) => !ids.has(community.id));
        let next: DirectorySnapshot;
        if (variables.append) {
          next = { communities: [...others, ...page], meta: pageMeta };
        } else if (shown && pageMeta.hasMore && shown.communities.length > page.length) {
          // Se refresca la primera página: lo que se había traído con "Ver más" sigue, si no se perdería el scroll.
          next = { communities: [...page, ...others], meta: { ...shown.meta, total: pageMeta.total } };
        } else {
          next = { communities: page, meta: pageMeta };
        }
        writeScreenData(key, next);
        setCommunities(next.communities);
        setMeta(next.meta);
        setLoadedScope(variables.filters.scope);
      },
    },
  );

  const mutateDirectory = mutation.mutate;

  const load = useCallback(
    (filters: CommunityFilters, append = false) => {
      if (!append) {
        sequence.current++;
        const shown = readScreenData<DirectorySnapshot>(snapshotKey(filters.scope));
        setCommunities(shown?.communities ?? []);
        setMeta(shown?.meta ?? EMPTY_META);
        setLoadedScope(shown ? filters.scope : null);
      }
      return mutateDirectory({ filters, append, sequence: sequence.current });
    },
    [mutateDirectory, snapshotKey],
  );

  return {
    communities,
    meta,
    loadedScope,
    load,
    isLoading: mutation.isLoading,
    error: mutation.error,
  };
}

export function useCreateCommunity(onCreated?: (community: Community) => void) {
  const mutation = useMutation<Community, CreateCommunityInput>(createCommunity, {
    onSuccess: (community) => onCreated?.(community),
  });
  return {
    create: mutation.mutate,
    isCreating: mutation.isLoading,
    error: mutation.error,
  };
}

export function useCommunityDetail(identifier: string) {
  const [community, setCommunity] = useState<Community | null>(null);

  const detailMutation = useMutation<Community, void>(
    () => getCommunity(identifier),
    { onSuccess: setCommunity },
  );

  const membershipMutation = useMutation<
    { isMember: boolean; membersCount: number },
    "join" | "leave"
  >(
    (action) =>
      action === "join"
        ? joinCommunity(identifier)
        : leaveCommunity(identifier),
    {
      onSuccess: (membership) => {
        setCommunity((current) =>
          current
            ? {
                ...current,
                isMember: membership.isMember,
                membersCount: membership.membersCount,
              }
            : current,
        );
        // Membership preferences and the read marker belong to the persisted
        // membership; reload them after leaving or joining again.
        void detailMutation.mutate().catch(() => undefined);
      },
    },
  );

  const muteMutation = useMutation((muted: boolean) => setCommunityMuted(identifier, muted), {
    onSuccess: (_, muted) => setCommunity((current) => current ? { ...current, muted } : current),
  });
  const readMutation = useMutation((postId: string) => markCommunityRead(identifier, postId));
  // Portada: la imagen llega ya recortada (5:2, JPEG). Con null se quita y vuelve la de por defecto.
  const coverMutation = useMutation<Community, File | null>(
    (image) => (image ? uploadCommunityCover(identifier, image) : removeCommunityCover(identifier)),
    { onSuccess: setCommunity },
  );

  return {
    community,
    refresh: detailMutation.mutate,
    membership: membershipMutation.mutate,
    isLoading: detailMutation.isLoading,
    isChangingMembership: membershipMutation.isLoading,
    error: detailMutation.error,
    membershipError: membershipMutation.error,
    setMuted: muteMutation.mutate,
    isMuting: muteMutation.isLoading,
    muteError: muteMutation.error,
    markRead: readMutation.mutate,
    readError: readMutation.error,
    saveCover: coverMutation.mutate,
    isSavingCover: coverMutation.isLoading,
    coverError: coverMutation.error,
  };
}

interface AnnouncementPageRequest {
  offset: number;
  append: boolean;
}

interface CreateAnnouncementRequest {
  input: CreateCommunityAnnouncementInput;
  image?: File;
}

export function useCommunityAnnouncements(identifier: string) {
  const [readThroughPostId, setReadThroughPostId] = useState<string>();
  const [announcements, setAnnouncements] = useState<Post[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ ...EMPTY_META, limit: 10 });

  const listMutation = useMutation<
    CommunityAnnouncementsResponse,
    AnnouncementPageRequest
  >(
    ({ offset }) => getCommunityAnnouncements(identifier, 10, offset),
    {
      onSuccess: (response, variables) => {
        setAnnouncements((current) =>
          variables.append ? [...current, ...response.data] : response.data,
        );
        setMeta(response.meta ?? { ...EMPTY_META, limit: 10, total: response.data?.length ?? 0 });
        setReadThroughPostId(response.readThroughPostId);
      },
    },
  );

  const createMutation = useMutation<Post, CreateAnnouncementRequest>(
    async ({ input, image }) => {
      const headerImageUrl = image
        ? await uploadCommunityAnnouncementImage(
            await compressImageToJpeg(image),
          )
        : input.headerImageUrl;
      return createCommunityAnnouncement(identifier, {
        ...input,
        headerImageUrl,
      });
    },
    {
      onSuccess: () => {
        void listMutation.mutate({ offset: 0, append: false }).catch(() => undefined);
      },
    },
  );

  const pinMutation = useMutation(async ({ postId, pinned }: { postId: string; pinned: boolean }) => {
    await setAnnouncementPinned(identifier, postId, pinned);
    // A pin changes server pagination order: restart the page instead of sorting locally.
    return getCommunityAnnouncements(identifier, 10, 0);
  }, { onSuccess: (response) => { setAnnouncements(response.data); setMeta(response.meta); setReadThroughPostId(response.readThroughPostId); } });

  return {
    announcements,
    meta,
    load: listMutation.mutate,
    publish: createMutation.mutate,
    isLoading: listMutation.isLoading,
    isPublishing: createMutation.isLoading,
    error: listMutation.error,
    publishError: createMutation.error,
    pin: pinMutation.mutate,
    isPinning: pinMutation.isLoading,
    pinError: pinMutation.error,
    readThroughPostId,
  };
}

// ==========================================
// ROLE HOOK
// ==========================================

export function useCommunityRole(
  community: Community | null | undefined,
  user: AuthUser | null | undefined,
): CommunityRoleState {
  if (!user) {
    return {
      role: "GUEST",
      isRRPP: false,
      isMember: false,
      isGuest: true,
    };
  }

  // Gestiona la comunidad quien el backend habilita (dueño, sus managers o un ADMIN). Ser RRPP en otra comunidad
  // no alcanza: un RRPP solo gestiona las suyas.
  const isRRPP = Boolean(
    community?.canPublish || (community?.prOwnerId && community.prOwnerId === user.id),
  );

  if (isRRPP) {
    return {
      role: "RRPP",
      isRRPP: true,
      isMember: true, // RRPP has member privileges
      isGuest: false,
    };
  }

  const isMember = Boolean(community?.isMember);
  if (isMember) {
    return {
      role: "MEMBER",
      isRRPP: false,
      isMember: true,
      isGuest: false,
    };
  }

  return {
    role: "GUEST",
    isRRPP: false,
    isMember: false,
    isGuest: true,
  };
}

// ==========================================
// CHAT HOOK (CANAL DE DIFUSIÓN)
// ==========================================

export function useCommunityChat(
  communityId: string,
  user: AuthUser | null | undefined,
  isRRPP: boolean,
) {
  const [messages, setMessages] = useState<CommunityChatMessage[]>([]);
  const [chatMode, setChatModeState] = useState<CommunityChatMode>("broadcast_only");
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isUpdatingMode, setIsUpdatingMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadChat = useCallback(async () => {
    if (!communityId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [settings, msgList] = await Promise.all([
        getCommunityChatSettings(communityId),
        getCommunityMessages(communityId),
      ]);
      setChatModeState(settings.mode || "broadcast_only");
      setMessages(msgList);
    } catch {
      setError("No pudimos cargar los mensajes del canal.");
    } finally {
      setIsLoading(false);
    }
  }, [communityId]);

  const toggleChatMode = useCallback(async (newMode: CommunityChatMode) => {
    if (!isRRPP) return;
    setIsUpdatingMode(true);
    try {
      const res = await updateCommunityChatMode(communityId, newMode);
      setChatModeState(res.mode);
    } catch {
      setError("No pudimos cambiar el modo del canal.");
    } finally {
      setIsUpdatingMode(false);
    }
  }, [communityId, isRRPP]);

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed || !user) return;
      if (!isRRPP && chatMode === "broadcast_only") {
        setError("Solo el administrador puede enviar mensajes.");
        return;
      }

      setIsSending(true);
      setError(null);
      try {
        const senderRole = isRRPP
          ? "RRPP"
          : user.role === "ADMIN"
            ? "ADMIN"
            : "MEMBER";

        const newMsg = await sendCommunityMessage(communityId, trimmed, {
          id: user.id,
          name: user.name || "Usuario",
          username: user.username || "usuario",
          avatarUrl: user.avatarUrl,
          role: senderRole,
        });

        setMessages((current) => [...current, newMsg]);
        return newMsg;
      } catch {
        setError("No pudimos enviar tu mensaje. Intenta nuevamente.");
      } finally {
        setIsSending(false);
      }
    },
    [communityId, user, isRRPP, chatMode],
  );

  const reactToMessage = useCallback(
    async (messageId: string, emoji: string) => {
      if (!user) return;

      // Optimistic update
      setMessages((current) =>
        current.map((msg) => {
          if (msg.id !== messageId) return msg;
          const currentReactions = msg.reactions || [];
          const existingReaction = currentReactions.find((r) => r.emoji === emoji);

          let updatedReactions: CommunityChatReaction[];
          if (existingReaction) {
            const hasReacted = existingReaction.users.includes(user.id);
            if (hasReacted) {
              const nextUsers = existingReaction.users.filter((id) => id !== user.id);
              if (nextUsers.length === 0 && existingReaction.count <= 1) {
                updatedReactions = currentReactions.filter((r) => r.emoji !== emoji);
              } else {
                updatedReactions = currentReactions.map((r) =>
                  r.emoji === emoji
                    ? { ...r, count: Math.max(0, r.count - 1), users: nextUsers }
                    : r,
                );
              }
            } else {
              updatedReactions = currentReactions.map((r) =>
                r.emoji === emoji
                  ? { ...r, count: r.count + 1, users: [...r.users, user.id] }
                  : r,
              );
            }
          } else {
            updatedReactions = [
              ...currentReactions,
              { emoji, count: 1, users: [user.id] },
            ];
          }

          return { ...msg, reactions: updatedReactions };
        }),
      );

      try {
        await toggleMessageReaction(communityId, messageId, emoji, user.id);
      } catch {
        // Fallback / ignore
      }
    },
    [communityId, user],
  );

  return {
    messages,
    chatMode,
    isLoading,
    isSending,
    isUpdatingMode,
    error,
    loadChat,
    toggleChatMode,
    sendMessage,
    reactToMessage,
  };
}

// ==========================================
// PROMOTED EVENTS HOOK
// ==========================================

export function useCommunityPromotedEvents(communityId: string) {
  const { country } = useEventCountry();
  const [promotedEvents, setPromotedEvents] = useState<Event[]>([]);
  const [catalog, setCatalog] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    if (!communityId || !country) return;
    setIsLoading(true);
    setError(null);
    try {
      const [promoted, allEvents] = await Promise.all([
        getCommunityPromotedEvents(communityId),
        getPlatformEventsCatalog(country),
      ]);
      setPromotedEvents(promoted);
      setCatalog(allEvents);
    } catch {
      setError("No pudimos cargar los eventos promocionados.");
    } finally {
      setIsLoading(false);
    }
  }, [communityId, country]);

  const updatePromoted = useCallback(
    async (eventIds: string[]) => {
      setIsSaving(true);
      setError(null);
      try {
        const updated = await updateCommunityPromotedEvents(communityId, eventIds);
        setPromotedEvents(updated);
        return updated;
      } catch {
        setError("No pudimos actualizar los eventos de la comunidad.");
      } finally {
        setIsSaving(false);
      }
    },
    [communityId],
  );

  return {
    promotedEvents,
    catalog,
    isLoading,
    isSaving,
    error,
    loadEvents,
    updatePromoted,
  };
}

// ==========================================
// MEMBERS HOOK
// ==========================================

export function useCommunityMembers(
  communityId: string,
  community?: Community | null,
) {
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isRemoving, setIsRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!communityId) return;
    setIsLoading(true);
    setError(null);
    try {
      const list = await getCommunityMembers(communityId, community);
      setMembers(list);
    } catch {
      setError("No pudimos cargar el directorio de miembros.");
    } finally {
      setIsLoading(false);
    }
  }, [communityId, community]);

  const removeMember = useCallback(
    async (memberId: string) => {
      setIsRemoving(memberId);
      setError(null);
      try {
        await removeCommunityMember(communityId, memberId);
        setMembers((current) => current.filter((m) => m.id !== memberId));
      } catch {
        setError("No pudimos expulsar al miembro. Intenta nuevamente.");
      } finally {
        setIsRemoving(null);
      }
    },
    [communityId],
  );

  const filteredMembers = members.filter((member) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      member.name.toLowerCase().includes(q) ||
      member.username.toLowerCase().includes(q)
    );
  });

  return {
    members: filteredMembers,
    totalCount: members.length,
    searchQuery,
    setSearchQuery,
    isLoading,
    isRemoving,
    error,
    loadMembers,
    removeMember,
  };
}
