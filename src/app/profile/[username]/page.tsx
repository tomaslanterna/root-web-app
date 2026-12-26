"use client";

import { TabScreen } from "@/components/TabScreen";
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { HeaderGlass } from "@/components/ui/HeaderGlass";
import { HEADER_ACTION, HEADER_ACTION_ICON, HeaderCapsule } from "@/components/ui/HeaderCapsule";
import { SectionGlow } from "@/components/ui/SectionGlow";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { Ban, Bell, ChevronLeft, ChevronRight, Flag, Grid3X3, MoreHorizontal, Settings, Share2, ShieldCheck } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { CreatePostFlow } from "@/components/profile/create-post/CreatePostFlow";
import { ProfileSkeleton } from "@/components/profile/ProfileSkeleton";
import { cn, isValidImageUrl } from "@/lib/utils";
import { api } from "@/lib/api";
import { usersApi } from "@/services/users";
import { useMutation } from "@/hooks/useMutation";
import { EditProfileSheet } from "@/components/profile/EditProfileSheet";
import { AddPhotoIcon, PartiesIcon } from "@/components/profile/ProfileIcons";
import { PrivateAccount, ProfileAction, ProfileCounts, ProfileHandle } from "@/components/profile/ProfileHeader";
import { ProfileParties } from "@/components/profile/ProfileParties";
import { PostViewer } from "@/components/profile/PostViewer";
import { initialsOf, toneFor } from "@/components/match/CrewMonogram";
import { ProfilePostsGrid } from "@/components/profile/ProfilePostsGrid";
import type { AuthUser, FollowStatus } from "@/types/auth";
import type { Post } from "@/types/posts";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useScreenState } from "@/hooks/useScreenState";
import { loadScreenData, readScreenData, writeScreenData } from "@/lib/screenData";
import { useBlockActions } from "@/hooks/useBlocks";
import { ActionSheet } from "@/components/ui/ActionSheet";
import { ReportSheet } from "@/components/ui/ReportSheet";
import { ConfirmModal } from "@/components/ui/Modal";
import { ErrorState } from "@/components/ui/ErrorState";
import { isNetworkError } from "@/lib/apiErrors";
import { appUrl, shareLink } from "@/lib/share";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { loginHref } from "@/lib/loginDestination";
import { skipPageTransition } from "@/lib/navDirection";
import { ProfilePhotoSheet } from "@/components/profile/ProfilePhotoSheet";
import { AvatarPeek } from "@/components/profile/AvatarPeek";
import { useLongPress } from "@/hooks/useLongPress";
import { POST_DELETED_EVENT } from "@/lib/localPosts";

interface ProfileUser extends AuthUser {
  followers?: string[];
  following?: string[];
  /** Cantidades. En un perfil privado que no seguís las listas vienen vacías y solo llega esto. */
  followersCount?: number;
  followingCount?: number;
}

const countOf = (count: number | undefined, list: string[] | undefined) => count ?? list?.length ?? 0;

/** Suma o resta un seguidor (vos) sin esperar a volver a pedir el perfil. */
function withFollower(profile: ProfileUser, viewerId: string | undefined, follows: boolean): ProfileUser {
  const others = (profile.followers ?? []).filter((id) => id !== viewerId);
  return {
    ...profile,
    followers: follows && viewerId ? [...others, viewerId] : others,
    followersCount: Math.max(0, countOf(profile.followersCount, profile.followers) + (follows ? 1 : -1)),
  };
}

/** El perfil propio es una pestaña de la barra: lo último que se vio queda en memoria para mostrarlo apenas se vuelve. */
interface OwnProfileSnapshot {
  user: ProfileUser;
  posts: Post[];
  postsCount: number | null;
}

export default function UserProfilePage() {
  const params = useParams();
  const { user } = useAuth();
  // Sin usuario en la ruta es la vista previa de "Perfil" al deslizar desde otra pestaña (TabPreviews): el propio.
  const username = (params.username as string | undefined) ?? user?.username ?? "";
  return (
    <TabScreen tab={`/profile/${username}`}>
      <ProfileScreen username={username} />
    </TabScreen>
  );
}

