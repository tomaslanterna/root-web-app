'use client';

import React, { useState } from 'react';
import { debugLog } from "@/lib/debugLog";
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Check } from 'lucide-react';
import { useMutation } from '@/hooks/useMutation';
import { useInterests } from '@/hooks/useInterests';
import { InterestsSheet } from '@/components/InterestsSheet';
import { EventCountrySettingsSheet, useEventCountryLabel } from '@/components/EventCountrySheet';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { Avatar } from '@/components/ui/Avatar';
import { usePushNotifications } from '@/context/PushNotificationsContext';
import { usersApi } from '@/services/users';
import { GlassSheet } from '@/components/ui/GlassSheet';
import { ProfilePhotoSheet } from '@/components/profile/ProfilePhotoSheet';
import { ConfirmModal } from '@/components/ui/Modal';
import { useAccountDeletion } from '@/hooks/useAccountDeletion';
import { useOwnBio } from '@/hooks/useOwnBio';
import { useBlocks } from '@/hooks/useBlocks';
import { usePendingFollowRequestCount } from '@/hooks/useFollowRequests';
import { useTestEventsAccess } from '@/hooks/useTestEvents';
import { TRANSFERS_MODE } from '@/lib/features';
import { canUseTransfers } from '@/lib/transfersAccess';
import { canReviewTransferDisputes } from '@/lib/transferDisputesAdmin';
import { usePaymentAccount } from '@/hooks/useTransfers';
import { paymentAccountSummary } from '@/lib/mercadoPagoConnect';
import { followRequestBadge } from '@/lib/followRequestCount';
import { BioSheet } from '@/components/settings/BioSheet';
import { NameUsernameSheet } from '@/components/settings/NameUsernameSheet';
import { SettingsChevron, SettingsRow, SettingsSection, SettingsSwitchRow } from '@/components/settings/SettingsList';
import { SUPPORT_EMAIL } from '@/lib/support';
import { canReviewEventSubmissions } from '@/lib/eventSubmissionsAdmin';
import { usePendingSubmissionCount } from '@/hooks/useEventSubmissions';
import { canUseRrppTools, rrppTicketLinksMode } from '@/lib/rrppPermissions';

/** Palabra que hay que escribir para confirmar la eliminación de la cuenta. */
const DELETE_CONFIRMATION_WORD = 'ELIMINAR';

