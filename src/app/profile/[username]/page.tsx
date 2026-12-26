"use client";

import { TabScreen } from "@/components/TabScreen";
import { useState, useEffect, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { HeaderGlass } from "@/components/ui/HeaderGlass";
import { HEADER_ACTION, HEADER_ACTION_ICON, HeaderCapsule } from "@/components/ui/HeaderCapsule";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SectionGlow } from "@/components/ui/SectionGlow";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { Award, Ban, Bell, ChevronLeft, ChevronRight, Flag, Grid3X3, Lock, MoreHorizontal, Plus, Settings, Share2, ShieldCheck } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { CreatePostFlow } from "@/components/profile/create-post/CreatePostFlow";
import { ProfileSkeleton } from "@/components/profile/ProfileSkeleton";
import { cn, isValidImageUrl } from "@/lib/utils";
import { api } from "@/lib/api";
import { usersApi } from "@/services/users";
import { useMutation } from "@/hooks/useMutation";
import { BadgeCollection } from "@/components/profile/BadgeCollection";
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
import { ProfilePhotoSheet } from "@/components/profile/ProfilePhotoSheet";
import { AvatarPeek } from "@/components/profile/AvatarPeek";
import { useLongPress } from "@/hooks/useLongPress";
import { POST_DELETED_EVENT } from "@/lib/localPosts";

interface ProfileUser extends AuthUser { followers?: string[]; following?: string[] }

/** El perfil propio es una pestaña de la barra: lo último que se vio queda en memoria para mostrarlo apenas se vuelve. */
interface OwnProfileSnapshot {
  user: ProfileUser;
  posts: Post[];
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
  const [visitTab, setVisitTab] = useState<string>(badgeToOpen ? "Insignias" : "Posts");
  // En el propio se vuelve a la pestaña donde se estaba; un perfil ajeno o el link de una insignia arrancan de cero.
  const remembersTab = isOwnTab && !badgeToOpen;
  const activeTab = remembersTab ? keptTab : visitTab;
  const setActiveTab = remembersTab ? setKeptTab : setVisitTab;
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [userPosts, setUserPosts] = useState<Post[]>(snapshot?.posts ?? []);

  const isMyProfile = Boolean(currentUser?.id && profileUser?.id === currentUser.id);

  // Foto de perfil: tocar la tuya abre la hoja para cambiarla; mantener apretada cualquiera la muestra grande.
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [peekingAvatar, setPeekingAvatar] = useState(false);
  const rawAvatar = profileUser?.avatarUrl;
  const avatarSrc = isValidImageUrl(rawAvatar) ? rawAvatar.trim() : "";
  const avatarPress = useLongPress({
    disabled: !isMyProfile && !avatarSrc,
    onTap: () => {
      if (isMyProfile) setShowPhotoSheet(true);
    },
    onLongPress: () => {
      if (avatarSrc) setPeekingAvatar(true);
    },
    onRelease: () => setPeekingAvatar(false),
  });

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

