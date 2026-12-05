'use client';

import React, { useState, useRef, useEffect } from 'react';
import { debugLog } from "@/lib/debugLog";
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  LogOut,
  ChevronLeft,
  ChevronRight,
  Zap,
  Bell,
  Camera,
  Check,
  Loader2,
  Music,
  Lock,
  UserCheck,
  FileText,
  ShieldCheck,
  LifeBuoy,
  Ban,
  Trash2,
  CalendarPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useMutation } from '@/hooks/useMutation';
import { useInterests } from '@/hooks/useInterests';
import { InterestsSheet } from '@/components/InterestsSheet';
import { SwipeBack } from "@/components/ui/SwipeBack";
import { Button } from '@/components/ui/Button';
import { usePushNotifications } from '@/context/PushNotificationsContext';
import { usersApi } from '@/services/users';
import { cn } from '@/lib/utils';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { compressImageToJpeg } from '@/lib/compressImage';
import { ConfirmModal } from '@/components/ui/Modal';
import { useAccountDeletion } from '@/hooks/useAccountDeletion';
import { useNotificationPreferences } from '@/hooks/useNotifications';
import type { NotificationPreferences } from '@/types/notifications';
import { SUPPORT_EMAIL } from '@/lib/support';

/** Palabra que hay que escribir para confirmar la eliminación de la cuenta. */
const DELETE_CONFIRMATION_WORD = 'ELIMINAR';

const notificationPreferenceLabels: Array<{ key: keyof NotificationPreferences; title: string; description: string }> = [
  { key: 'messages', title: 'Mensajes', description: 'Chats directos y squads' },
  { key: 'events', title: 'Eventos', description: 'Recordatorios, horarios y reseñas' },
  { key: 'social', title: 'Social', description: 'Seguidores, likes y comentarios' },
  { key: 'crews', title: 'Crews', description: 'Matches e invitaciones' },
  { key: 'communities', title: 'Comunidades', description: 'Anuncios importantes' },
  { key: 'activity', title: 'Actividad', description: 'Insignias, pasos y rankings' },
  { key: 'account', title: 'Cuenta', description: 'Identidad y transferencias' },
];