export default function SettingsPage() {
  const router = useRouter();
  const { user, login, token, logout } = useAuth();
  const push = usePushNotifications();
  const { blocked, hasLoaded: blocksLoaded } = useBlocks();
  const [logoutError, setLogoutError] = useState<string>();
  const interests = useInterests();
  const [showInterests, setShowInterests] = useState(false);
  const [showCountry, setShowCountry] = useState(false);
  const eventCountryLabel = useEventCountryLabel();
  // Perfil privado: se cambia al instante y vuelve atrás si falla.
  const [isPrivate, setIsPrivate] = useState(!!user?.isPrivate);
  // Contador de la fila "Solicitudes de seguimiento" (sin contador si el backend no manda el dato).
  const pendingFollowRequests = usePendingFollowRequestCount(isPrivate);
  const followRequestsBadge = followRequestBadge(pendingFollowRequests);
  // "Eventos de prueba": la fila aparece solo si el backend dice que la cuenta es tester (un pedido por sesión).
  const testEventsAccess = useTestEventsAccess();
  const ticketLinksMode = rrppTicketLinksMode(user);
  // Cobros con Mercado Pago: solo se consulta para quien puede usar transferencias (por ahora, ADMIN).
  const canTransfer = canUseTransfers(user, TRANSFERS_MODE);
  const paymentAccount = usePaymentAccount(canTransfer);
  const paymentNeedsAction = paymentAccount.state === 'reconnect' || paymentAccount.state === 'wrong_country';
  const canReviewDisputes = canReviewTransferDisputes(user, TRANSFERS_MODE);
  // Eventos que manda la gente para publicar: los revisa un ADMIN.
  const canReviewSubmissions = canReviewEventSubmissions(user);
  const pendingSubmissions = usePendingSubmissionCount(canReviewSubmissions);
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
  const [showNameSheet, setShowNameSheet] = useState(false);
  const [showBioSheet, setShowBioSheet] = useState(false);
  const ownBio = useOwnBio();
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

  // Upgrade form states (Exclusivo RRPP)
  const [socials, setSocials] = useState('');
  const [contact, setContact] = useState('');
  const [productora, setProductora] = useState('');
  const [upgradeSubmitted, setUpgradeSubmitted] = useState(false);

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

  // Eventos de prueba ocultos: solo para testers (event_testers en el backend).
  const testEventsRow = testEventsAccess === 'allowed' && (
    <SettingsRow icon="test" label="Eventos de prueba" admin={canTransfer} href="/settings/test-events" />
  );

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16 relative">
      <ScreenHeader title="Configuración" onBack={() => router.back()} className="lg:max-w-none lg:px-0" />

      <div className="relative mx-auto w-full max-w-2xl px-5 md:px-4 lg:max-w-none lg:px-0">
        <button
          type="button"
          onClick={() => setShowNameSheet(true)}
          className="settings-card mt-2.5 flex w-full cursor-pointer items-center gap-3.5 !rounded-[22px] p-3.5 text-left focus-visible:outline-2 focus-visible:outline-accent md:mt-4"
        >
          <Avatar src={user?.avatarUrl ?? undefined} fallback={(user?.name || user?.username || '').charAt(0).toUpperCase()} className="size-[58px] border-0" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[18px] font-bold leading-[1.15]">{user?.name}</span>
              {user?.isKycVerified && <VerifiedBadge size="md" />}
            </span>
            <span className="truncate text-[14px] leading-[1.2] text-[rgba(245,245,247,0.55)]">@{user?.username}</span>
            <span className="mt-1 text-[13px] font-semibold leading-[1.2] text-accent">Editar perfil</span>
          </span>
          <SettingsChevron />
        </button>

        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
          <div>
            <SettingsSection title="Tu cuenta">
              <SettingsRow icon="name" label="Nombre y usuario" onClick={() => setShowNameSheet(true)} />
              <SettingsRow icon="photo" label="Foto de perfil" onClick={() => setShowEditModal(true)} />
              {ownBio.supported && (
                <SettingsRow
                  icon="bio"
                  label="Bio"
                  detail={ownBio.bio ? <span className="line-clamp-1 break-all">{ownBio.bio}</span> : 'Contá algo sobre vos'}
                  onClick={() => setShowBioSheet(true)}
                />
              )}
              <SettingsRow
                icon="verified"
                label="Verificación"
                detail="Insignia y permisos de RRPP"
                onClick={() => {
                  setUpgradeSubmitted(false);
                  setShowUpgradeModal(true);
                }}
              />
            </SettingsSection>

            <SettingsSection title="Cómo usás root">
              <SettingsRow
                icon="bell"
                label="Notificaciones"
                value={push.state === 'enabled' ? 'Activadas' : 'Desactivadas'}
                valueActive={push.state === 'enabled'}
                href="/settings/notifications"
              />
              {/* Ordenan los eventos destacados. */}
              <SettingsRow icon="genres" label="Tus géneros" value={interests.genres.join(', ') || 'Elegir'} onClick={() => setShowInterests(true)} />
              {/* Por ubicación o fijado a mano. */}
              <SettingsRow icon="country" label="País de los eventos" value={eventCountryLabel} onClick={() => setShowCountry(true)} />
            </SettingsSection>

            <SettingsSection title="Privacidad">
              <SettingsSwitchRow
                icon="lock"
                label="Perfil privado"
                detail={privacyError ? 'No se pudo guardar el cambio.' : 'Solo te ven quienes aprobás'}
                alert={!!privacyError}
                checked={isPrivate}
                disabled={savingPrivacy}
                onToggle={togglePrivacy}
              />
              {isPrivate && (
                <SettingsRow icon="requests" label="Solicitudes de seguimiento" value={followRequestsBadge} valueActive href="/settings/follow-requests" />
              )}
              <SettingsRow icon="blocked" label="Usuarios bloqueados" value={blocksLoaded ? blocked.length : undefined} href="/settings/blocked" />
            </SettingsSection>
          </div>

          <div>
            <SettingsSection title="Para RRPP y organizadores">
              {canUseRrppTools(user) && <SettingsRow icon="panel" label="Panel RRPP" href="/rrpp" />}
              {/* El RRPP edita el suyo en cada evento; un ADMIN, el de cada RRPP oficial. */}
              {ticketLinksMode && (
                <SettingsRow icon="link" label={ticketLinksMode === 'all' ? 'Links de entradas de RRPP' : 'Mis links de entradas'} href="/settings/rrpp-links" />
              )}
              <SettingsRow icon="send" label="Mandanos tu evento" href="/events/submissions" />
              {canReviewSubmissions && (
                <SettingsRow icon="review" label="Eventos enviados" admin value={pendingSubmissions || undefined} valueActive href="/settings/event-submissions" />
              )}
              {!canTransfer && testEventsRow}
            </SettingsSection>

            {/* Transfers de entradas: por ahora solo ADMIN (src/lib/transfersAccess.ts). */}
            {canTransfer && (
              <SettingsSection title="Pagos y transfers">
                {/* Debajo del nombre, solo si hay que hacer algo para seguir cobrando. */}
                <SettingsRow
                  icon="card"
                  label="Cobros con Mercado Pago"
                  detail={paymentNeedsAction && paymentAccountSummary(paymentAccount.state)}
                  alert
                  href="/settings/payments"
                />
                <SettingsRow icon="transfers" label="Transferencias" admin href="/transfers" />
                {canReviewDisputes && <SettingsRow icon="flag" label="Reclamos de transferencias" admin href="/settings/transfer-disputes" />}
                {testEventsRow}
              </SettingsSection>
            )}

            <SettingsSection title="Ayuda y legal">
              <SettingsRow icon="support" label="Soporte" detail={SUPPORT_EMAIL} href="/support" />
              <SettingsRow icon="terms" label="Términos y condiciones" href="/terms" />
              <SettingsRow icon="privacy" label="Política de privacidad" href="/privacy" />
            </SettingsSection>

            <div className="settings-card mt-[26px]">
              <button type="button" onClick={handleLogout} disabled={loggingOut} className="settings-row settings-row--action justify-center text-[15.5px] font-semibold !text-[#FF8A80]">
                {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
              </button>
              {/* Pide confirmación escribiendo ELIMINAR. */}
              <button type="button" onClick={openDeleteModal} disabled={isDeleting} className="settings-row settings-row--action justify-center text-[15.5px] !text-[rgba(255,138,128,0.75)]">Eliminar cuenta</button>
            </div>
            {logoutError && (
              <p className="m-0 px-1.5 pt-2.5 text-[12.5px] font-semibold text-danger" role="alert">
                {logoutError}
              </p>
            )}
          </div>
        </div>

        <p className="m-0 pt-5 text-center text-[12px] text-ink-3">root · Hecho en Uruguay</p>
      </div>

      <BioSheet open={showBioSheet} onClose={() => setShowBioSheet(false)} bio={ownBio.bio} isSaving={ownBio.isSaving} onSave={ownBio.saveBio} />
      <NameUsernameSheet open={showNameSheet} onClose={() => setShowNameSheet(false)} />

      <EventCountrySettingsSheet isOpen={showCountry} onClose={() => setShowCountry(false)} />

      <ProfilePhotoSheet isOpen={showEditModal} onClose={() => setShowEditModal(false)} />

      {/* Upgrade a RRPP */}
      <GlassSheet
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        title="Upgrade a RRPP"
        subtitle="Solicitud de cuenta y difusión para eventos"
      >
        <div className="px-3 pt-1">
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
        </div>
      </GlassSheet>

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