function ProfileScreen({ username }: { username: string }) {
  const router = useRouter();
  const goBack = useBackNavigation();
  const searchParams = useSearchParams();
  const fromSearch = searchParams.get("from") === "search";
  const fromCommunities = searchParams.get("from") === "communities";
  const requestedReturnTo = searchParams.get("returnTo");
  const communityReturnTo =
    requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")
      ? requestedReturnTo
      : "/communities";
  const { user: currentUser, isLoading: authLoading } = useAuth();

  const isOwnTab = !!currentUser?.username && currentUser.username.toLowerCase() === username.toLowerCase();
  const snapshotKey = isOwnTab ? `profile:${currentUser.id}` : null;
  const [snapshot] = useState(() => (snapshotKey ? readScreenData<OwnProfileSnapshot>(snapshotKey) : undefined));
  const [profileUser, setProfileUser] = useState<ProfileUser | null>(snapshot?.user ?? null);
  const [followStatus, setFollowStatus] = useState<FollowStatus>("none");
  // Perfil privado que no seguís: se ve el encabezado, no el contenido.
  const [canViewContent, setCanViewContent] = useState(true);
  // Lo bloqueaste vos (si te bloqueó él, el backend responde 404 y se ve "Usuario no encontrado").
  const [isBlocked, setIsBlocked] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  // Se incrementa para volver a pedir el perfil (después de desbloquear cambia qué se puede ver).
  const [reloadKey, setReloadKey] = useState(0);
  const blockActions = useBlockActions();
  const [isLoadingProfile, setIsLoadingProfile] = useState(!snapshot);
  /** Perfil que ya está en pantalla: volver a pedirlo (al volver a la pestaña) no lo tapa con el esqueleto. */
  const shownUsername = useRef<string | null>(snapshot ? username : null);
  const [error, setError] = useState<string | null>(null);
  const badgeToOpen = searchParams.get("badge");
  const [keptTab, setKeptTab] = useScreenState<string>(`profile-tab:${currentUser?.id ?? ""}`, "Posts");
  const [visitTab, setVisitTab] = useState<string>(badgeToOpen ? "Fiestas" : "Posts");
  // En el propio se vuelve a la pestaña donde se estaba; un perfil ajeno o el link de una insignia arrancan de cero.
  const remembersTab = isOwnTab && !badgeToOpen;
  const activeTab = remembersTab ? keptTab : visitTab;
  const setActiveTab = remembersTab ? setKeptTab : setVisitTab;
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [userPosts, setUserPosts] = useState<Post[]>(snapshot?.posts ?? []);
  // Cuántas fotos tiene: la grilla trae solo las últimas, y en un perfil privado que no seguís no trae ninguna.
  const [postsCount, setPostsCount] = useState<number | null>(snapshot?.postsCount ?? null);

  const isMyProfile = Boolean(currentUser?.id && profileUser?.id === currentUser.id);

  // Foto de perfil: tocarla la muestra en grande (la tuya se cambia desde "Editar perfil"); mantener apretada, mientras se sostiene.
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [showEditSheet, setShowEditSheet] = useState(false);
  const [viewingAvatar, setViewingAvatar] = useState(false);
  /** Foto de la grilla abierta a pantalla completa. */
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  const [peekingAvatar, setPeekingAvatar] = useState(false);
  const rawAvatar = profileUser?.avatarUrl;
  const avatarSrc = isValidImageUrl(rawAvatar) ? rawAvatar.trim() : "";
  const avatarPress = useLongPress({
    disabled: !isMyProfile && !avatarSrc,
    onTap: () => {
      if (avatarSrc) setViewingAvatar(true);
      else if (isMyProfile) setShowPhotoSheet(true);
    },
    onLongPress: () => {
      if (avatarSrc) setPeekingAvatar(true);
    },
    onRelease: () => setPeekingAvatar(false),
  });

  // Next guarda viva la pantalla al irse: lo que estaba abierto encima no tiene que seguir ahí al volver.
  useLayoutEffect(() => () => {
    setViewingAvatar(false);
    setPeekingAvatar(false);
    setOpenPostId(null);
    setShowEditSheet(false);
  }, []);

  // Nombre o usuario cambiados desde "Editar perfil": se ven en el momento.
  const sessionName = currentUser?.name;
  const [seenName, setSeenName] = useState(sessionName);
  if (sessionName !== seenName) {
    setSeenName(sessionName);
    if (seenName && sessionName && isMyProfile) setProfileUser((prev) => (prev ? { ...prev, name: sessionName } : prev));
  }
  const newUsername =
    isMyProfile && currentUser?.username && currentUser.username.toLowerCase() !== username.toLowerCase() ? currentUser.username : null;
  useEffect(() => {
    if (!newUsername) return;
    skipPageTransition(700);
    router.replace(`/profile/${encodeURIComponent(newUsername)}`);
  }, [newUsername, router]);

  const handleStartUpload = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        return;
      }
      setSelectedFile(file);
      setIsCreatePostOpen(true);
    }
  };

  const handlePostCreated = (newPost: Post) => {
    setPostsCount((prev) => (prev === null ? null : prev + 1));
    setUserPosts((prev) => {
      const updated = [newPost, ...prev];
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(`root_user_posts_${username}`, JSON.stringify(updated));
        } catch (e) {
          console.error("Error storing post in localStorage", e);
        }
      }
      return updated;
    });
  };

  const shownPostIds = useRef(new Set<string>());
  useEffect(() => {
    shownPostIds.current = new Set(userPosts.map((post) => post.id));
  }, [userPosts]);

  // Una publicación eliminada (desde su detalle) desaparece de la grilla aunque esta pantalla siga montada.
  useEffect(() => {
    const onDeleted = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!id || !shownPostIds.current.has(id)) return;
      setUserPosts((prev) => prev.filter((post) => post.id !== id));
      setPostsCount((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    };
    window.addEventListener(POST_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(POST_DELETED_EVENT, onDeleted);
  }, []);

  useEffect(() => {
    if (snapshotKey && profileUser && !isLoadingProfile) {
      writeScreenData<OwnProfileSnapshot>(snapshotKey, { user: profileUser, posts: userPosts, postsCount });
    }
  }, [snapshotKey, profileUser, userPosts, postsCount, isLoadingProfile]);

  useEffect(() => {
    if (!username) return;

    const fetchProfileData = async () => {
      const refreshing = shownUsername.current === username;
      try {
        if (!refreshing) setIsLoadingProfile(true);
        setError(null);
        const data = await loadScreenData(`profile-request:${username}`, () => usersApi.getUserProfile(username), reloadKey > 0);
        setProfileUser(data.user);
        setPostsCount(typeof data.postsCount === "number" ? data.postsCount : null);
        setFollowStatus(data.followStatus ?? (data.isFollowing ? "following" : "none"));
        const blocked = Boolean(data.isBlocked ?? data.user?.isBlocked);
        setIsBlocked(blocked);
        const canView = !blocked && (data.canViewContent ?? true);
        setCanViewContent(canView);

        // 1. Posts del perfil. Si es privado y no lo seguís no se piden.
        let backendUserPosts: Post[] = [];
        if (canView) {
          try {
            backendUserPosts = await loadScreenData(`profile-posts:${username}`, () => usersApi.getUserPosts(username), reloadKey > 0);
          } catch (postsErr) {
            const status = (postsErr as { response?: { status?: number } })?.response?.status;
            // Backend anterior sin /users/{username}/posts: se filtran del feed global como antes.
            if (status === 404) {
              try {
                const { data: feedData } = await api.get("/v1/posts?include_feeds=global");
                const globalPosts: Post[] = feedData?.global?.data || [];
                backendUserPosts = globalPosts.filter(
                  (p) =>
                    p.authorId === data.user.id ||
                    p.authorName?.toLowerCase() === username.toLowerCase(),
                );
              } catch (feedErr) {
                console.warn("No se pudieron cargar posts del backend:", feedErr);
              }
            } else if (status === 403) {
              setCanViewContent(false);
            }
          }
        }

        // 2. Cargar posts locales descartando posts con key cruda ya sincronizados
        let storedPosts: Post[] = [];
        if (typeof window !== "undefined") {
          try {
            const raw = localStorage.getItem(`root_user_posts_${username}`);
            if (raw) {
              const parsed: Post[] = JSON.parse(raw);
              storedPosts = parsed.filter((s) => {
                // Si ya existe en backend o tiene key cruda y coincide en contenido, usar la versión del backend
                if (backendUserPosts.some((b) => b.id === s.id || (b.content && b.content === s.content))) {
                  return false;
                }
                return true;
              });
            }
          } catch (e) {
            console.error("Error loading stored posts", e);
          }
        }

        const combinedPosts = [...backendUserPosts, ...storedPosts];

        setUserPosts(combinedPosts);
        shownUsername.current = username;
      } catch (err) {
        console.error("Error fetching profile", err);
        // Un refresco sin conexión deja lo que ya se veía.
        if (refreshing && isNetworkError(err)) return;
        shownUsername.current = null;
        // Sin conexión no es "no existe": se ofrece reintentar.
        setError(isNetworkError(err) ? "network" : "not_found");
      } finally {
        setIsLoadingProfile(false);
      }
    };

    fetchProfileData();
  }, [username, reloadKey]);

  const { mutate: followMutate, isLoading: isFollowingLoading } = useMutation(
    () => usersApi.followUser(username),
    {
      onSuccess: (status) => {
        setFollowStatus(status);
        // Perfil privado: queda "Solicitado" hasta que acepte; no suma seguidor todavía.
        if (status !== "following") return;
        setCanViewContent(true);
        setProfileUser((prev) => (prev ? withFollower(prev, currentUser?.id, true) : prev));
      },
    },
  );

  const { mutate: unfollowMutate, isLoading: isUnfollowingLoading } =
    useMutation(
      async () => {
        await usersApi.unfollowUser(username);
      },
      {
        onSuccess: () => {
          setFollowStatus("none");
          if (profileUser?.isPrivate) setCanViewContent(false);
          // Cancelar una solicitud no resta: todavía no contaba como seguidor.
          if (followStatus === "following") setProfileUser((prev) => (prev ? withFollower(prev, currentUser?.id, false) : prev));
        },
      },
    );

  const toggleFollow = () => {
    if (!currentUser) {
      router.push(loginHref());
      return;
    }
    // Siguiendo o Solicitado: el mismo botón deja de seguir o cancela la solicitud.
    if (followStatus !== "none") {
      unfollowMutate({});
    } else {
      followMutate(undefined);
    }
  };

  const handleBlock = async () => {
    setBlockError(null);
    try {
      await blockActions.block(username);
      setConfirmBlock(false);
      // Bloqueo simétrico: se dejan de seguir en ambos sentidos.
      setIsBlocked(true);
      setFollowStatus("none");
      setCanViewContent(false);
      setUserPosts([]);
      setProfileUser((prev) => {
        if (!prev) return prev;
        const next = followStatus === "following" ? withFollower(prev, currentUser?.id, false) : prev;
        const following = (prev.following ?? []).filter((id) => id !== currentUser?.id);
        const unfollowedYou = (prev.following ?? []).length - following.length;
        return { ...next, following, followingCount: Math.max(0, countOf(prev.followingCount, prev.following) - unfollowedYou) };
      });
    } catch {
      setBlockError("No pudimos bloquear la cuenta. Intentá nuevamente.");
    }
  };

  const handleUnblock = async () => {
    setBlockError(null);
    try {
      await blockActions.unblock(username);
      setIsBlocked(false);
      setReloadKey((key) => key + 1);
    } catch {
      setBlockError("No pudimos desbloquear la cuenta. Intentá nuevamente.");
    }
  };

  const requireLogin = (action: () => void) => () => {
    if (!currentUser) {
      router.push(loginHref());
      return;
    }
    action();
  };

  const handleProfileBack = () => {
    if (fromCommunities) {
      router.replace(communityReturnTo);
      return;
    }
    goBack();
  };

  if (authLoading || isLoadingProfile) {
    // Mientras carga todavía no está profileUser: se compara por username para armar el mismo header.
    const looksMine = !!currentUser?.username && currentUser.username.toLowerCase() === username.toLowerCase();
    return <ProfileSkeleton username={username} isMine={looksMine} showBack={!looksMine || fromSearch || fromCommunities} />;
  }

  if (error || !profileUser) {
    const looksMine = !!currentUser?.username && currentUser.username.toLowerCase() === username.toLowerCase();
    return (
      <ErrorState
        kind={error === "network" ? "network" : "not_found"}
        notFoundTitle="No encontramos este perfil"
        notFoundText="Puede que la cuenta ya no exista o que el link esté mal copiado."
        onRetry={() => setReloadKey((key) => key + 1)}
        // En la pestaña Perfil (el propio) no hay a dónde volver: la barra de abajo ya da la salida.
        onBack={looksMine && !fromSearch && !fromCommunities ? undefined : goBack}
      />
    );
  }

  const tabs = [
    { id: "Posts", label: "Fotos", icon: Grid3X3 },
    { id: "Fiestas", label: "Fiestas", icon: PartiesIcon },
  ];

  const showBack = !isMyProfile || fromSearch || fromCommunities;
  const showContent = isMyProfile || (canViewContent && !isBlocked);
  // Las recién subidas pueden estar en la grilla antes que en la cantidad del backend.
  const photos = showContent ? Math.max(postsCount ?? 0, userPosts.length) : postsCount;

  const openDirectChat = async () => {
    if (!currentUser) {
      router.push(loginHref());
      return;
    }
    try {
      const data = await usersApi.createDirectChat(profileUser.id);
      router.push(`/chat/${data.id}`);
    } catch (err) {
      console.error("Error creating chat", err);
    }
  };

  const shareProfile = () =>
    shareLink({ title: `${profileUser.name} (@${profileUser.username}) en root`, url: appUrl(`/profile/${profileUser.username}`) });

  return (
    <div className="flex min-h-[100dvh] flex-col bg-bg pb-[calc(var(--root-mobile-nav-clearance)+1rem)] text-ink md:pb-16">
      <SectionGlow fixed />
      <header className="sticky top-0 z-30 w-full md:relative">
        <HeaderGlass />
        <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] pl-5 pr-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3 lg:px-0 lg:pt-2 lg:pb-6">
        {/* Volver: en el perfil de otra persona siempre; en el propio solo si se llegó desde búsqueda o una comunidad
            (desde la barra de abajo es una pestaña raíz). */}
        {showBack && <SwipeBack onBack={handleProfileBack} />}
        {showBack && (
          <div className="glass glass--clear size-[42px] shrink-0 rounded-full">
          <button
            type="button"
            onClick={handleProfileBack}
            aria-label={fromCommunities ? "Volver a la comunidad" : "Volver"}
            className="relative flex size-full items-center justify-center rounded-full text-ink before:absolute before:-inset-px before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          </div>
        )}
        <ProfileHandle username={profileUser.username} isPrivate={profileUser.isPrivate} />
        <HeaderCapsule clear>
        {isMyProfile ? (
          <button type="button" onClick={handleStartUpload} aria-label="Subir foto" title="Subir foto" className={HEADER_ACTION}>
            <AddPhotoIcon className="size-[21px]" />
          </button>
        ) : (
          <button type="button" onClick={() => void shareProfile()} aria-label="Compartir perfil" title="Compartir perfil" className={HEADER_ACTION}>
            <Share2 className={HEADER_ACTION_ICON} aria-hidden="true" />
          </button>
        )}
        {!isMyProfile && (
          <button
            type="button"
            onClick={() => setShowActions(true)}
            aria-label="Más opciones"
            aria-haspopup="menu"
            title="Más opciones"
            className={HEADER_ACTION}
          >
            <MoreHorizontal className={HEADER_ACTION_ICON} aria-hidden="true" />
          </button>
        )}
        {isMyProfile && (
          <Link
            href="/notifications"
            aria-label="Notificaciones"
            title="Notificaciones"
            className={HEADER_ACTION}
          >
            <Bell className={HEADER_ACTION_ICON} aria-hidden="true" />
          </Link>
        )}
        {isMyProfile && (
          <Link
            href="/settings"
            aria-label="Configuración"
            title="Configuración"
            className={HEADER_ACTION}
          >
            <Settings className={HEADER_ACTION_ICON} aria-hidden="true" />
          </Link>
        )}
        </HeaderCapsule>
        </div>
      </header>

      <div className="relative flex flex-1 flex-col">
        <div className="mx-auto w-full max-w-3xl md:pt-6 lg:max-w-[935px] lg:pt-0">
          <div className="profile-top">
            <button
              type="button"
              {...avatarPress}
              disabled={!isMyProfile && !avatarSrc}
              aria-label={avatarSrc ? `Ver la foto de perfil de ${profileUser.name}` : isMyProfile ? "Agregar foto de perfil" : `${profileUser.name}, sin foto de perfil`}
              aria-haspopup="dialog"
              className={cn(
                "profile-photo select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]",
                "transition-transform duration-150 enabled:cursor-pointer enabled:active:scale-[0.96]",
                "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent",
              )}
            >
              <span
                className="profile-photo__image font-display text-[#F5F5F7]"
                style={{ backgroundColor: avatarSrc ? "var(--color-surface-2)" : toneFor(profileUser.name || profileUser.username) }}
              >
                {avatarSrc ? (
                  <Image
                    src={avatarSrc}
                    alt=""
                    fill
                    priority
                    draggable={false}
                    sizes="(min-width: 1024px) 150px, (min-width: 768px) 128px, 92px"
                    className="object-cover pointer-events-none"
                  />
                ) : (
                  initialsOf(profileUser.name || profileUser.username)
                )}
              </span>
            </button>

            <div className="profile-info">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="m-0 min-w-0 truncate text-[16px] font-semibold leading-[1.3] text-[#F5F5F7] md:text-[20px]">{profileUser.name}</h2>
                <VerifiedBadge size="lg" verified={!!profileUser.isKycVerified} />
              </div>
              <ProfileCounts
                username={profileUser.username}
                photos={photos}
                followers={countOf(profileUser.followersCount, profileUser.followers)}
                following={countOf(profileUser.followingCount, profileUser.following)}
                linked={showContent}
              />
            </div>

            {isMyProfile && (
              <div className="profile-actions">
                <ProfileAction main>
                  <button type="button" onClick={() => setShowEditSheet(true)} aria-haspopup="dialog">Editar perfil</button>
                </ProfileAction>
                <ProfileAction>
                  <button type="button" onClick={() => void shareProfile()}>Compartir perfil</button>
                </ProfileAction>
              </div>
            )}
            {!isMyProfile && !isBlocked && (
              <div className="profile-actions">
                <ProfileAction main={followStatus === "none"}>
                  <button type="button" onClick={toggleFollow} disabled={isFollowingLoading || isUnfollowingLoading} aria-pressed={followStatus !== "none"}>
                    {followStatus === "following" ? "Siguiendo" : followStatus === "requested" ? "Solicitado" : "Seguir"}
                  </button>
                </ProfileAction>
                <ProfileAction>
                  <button type="button" onClick={() => void openDirectChat()}>Mensaje</button>
                </ProfileAction>
              </div>
            )}
          </div>
          {avatarSrc && (
            <AvatarPeek
              open={peekingAvatar || viewingAvatar}
              src={avatarSrc}
              name={profileUser.name}
              onClose={viewingAvatar ? () => setViewingAvatar(false) : undefined}
            />
          )}
          {isMyProfile && (
            <>
              <EditProfileSheet open={showEditSheet} onClose={() => setShowEditSheet(false)} onChangePhoto={() => setShowPhotoSheet(true)} />
              <ProfilePhotoSheet
                isOpen={showPhotoSheet}
                onClose={() => setShowPhotoSheet(false)}
                currentPhoto={avatarSrc}
                onChange={(updated) => setProfileUser((prev) => (prev ? { ...prev, avatarUrl: updated.avatarUrl } : prev))}
              />
            </>
          )}
        </div>

        {isMyProfile && !profileUser.isKycVerified && (
          <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 pt-[18px] md:pt-6 lg:px-0">
            <Link
              href="/kyc"
              className="p-3.5 rounded-card bg-surface border border-dashed border-info/45 flex items-center gap-3 hover:bg-surface-2 transition-colors"
            >
              <span className="size-10 shrink-0 rounded-xl bg-info/12 text-info flex items-center justify-center">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold">Verificá tu identidad</span>
                <span className="text-[13px] text-ink-2">Necesario para entrar a crews verificadas</span>
              </span>
              <ChevronRight className="size-5 text-ink-2 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        )}

        {!isMyProfile && isBlocked && (
          <section className="mt-6 w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 md:mt-10 lg:px-0">
            <div className="rounded-card border border-line bg-surface px-5 py-8 flex flex-col items-center gap-3 text-center">
              <span className="size-12 rounded-full bg-surface-2 flex items-center justify-center">
                <Ban className="size-5 text-ink-2" aria-hidden="true" />
              </span>
              <h3 className="m-0 text-[17px] font-semibold">Bloqueaste a esta cuenta</h3>
              <p className="m-0 max-w-xs text-sm text-ink-2">
                No ve tu perfil ni tus publicaciones y no te puede escribir. No se entera de que la bloqueaste.
              </p>
              <Button
                variant="secondary"
                onClick={() => void handleUnblock()}
                disabled={blockActions.pending[username]}
                className="mt-1 h-11 rounded-xl text-sm"
              >
                {blockActions.pending[username] ? "Desbloqueando…" : "Desbloquear"}
              </Button>
              {blockError && <p role="alert" className="m-0 text-xs font-semibold text-danger">{blockError}</p>}
            </div>
          </section>
        )}

        {!showContent && !isBlocked && <PrivateAccount requested={followStatus === "requested"} />}

        {showContent && <>
        <div className="mt-3.5 w-full max-w-3xl mx-auto lg:max-w-[935px] md:mt-10">
          <div role="tablist" aria-label="Contenido del perfil" className="relative flex border-b border-line md:justify-center md:gap-16">
            <TabIndicator variant="underline" />
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-label={tab.label}
                  aria-selected={isActive}
                  aria-controls={`profile-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex-1 h-12 flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent md:flex-none md:px-2",
                    isActive ? "text-accent" : "text-ink-3 hover:text-ink-2",
                  )}
                >
                  <Icon className="size-[22px] md:size-[18px]" aria-hidden="true" />
                  <span className="hidden text-[13px] font-semibold md:inline" aria-hidden="true">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div key={activeTab} id={`profile-tab-${activeTab}`} role="tabpanel" aria-label={activeTab === "Posts" ? "Fotos" : activeTab} className={cn("tab-panel-in w-full max-w-3xl mx-auto lg:max-w-[935px]", activeTab === "Posts" ? "pt-0.5 md:pt-1" : "px-4 pt-4 lg:px-0")}>
          {activeTab === "Fiestas" && (
            <ProfileParties
              key={`${username}:${currentUser?.id || "guest"}`}
              username={username}
              viewerId={currentUser?.id ?? ""}
              isOwner={isMyProfile}
              initialBadgeId={isMyProfile ? badgeToOpen : null}
            />
          )}
          {activeTab === "Posts" && (
            <ProfilePostsGrid
              posts={userPosts}
              isMyProfile={isMyProfile}
              onCreatePost={handleStartUpload}
              onOpen={setOpenPostId}
            />
          )}
        </div>
        {openPostId && userPosts.some((post) => post.id === openPostId) && (
          <PostViewer posts={userPosts} startIndex={userPosts.findIndex((post) => post.id === openPostId)} onClose={() => setOpenPostId(null)} />
        )}
        </>}

        {isMyProfile && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            {/* Paso 1: "Subir foto" (cápsula de arriba) abre el selector de fotos. Pasos 2 y 3: recorte + pie de foto y vista previa. */}
            <CreatePostFlow
              isOpen={isCreatePostOpen}
              file={selectedFile}
              onClose={() => {
                setIsCreatePostOpen(false);
                setSelectedFile(null);
              }}
              onPostCreated={handlePostCreated}
              onPickAnother={handleStartUpload}
              profilePosts={userPosts}
            />
          </>
        )}
        {!isMyProfile && (
          <>
            <ActionSheet
              isOpen={showActions}
              onClose={() => setShowActions(false)}
              title={`@${profileUser.username}`}
              actions={[
                {
                  id: "report",
                  label: "Denunciar cuenta",
                  icon: <Flag />,
                  destructive: true,
                  onSelect: requireLogin(() => setShowReport(true)),
                },
                isBlocked
                  ? { id: "unblock", label: "Desbloquear", icon: <Ban />, onSelect: requireLogin(() => void handleUnblock()) }
                  : {
                      id: "block",
                      label: "Bloquear",
                      icon: <Ban />,
                      destructive: true,
                      onSelect: requireLogin(() => { setBlockError(null); setConfirmBlock(true); }),
                    },
              ]}
            />
            <ReportSheet
              isOpen={showReport}
              onClose={() => setShowReport(false)}
              target={{ targetType: "user", targetId: profileUser.id }}
            />
            <ConfirmModal
              isOpen={confirmBlock}
              onClose={() => { if (!blockActions.pending[username]) setConfirmBlock(false); }}
              title={`¿Bloquear a @${profileUser.username}?`}
              message="No va a ver tu perfil ni tus publicaciones, no te va a poder escribir y se dejan de seguir. No le avisamos. Lo podés desbloquear cuando quieras desde Configuración."
              confirmText="Bloquear"
              variant="danger"
              isLoading={blockActions.pending[username]}
              onConfirm={() => void handleBlock()}
            >
              {blockError && <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">{blockError}</p>}
            </ConfirmModal>
          </>
        )}
      </div>
    </div>
  );
}