export default function SettingsPage() {
  const router = useRouter();
  const { user, login, token, logout } = useAuth();
  const push = usePushNotifications();
  const notificationPreferences = useNotificationPreferences();
  const [logoutError, setLogoutError] = useState<string>();
  const interests = useInterests();
  const [showInterests, setShowInterests] = useState(false);
  // Perfil privado: se cambia al instante y vuelve atrás si falla.
  const [isPrivate, setIsPrivate] = useState(!!user?.isPrivate);
  const { mutate: savePrivacy, isLoading: savingPrivacy, error: privacyError } = useMutation(usersApi.setPrivacy, {
    onSuccess: (value) => {
      if (user && token) login(token, { ...user, isPrivate: value });
    },
    onError: (_err, value) => setIsPrivate(!value),
  });
  const togglePrivacy = () => {
    const next = !isPrivate;
    setIsPrivate(next);
    void savePrivacy(next).catch(() => undefined);
  };
  const [loggingOut, setLoggingOut] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  // Eliminar cuenta: modal que explica los 30 días y pide escribir ELIMINAR.
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const { deleteAccount, isDeleting, error: deleteError } = useAccountDeletion();
  const canDelete = deleteConfirmation.trim().toUpperCase() === DELETE_CONFIRMATION_WORD;
  const openDeleteModal = () => {
    setDeleteConfirmation('');
    setShowDeleteModal(true);
  };

  // Edit Avatar states
  const [avatarUrl, setAvatarUrl] = useState('');
  // Archivo ya comprimido listo para subir; `avatarUrl` es solo la vista previa.
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // Quitar foto: el sheet pasa a un paso de confirmación antes de borrarla.
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const { mutate: removeAvatar, isLoading: removingAvatar } = useMutation(usersApi.removeAvatar, {
    onSuccess: (res) => {
      if (user && token) login(token, { ...user, ...res, avatarUrl: undefined });
      setAvatarUrl('');
      setAvatarFile(null);
      setConfirmRemoveAvatar(false);
      setShowEditModal(false);
    },
    onError: (err) => {
      const status = err.response?.status;
      const data = err.response?.data as { message?: string; error?: string } | undefined;
      setConfirmRemoveAvatar(false);
      setEditError(
        status === 404 || status === 405
          ? 'Todavía no se puede quitar la foto. Probá de nuevo más tarde.'
          : data?.message || data?.error || 'No pudimos quitar la foto. Probá de nuevo.',
      );
    },
  });
  const handleRemoveAvatar = () => {
    setEditError(null);
    void removeAvatar(undefined).catch(() => undefined);
  };

  // Upgrade form states (Exclusivo RRPP)
  const [socials, setSocials] = useState('');
  const [contact, setContact] = useState('');
  const [productora, setProductora] = useState('');
  const [upgradeSubmitted, setUpgradeSubmitted] = useState(false);

  // Sync avatar with user data
  useEffect(() => {
    if (user) {
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user, showEditModal]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError(null);
    let compressed: File;
    try {
      compressed = await compressImageToJpeg(file, 512, 0.82);
    } catch {
      setEditError('No pudimos procesar esa imagen. Probá con otra foto.');
      return;
    }
    setAvatarFile(compressed);
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === 'string') {
        setAvatarUrl(event.target.result);
      }
    };
    reader.readAsDataURL(compressed);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avatarFile) {
      setShowEditModal(false);
      return;
    }
    setSavingProfile(true);
    setEditError(null);

    try {
      // El backend sube la imagen y devuelve el usuario con la URL definitiva de la foto.
      const res = await usersApi.updateAvatar(avatarFile);
      const updatedUser = { ...user, ...res };

      if (user) {
        login(token || '', updatedUser);
      }
      setAvatarFile(null);
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setShowEditModal(false);
      }, 700);
    } catch (err: any) {
      setEditError(err.response?.data?.error || err.response?.data?.message || err.message || 'Error al guardar la foto.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    setLogoutError(undefined);
    try {
      await logout();
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : 'No pudimos cerrar sesión.',
      );
    } finally {
      setLoggingOut(false);
    }
  };

  const handleUpgradeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    debugLog('Upgrade requested:', { role: 'RRPP', socials, contact, productora });
    setUpgradeSubmitted(true);
    setTimeout(() => {
      setUpgradeSubmitted(false);
      setShowUpgradeModal(false);
    }, 1200);
  };

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16 relative">
      {/* Header unificado Nocturno Editorial */}
      <header className="sticky top-0 z-30 w-full bg-bg/95 backdrop-blur-md border-b border-line lg:static lg:border-b-0 lg:bg-transparent lg:backdrop-blur-none">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3 lg:max-w-none lg:px-0 lg:pt-2 lg:pb-6">
          <SwipeBack />
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Volver"
            className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">
            Configuración
          </h1>
        </div>
      </header>

      <div className="w-full max-w-2xl mx-auto px-4 pt-5 space-y-4 lg:max-w-none lg:px-0 lg:pt-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0 lg:items-start">
        {/* Notificaciones */}
        <section className="rounded-card border border-line bg-surface p-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
              <Bell className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Notificaciones push
              </h2>
              <p className="text-xs text-ink-2">
                Recibí avisos de eventos, chats y novedades aunque no tengas la app abierta.
              </p>
            </div>
          </div>
          {push.state === 'unsupported' ? (
            <p className="text-xs text-ink-3">
              Disponible en la app instalada para celular (Android / iOS). Por ahora no se activa
              desde el navegador web.
            </p>
          ) : (
            <Button
              type="button"
              disabled={push.isLoading || loggingOut}
              onClick={() => {
                void (push.state === 'enabled' ? push.disable() : push.enable());
              }}
              variant={push.state === 'enabled' ? 'secondary' : 'primary'}
              size="sm"
              className="rounded-control font-bold"
            >
              {push.isLoading
                ? 'Configurando…'
                : push.state === 'enabled'
                  ? 'Desactivar notificaciones'
                  : 'Activar notificaciones'}
            </Button>
          )}
          {push.state === 'enabled' && (
            <p className="text-xs font-semibold text-accent" role="status">
              Notificaciones activadas en este dispositivo.
            </p>
          )}
          {push.error && (
            <p className="text-xs font-semibold text-danger" role="alert">
              {push.error}
            </p>
          )}
          <button type="button" onClick={() => router.push('/notifications')} className="flex min-h-11 w-full items-center justify-between border-t border-line pt-3 text-left text-sm font-semibold text-ink">
            Ver bandeja de notificaciones
            <ChevronRight className="size-4 text-ink-3" aria-hidden="true" />
          </button>
        </section>

        {notificationPreferences.preferences && (
          <section className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="border-b border-line p-4">
              <h2 className="m-0 text-base font-bold">Qué querés recibir</h2>
              <p className="mt-1 text-xs text-ink-2">La bandeja conserva todas las novedades; estos controles administran los avisos push.</p>
            </div>
            <div className="divide-y divide-line">
              {notificationPreferenceLabels.map((preference) => {
                const enabled = notificationPreferences.preferences?.[preference.key] ?? true;
                return (
                  <button key={preference.key} type="button" role="switch" aria-checked={enabled} disabled={notificationPreferences.isLoading} onClick={() => notificationPreferences.toggle(preference.key)} className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-3 text-left disabled:opacity-60">
                    <span>
                      <span className="block text-sm font-semibold">{preference.title}</span>
                      <span className="mt-0.5 block text-xs text-ink-2">{preference.description}</span>
                    </span>
                    <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", enabled ? "bg-accent" : "bg-surface-2 border border-line-strong")}>
                      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform", enabled ? "translate-x-[22px] bg-on-accent" : "translate-x-0.5")} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Opciones de configuración */}
        <div className="bg-surface border border-line rounded-card overflow-hidden divide-y divide-line lg:col-start-2 lg:row-start-1 lg:row-span-2">
          {/* Perfil privado: seguir requiere que aceptes la solicitud. */}
          <div className="w-full flex items-center justify-between gap-3 p-4.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <Lock className="size-5" />
              </div>
              <div className="min-w-0">
                <span id="privacy-label" className="font-bold text-ink block text-[15px]">Perfil privado</span>
                <span className="text-xs text-ink-2 block">
                  {isPrivate ? 'Solo tus seguidores ven tus posts, insignias y listas.' : 'Cualquiera puede ver tu perfil y seguirte.'}
                </span>
                {privacyError && <span role="alert" className="text-xs text-danger block">No se pudo guardar el cambio.</span>}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              aria-labelledby="privacy-label"
              disabled={savingPrivacy}
              onClick={togglePrivacy}
              className={cn(
                'relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                isPrivate ? 'bg-accent' : 'bg-surface-2 border border-line-strong',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-1/2 size-5 -translate-y-1/2 rounded-full transition-[left,background-color] duration-200',
                  isPrivate ? 'left-[26px] bg-on-accent' : 'left-1 bg-ink-2',
                )}
              />
            </button>
          </div>

          {isPrivate && (
            <Link
              href="/settings/follow-requests"
              className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                  <UserCheck className="size-5" />
                </div>
                <div>
                  <span className="font-bold text-ink block text-[15px]">Solicitudes de seguimiento</span>
                  <span className="text-xs text-ink-2">Aceptá o rechazá quién te quiere seguir</span>
                </div>
              </div>
              <ChevronRight className="size-5 text-ink-3" />
            </Link>
          )}

          {/* Usuarios bloqueados: siempre visible, aunque el perfil sea público. */}
          <Link
            href="/settings/blocked"
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <Ban className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">Usuarios bloqueados</span>
                <span className="text-xs text-ink-2">Cuentas que no te ven ni te pueden escribir</span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </Link>

          {/* Mandanos tu evento: los envíos y su estado. */}
          <Link
            href="/events/submissions"
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <CalendarPlus className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">Mandanos tu evento</span>
                <span className="text-xs text-ink-2">Tus envíos y su estado de revisión</span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </Link>

          {/* Intereses musicales: ordenan los eventos destacados. */}
          <button
            type="button"
            onClick={() => setShowInterests(true)}
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <Music className="size-5" />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-ink block text-[15px]">Tus géneros</span>
                <span className="text-xs text-ink-2 block truncate">
                  {interests.genres.length > 0 ? interests.genres.join(' · ') : 'Elegí qué música te gusta'}
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3 shrink-0" />
          </button>

          {/* Foto de Perfil */}
          <button
            type="button"
            onClick={() => {
              setAvatarUrl(user?.avatarUrl || '');
              setAvatarFile(null);
              setEditError(null);
              setConfirmRemoveAvatar(false);
              setShowEditModal(true);
            }}
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <Camera className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">
                  Foto de Perfil
                </span>
                <span className="text-xs text-ink-2">
                  Cambiá tu imagen de perfil
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </button>

          {/* Upgrade */}
          <button
            type="button"
            onClick={() => {
              setUpgradeSubmitted(false);
              setShowUpgradeModal(true);
            }}
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <Zap className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">
                  Hacer Upgrade de Perfil
                </span>
                <span className="text-xs text-ink-2">
                  Solicitá insignia y permisos de RRPP
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </button>

          {/* Términos y Condiciones */}
          <Link
            href="/terms"
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <FileText className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">
                  Términos y Condiciones
                </span>
                <span className="text-xs text-ink-2">
                  Reglas de uso y convivencia en Root
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </Link>

          {/* Política de Privacidad */}
          <Link
            href="/privacy"
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">
                  Política de Privacidad
                </span>
                <span className="text-xs text-ink-2">
                  Tratamiento y protección de tus datos
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </Link>

          {/* Soporte */}
          <Link
            href="/support"
            className="w-full flex items-center justify-between p-4.5 hover:bg-surface-2 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
                <LifeBuoy className="size-5" />
              </div>
              <div>
                <span className="font-bold text-ink block text-[15px]">
                  Soporte
                </span>
                <span className="text-xs text-ink-2">
                  {SUPPORT_EMAIL}
                </span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3" />
          </Link>

          {/* Cerrar Sesión */}
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center justify-between p-4.5 hover:bg-danger/10 transition-colors cursor-pointer text-left group"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-danger/10 rounded-control text-danger shrink-0">
                <LogOut className="size-5" />
              </div>
              <span className="font-bold text-danger text-[15px]">
                {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
              </span>
            </div>
            <ChevronRight className="size-5 text-ink-3 group-hover:text-danger transition-colors" />
          </button>

          {/* Eliminar cuenta: pide confirmación escribiendo ELIMINAR. */}
          <button
            type="button"
            onClick={openDeleteModal}
            disabled={isDeleting}
            className="w-full flex items-center justify-between p-4.5 hover:bg-danger/10 transition-colors cursor-pointer text-left group"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-danger/10 rounded-control text-danger shrink-0">
                <Trash2 className="size-5" />
              </div>
              <div>
                <span className="font-bold text-danger block text-[15px]">Eliminar cuenta</span>
                <span className="text-xs text-ink-2">Borra tu cuenta y tus datos</span>
              </div>
            </div>
            <ChevronRight className="size-5 text-ink-3 group-hover:text-danger transition-colors" />
          </button>
        </div>

        {logoutError && (
          <p className="text-xs font-semibold text-danger px-1 lg:col-start-2" role="alert">
            {logoutError}
          </p>
        )}
      </div>

      {/* Edit Avatar BottomSheet */}
      <BottomSheet
        isOpen={showEditModal}
        onClose={() => {
          if (removingAvatar) return;
          setConfirmRemoveAvatar(false);
          setShowEditModal(false);
        }}
        icon={<Camera className="size-4 text-accent" />}
        title="Foto de Perfil"
        subtitle="Actualizá tu imagen en root"
        ariaLabel="Cambiar foto de perfil"
        initialHeight={480}
      >
        {confirmRemoveAvatar ? (
          <div className="p-5 flex flex-col items-center gap-5 text-center">
            <div className="flex items-center gap-4 pt-2" aria-hidden="true">
              <div className="size-20 rounded-full overflow-hidden border-2 border-line bg-surface-2 opacity-60">
                {user?.avatarUrl && <img src={user.avatarUrl} alt="" className="size-full object-cover" />}
              </div>
              <ChevronRight className="size-5 text-ink-3" />
              <div className="size-20 rounded-full border-2 border-line bg-surface-2 flex items-center justify-center">
                <span className="text-2xl font-bold text-ink-2">
                  {user?.name ? user.name[0]?.toUpperCase() : 'U'}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="font-display text-lg font-bold text-ink">¿Quitar tu foto de perfil?</p>
              <p className="text-sm text-ink-2 max-w-xs">
                En tu perfil se va a ver la inicial de tu nombre. Podés subir otra foto cuando quieras.
              </p>
            </div>
            <div className="w-full flex flex-col gap-2.5 pt-2 pb-6">
              <Button
                type="button"
                variant="danger"
                onClick={handleRemoveAvatar}
                disabled={removingAvatar}
                className="w-full h-12 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 bg-danger text-on-accent border-transparent hover:bg-danger/90"
              >
                {removingAvatar ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Quitando…
                  </>
                ) : (
                  'Quitar foto'
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmRemoveAvatar(false)}
                disabled={removingAvatar}
                className="w-full h-12 text-sm font-bold"
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSaveProfile} className="p-5 flex flex-col items-center gap-5">
          {/* Avatar Preview & File Input Trigger */}
          <div className="flex flex-col items-center gap-3 pt-2">
            <div className="relative group">
              <div className="size-32 rounded-full overflow-hidden border-2 border-line bg-surface-2 flex items-center justify-center shadow-lg">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="text-3xl font-bold text-ink-2">
                    {user?.name ? user.name[0]?.toUpperCase() : 'U'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-1 right-1 size-10 bg-accent text-on-accent rounded-full shadow-lg flex items-center justify-center hover:bg-accent-hover transition-transform active:scale-95 cursor-pointer"
                title="Elegir foto"
              >
                <Camera className="size-5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </div>

            <div className="text-center">
              <p className="text-sm font-bold text-ink">
                {user?.name || 'Usuario'}
              </p>
              {user?.username && (
                <p className="text-xs text-ink-3">@{user.username}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              Elegir otra foto de la galería
            </button>

            {user?.avatarUrl && !avatarFile && (
              <button
                type="button"
                onClick={() => {
                  setEditError(null);
                  setConfirmRemoveAvatar(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline cursor-pointer"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Quitar foto
              </button>
            )}
          </div>

          {editError && (
            <p className="text-xs text-danger bg-danger/10 border border-danger/25 rounded-control p-2.5 font-medium w-full text-center">
              {editError}
            </p>
          )}

          <div className="w-full pt-2 pb-6">
            <Button
              type="submit"
              variant="primary"
              disabled={savingProfile || saveSuccess || !avatarFile}
              className="w-full h-12 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Guardando…
                </>
              ) : saveSuccess ? (
                <>
                  <Check className="size-4 text-on-accent" />
                  ¡Foto actualizada!
                </>
              ) : (
                'Guardar Foto'
              )}
            </Button>
          </div>
        </form>
        )}
      </BottomSheet>

      {/* Upgrade BottomSheet */}
      <BottomSheet
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        icon={<Zap className="size-4 text-accent" />}
        title="Upgrade a RRPP"
        subtitle="Solicitud de cuenta y difusión para eventos"
        ariaLabel="Solicitar upgrade a RRPP"
        initialHeight={560}
      >
        {upgradeSubmitted ? (
          <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-3">
            <div className="size-14 rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center text-accent">
              <Check className="size-7" />
            </div>
            <h3 className="font-display text-xl font-bold text-ink">
              ¡Solicitud enviada!
            </h3>
            <p className="text-sm text-ink-2 max-w-xs">
              Recibimos tu solicitud de upgrade para RRPP. La revisaremos a la brevedad.
            </p>
          </div>
        ) : (
          <form onSubmit={handleUpgradeSubmit} className="p-4 sm:p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-2">
                Tipo de Cuenta
              </label>
              <div className="p-3.5 rounded-control bg-accent/10 border border-accent/35 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="label-mono px-2.5 py-1 rounded bg-accent text-on-accent font-black text-xs">
                    RRPP
                  </span>
                  <span className="text-sm font-semibold text-ink">
                    Relaciones Públicas
                  </span>
                </div>
                <Check className="size-4 text-accent" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-2">
                Redes Sociales (Ej: IG, TikTok)
              </label>
              <input
                type="text"
                required
                placeholder="@tu_usuario"
                value={socials}
                onChange={(e) => setSocials(e.target.value)}
                className="w-full bg-surface-2 border border-line rounded-control px-4 py-3 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-accent transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-2">
                Contacto (WhatsApp / Teléfono)
              </label>
              <input
                type="text"
                required
                placeholder="+54 9 11..."
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                className="w-full bg-surface-2 border border-line rounded-control px-4 py-3 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-accent transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-2">
                Productora a la que pertenecés
              </label>
              <input
                type="text"
                placeholder="Opcional..."
                value={productora}
                onChange={(e) => setProductora(e.target.value)}
                className="w-full bg-surface-2 border border-line rounded-control px-4 py-3 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-accent transition-colors"
              />
            </div>

            <div className="pt-2 pb-6">
              <Button
                type="submit"
                variant="primary"
                className="w-full h-12 text-sm font-bold uppercase tracking-wider"
              >
                Solicitar Upgrade a RRPP
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>

      <ConfirmModal
        isOpen={showDeleteModal}
        onClose={() => { if (!isDeleting) setShowDeleteModal(false); }}
        title="Eliminar cuenta"
        variant="danger"
        confirmText="Eliminar cuenta"
        isLoading={isDeleting}
        confirmDisabled={!canDelete}
        onConfirm={() => { if (canDelete) void deleteAccount().catch(() => undefined); }}
        message={'Tu cuenta se da de baja ahora: no vas a poder entrar y tu perfil, tus posts y tus fotos dejan de verse.\n\nGuardamos una copia privada de tus datos durante 30 días por seguridad (abuso, reclamos o pedidos legales). Pasado ese plazo se borra para siempre, incluidas tus fotos y tu verificación de identidad.\n\nNo se puede deshacer. Tus mensajes en chats ajenos quedan como "Usuario eliminado".'}
      >
        <label className="mt-4 block text-[13px] font-semibold text-ink-2">
          Para confirmar, escribí <span className="font-mono text-ink">{DELETE_CONFIRMATION_WORD}</span>
          <input
            type="text"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={`Escribí ${DELETE_CONFIRMATION_WORD} para confirmar`}
            className="mt-2 block w-full h-12 rounded-control border border-line-strong bg-surface-2 px-3 text-[15px] font-mono tracking-widest text-ink outline-none focus:border-danger/60"
          />
        </label>
        {deleteError && (
          <p role="alert" className="mt-3 mb-0 text-xs font-semibold text-danger">
            No pudimos eliminar tu cuenta. Intentá nuevamente.
          </p>
        )}
      </ConfirmModal>

      {showInterests && (
        <InterestsSheet
          isOpen
          mode="edit"
          options={interests.options}
          initialGenres={interests.genres}
          isSaving={interests.isSaving}
          onSave={interests.saveInterests}
          onClose={() => setShowInterests(false)}
        />
      )}
    </main>
  );
}