  // Una publicación eliminada (desde su detalle) desaparece de la grilla aunque esta pantalla siga montada.
  useEffect(() => {
    const onDeleted = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) setUserPosts((prev) => prev.filter((post) => post.id !== id));
    };
    window.addEventListener(POST_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(POST_DELETED_EVENT, onDeleted);
  }, []);

  useEffect(() => {
    if (snapshotKey && profileUser && !isLoadingProfile) {
      writeScreenData<OwnProfileSnapshot>(snapshotKey, { user: profileUser, posts: userPosts });
    }
  }, [snapshotKey, profileUser, userPosts, isLoadingProfile]);

  useEffect(() => {
    if (!username) return;

    const fetchProfileData = async () => {
      const refreshing = shownUsername.current === username;
      try {
        if (!refreshing) setIsLoadingProfile(true);
        setError(null);
        const data = await loadScreenData(`profile-request:${username}`, () => usersApi.getUserProfile(username), reloadKey > 0);
        setProfileUser(data.user);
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
        setProfileUser((prev) => prev ? ({
          ...prev,
          followers: [...(prev.followers || []), ...(currentUser ? [currentUser.id] : [])],
        }) : prev);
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
          setProfileUser((prev) => prev ? ({
            ...prev,
            followers: (prev.followers || []).filter(
              (id: string) => id !== currentUser?.id,
            ),
          }) : prev);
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
      setProfileUser((prev) => prev ? ({
        ...prev,
        followers: (prev.followers || []).filter((id) => id !== currentUser?.id),
        following: (prev.following || []).filter((id) => id !== currentUser?.id),
      }) : prev);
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
    return <ProfileSkeleton isMine={looksMine} showBack={!looksMine || fromSearch || fromCommunities} />;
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
    { id: "Posts", label: "Publicaciones", icon: Grid3X3 },
    { id: "Insignias", label: "Insignias", icon: Award },
  ];

  const showBack = !isMyProfile || fromSearch || fromCommunities;
  const showContent = isMyProfile || (canViewContent && !isBlocked);
  const roleLabel = profileUser.role === "USER" ? "Raver" : profileUser.role;
  const actionButton =
    "h-11 rounded-xl bg-surface-2 border border-line-strong text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-[#23272D] transition-colors focus-visible:outline-2 focus-visible:outline-accent";

  const openDirectChat = async () => {
    try {
      const data = await usersApi.createDirectChat(profileUser.id);
      router.push(`/chat/${data.id}`);
    } catch (err) {
      console.error("Error creating chat", err);
    }
  };

  const followActions = (sizeClass: string) => (
    <>
      <Button
        onClick={toggleFollow}
        disabled={isFollowingLoading || isUnfollowingLoading}
        variant={followStatus === "none" ? "primary" : "secondary"}
        aria-pressed={followStatus !== "none"}
        className={cn("rounded-xl text-sm", sizeClass)}
      >
        {followStatus === "following" ? "Siguiendo" : followStatus === "requested" ? "Solicitado" : "Seguir"}
      </Button>
      <button type="button" onClick={() => void openDirectChat()} className={cn(actionButton, sizeClass)}>
        Mensaje
      </button>
    </>
  );

  const shareProfile = () =>
    shareLink({ title: `@${profileUser.username} en root`, url: appUrl(`/profile/${profileUser.username}`) });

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
        <ScreenTitle className="flex-1">Perfil</ScreenTitle>
        <HeaderCapsule clear>
        <button
          type="button"
          onClick={() => void shareProfile()}
          aria-label="Compartir perfil"
          title="Compartir perfil"
          className={HEADER_ACTION}
        >
          <Share2 className={HEADER_ACTION_ICON} aria-hidden="true" />
        </button>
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
        <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 pt-5 flex items-center gap-[18px] md:gap-10 md:pt-6 lg:px-0 lg:pt-4 lg:gap-0">
          <button
            type="button"
            {...avatarPress}
            aria-label={isMyProfile ? "Cambiar foto de perfil" : `Foto de perfil de ${profileUser.name}`}
            aria-haspopup={isMyProfile ? "dialog" : undefined}
            tabIndex={isMyProfile ? 0 : -1}
            className={cn(
              "relative size-[88px] shrink-0 rounded-full overflow-hidden bg-surface-2 md:size-[128px] lg:size-[150px] lg:mx-[70px]",
              "select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]",
              "transition-transform duration-150 active:scale-[0.96]",
              isMyProfile ? "cursor-pointer ring-2 ring-accent ring-offset-[3px] ring-offset-bg focus-visible:outline-none focus-visible:ring-4" : "cursor-default",
            )}
          >
            {avatarSrc ? (
              <Image
                src={avatarSrc}
                alt=""
                fill
                priority
                draggable={false}
                sizes="(min-width: 1024px) 150px, (min-width: 768px) 128px, 88px"
                className="object-cover pointer-events-none"
              />
            ) : (
              <span className="size-full flex items-center justify-center text-2xl font-semibold md:text-5xl">
                {profileUser.name?.charAt(0)}
              </span>
            )}
          </button>
          {avatarSrc && <AvatarPeek open={peekingAvatar} src={avatarSrc} name={profileUser.name} />}
          {isMyProfile && (
            <ProfilePhotoSheet
              isOpen={showPhotoSheet}
              onClose={() => setShowPhotoSheet(false)}
              currentPhoto={avatarSrc}
              onChange={(updated) => setProfileUser((prev) => (prev ? { ...prev, avatarUrl: updated.avatarUrl } : prev))}
            />
          )}

          <div className="min-w-0 flex-1 flex flex-col gap-2 md:gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex min-w-0 items-center gap-5">
                <span className="flex min-w-0 items-center gap-1.5">
                  <h2 className="m-0 min-w-0 text-[22px] font-bold truncate md:text-2xl">{profileUser.name}</h2>
                  {profileUser.isKycVerified && <VerifiedBadge size="lg" />}
                </span>
                {!isMyProfile && !isBlocked && (
                  <div className="hidden shrink-0 md:flex gap-2">{followActions("h-9 px-6")}</div>
                )}
              </div>
              <span className="text-sm text-ink-2 truncate flex items-center gap-1">
                @{profileUser.username}
                {profileUser.isPrivate && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Perfil privado" />}
              </span>
              <span className="mt-1 flex flex-wrap gap-1.5">
                <span className="label-mono px-2 py-1 rounded-full bg-surface-2 text-ink-2">{roleLabel}</span>
                {!profileUser.isKycVerified && (
                  <span className="label-mono px-2 py-1 rounded-full bg-surface-2 text-ink-3">Sin verificar</span>
                )}
              </span>
            </div>
            <div className="flex gap-[18px] text-sm text-ink-2 md:gap-8 md:text-[15px]">
              {showContent ? (
                <>
                  <Link
                    href={`/profile/${encodeURIComponent(profileUser.username)}/follows?tab=followers`}
                    className="rounded-md hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <span className="num-mono text-base font-semibold text-ink">{profileUser.followers?.length || 0}</span> seguidores
                  </Link>
                  <Link
                    href={`/profile/${encodeURIComponent(profileUser.username)}/follows?tab=following`}
                    className="rounded-md hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <span className="num-mono text-base font-semibold text-ink">{profileUser.following?.length || 0}</span> seguidos
                  </Link>
                </>
              ) : (
                <>
                  {/* Privado y sin seguir: se ven las cantidades, no las listas. */}
                  <span><span className="num-mono text-base font-semibold text-ink">{profileUser.followers?.length || 0}</span> seguidores</span>
                  <span><span className="num-mono text-base font-semibold text-ink">{profileUser.following?.length || 0}</span> seguidos</span>
                </>
              )}
            </div>
            {profileUser.bio && (
              <p className="m-0 whitespace-pre-line text-sm leading-[1.4] text-ink [overflow-wrap:anywhere] md:max-w-md md:text-[15px]">{profileUser.bio}</p>
            )}
          </div>
        </div>

        {!isMyProfile && !isBlocked && (
          <div className="w-full max-w-3xl mx-auto px-4 pt-4 grid grid-cols-2 gap-2 md:hidden">{followActions("h-11")}</div>
        )}

        {isMyProfile && !profileUser.isKycVerified && (
          <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 pt-3 md:pt-6 lg:px-0">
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

        {!showContent && !isBlocked && (
          <section className="mt-6 w-full max-w-3xl mx-auto lg:max-w-[935px] px-4 md:mt-10 lg:px-0">
            <div className="rounded-card border border-line bg-surface px-5 py-8 flex flex-col items-center gap-3 text-center">
              <span className="size-12 rounded-full bg-surface-2 flex items-center justify-center">
                <Lock className="size-5 text-ink-2" aria-hidden="true" />
              </span>
              <h3 className="m-0 text-[17px] font-semibold">Esta cuenta es privada</h3>
              <p className="m-0 max-w-xs text-sm text-ink-2">
                {followStatus === "requested"
                  ? "Le mandaste una solicitud. Cuando la acepte vas a ver sus posts e insignias."
                  : "Seguila para ver sus posts e insignias."}
              </p>
            </div>
          </section>
        )}

        {showContent && <>
        <div className="mt-6 w-full max-w-3xl mx-auto lg:max-w-[935px] md:mt-10">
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
                  <Icon className="size-5 md:size-4" aria-hidden="true" />
                  <span className="hidden text-[13px] font-semibold md:inline" aria-hidden="true">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div key={activeTab} id={`profile-tab-${activeTab}`} role="tabpanel" aria-label={activeTab} className={cn("tab-panel-in w-full max-w-3xl mx-auto lg:max-w-[935px]", activeTab === "Posts" ? "pt-0.5 md:pt-1" : "px-4 pt-4 lg:px-0")}>
          {activeTab === "Insignias" && (
            <BadgeCollection key={`${username}:${currentUser?.id || "guest"}`} username={username} isOwner={isMyProfile} initialBadgeId={isMyProfile ? badgeToOpen : null} />
          )}
          {activeTab === "Posts" && (
            <ProfilePostsGrid
              posts={userPosts}
              isMyProfile={isMyProfile}
              onCreatePost={handleStartUpload}
            />
          )}
        </div>
        </>}

        {isMyProfile && (
          <>
            {/* Subir foto es de la pestaña Posts: en Insignias no se muestra. */}
            {activeTab === "Posts" && (
              <button
                type="button"
                onClick={handleStartUpload}
                aria-label="Subir foto"
                data-viewport-fixed=""
                className="fixed right-5 bottom-[calc(var(--root-mobile-nav-clearance)+0.75rem)] md:bottom-8 md:right-8 z-40 size-14 rounded-full bg-accent text-on-accent shadow-[0_8px_30px_rgba(212,255,0,0.35)] flex items-center justify-center hover:scale-105 active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer"
              >
                <Plus className="size-7" strokeWidth={2.4} aria-hidden="true" />
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            {/* Paso 1: el + abre el selector de fotos. Pasos 2 y 3: recorte + pie de foto y vista previa. */}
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
