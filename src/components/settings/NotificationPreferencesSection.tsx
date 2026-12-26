import {
  NOTIFICATION_PREFERENCE_KEYS,
  allPreferencesEnabled,
  isPreferenceEnabled,
  preferencesSummary,
} from "@/lib/notificationPreferences";
import { SettingsSection, SettingsSwitchRow } from "@/components/settings/SettingsList";
import type { NotificationPreferences } from "@/types/notifications";

const preferenceLabels: Record<keyof NotificationPreferences, { title: string; description: string }> = {
  messages: { title: "Mensajes", description: "Chats directos y squads" },
  events: { title: "Eventos", description: "Recordatorios, horarios y reseñas" },
  social: { title: "Social", description: "Seguidores, likes y comentarios" },
  crews: { title: "Crews", description: "Matches e invitaciones" },
  communities: { title: "Comunidades", description: "Anuncios importantes" },
  activity: { title: "Actividad", description: "Insignias, pasos y rankings" },
  account: { title: "Cuenta", description: "Verificación de identidad y cumpleaños" },
};

interface NotificationPreferencesSectionProps {
  preferences: NotificationPreferences;
  disabled: boolean;
  hasSaveError: boolean;
  onToggle: (key: keyof NotificationPreferences) => void;
  onSetAll: (value: boolean) => void;
}

/**
 * "Qué querés recibir": un interruptor maestro "Todo" y una fila por categoría.
 * "Todo" se ve prendido solo si están todas prendidas; con alguna apagada se ve apagado y tocarlo las prende todas.
 */
export function NotificationPreferencesSection({ preferences, disabled, hasSaveError, onToggle, onSetAll }: NotificationPreferencesSectionProps) {
  const allOn = allPreferencesEnabled(preferences);
  return (
    <>
      <SettingsSection title="Qué querés recibir">
        <SettingsSwitchRow label="Todo" detail={preferencesSummary(preferences)} checked={allOn} disabled={disabled} onToggle={() => onSetAll(!allOn)} />
        {NOTIFICATION_PREFERENCE_KEYS.map((key) => (
          <SettingsSwitchRow
            key={key}
            label={preferenceLabels[key].title}
            detail={preferenceLabels[key].description}
            checked={isPreferenceEnabled(preferences, key)}
            disabled={disabled}
            onToggle={() => onToggle(key)}
          />
        ))}
      </SettingsSection>
      <p className="m-0 px-1.5 pt-2.5 text-[12.5px] leading-snug text-ink-3">
        La bandeja conserva todas las novedades; estos controles administran los avisos push.
      </p>
      {hasSaveError && (
        <p role="alert" className="m-0 px-1.5 pt-2 text-[12.5px] font-semibold text-danger">
          No se pudo guardar el cambio. Probá de nuevo.
        </p>
      )}
    </>
  );
}
