"use client";

import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { NotificationPreferencesSection } from "@/components/settings/NotificationPreferencesSection";
import { SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/settings/SettingsList";
import { usePushNotifications } from "@/context/PushNotificationsContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useNotificationPreferences } from "@/hooks/useNotifications";

/** Configuración → Notificaciones: activar los avisos push, la bandeja y qué se quiere recibir. */
export default function NotificationSettingsPage() {
  const goBack = useBackNavigation("/settings");
  const push = usePushNotifications();
  const { preferences, isLoading, saveError, toggle, setAll } = useNotificationPreferences();
  const enabled = push.state === "enabled";
  const supported = push.state !== "unsupported";

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <ScreenHeader title="Notificaciones" onBack={goBack} />

      <div className="relative mx-auto w-full max-w-2xl px-5 md:px-4">
        <SettingsSection title="Avisos">
          {supported && (
            <SettingsSwitchRow
              icon="bell"
              label="Notificaciones push"
              detail={push.isLoading ? "Configurando…" : enabled ? "Activadas en este dispositivo" : "Avisos aunque no tengas la app abierta"}
              checked={enabled}
              disabled={push.isLoading}
              onToggle={() => void (enabled ? push.disable() : push.enable())}
            />
          )}
          <SettingsRow icon="send" label="Bandeja de notificaciones" href="/notifications" />
        </SettingsSection>
        {!supported && (
          <p className="m-0 px-1.5 pt-2.5 text-[12.5px] leading-snug text-ink-3">
            Los avisos push están disponibles en la app instalada para celular (Android / iOS). Por ahora no se activan desde
            el navegador web.
          </p>
        )}
        {push.error && (
          <p role="alert" className="m-0 px-1.5 pt-2.5 text-[12.5px] font-semibold text-danger">
            {push.error}
          </p>
        )}

        {preferences && (
          <NotificationPreferencesSection
            preferences={preferences}
            disabled={isLoading}
            hasSaveError={!!saveError}
            onToggle={toggle}
            onSetAll={setAll}
          />
        )}
      </div>
    </main>
  );
}
