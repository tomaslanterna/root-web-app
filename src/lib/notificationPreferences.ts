import type { NotificationPreferences } from "@/types/notifications";

/** Categorías de avisos push, en el orden en que se muestran en Ajustes. */
export const NOTIFICATION_PREFERENCE_KEYS: Array<keyof NotificationPreferences> = [
  "messages",
  "events",
  "social",
  "crews",
  "communities",
  "activity",
  "account",
];

/** Igual que la pantalla: una categoría que no vino del backend cuenta como prendida. */
export function isPreferenceEnabled(preferences: NotificationPreferences, key: keyof NotificationPreferences): boolean {
  return preferences[key] !== false;
}

export function enabledPreferenceCount(preferences: NotificationPreferences): number {
  return NOTIFICATION_PREFERENCE_KEYS.filter((key) => isPreferenceEnabled(preferences, key)).length;
}

/** "Todo" está prendido solo si lo están todas; con alguna apagada se ve apagado y tocarlo las prende todas. */
export function allPreferencesEnabled(preferences: NotificationPreferences): boolean {
  return enabledPreferenceCount(preferences) === NOTIFICATION_PREFERENCE_KEYS.length;
}

/** Todas las categorías en `value`, conservando cualquier otro campo que mande el backend. */
export function withAllPreferences(preferences: NotificationPreferences, value: boolean): NotificationPreferences {
  const next = { ...preferences };
  for (const key of NOTIFICATION_PREFERENCE_KEYS) next[key] = value;
  return next;
}

/** Texto corto para la cabecera del desplegable cerrado. */
export function preferencesSummary(preferences: NotificationPreferences): string {
  const enabled = enabledPreferenceCount(preferences);
  const total = NOTIFICATION_PREFERENCE_KEYS.length;
  if (enabled === total) return "Todas activadas";
  if (enabled === 0) return "Todas desactivadas";
  return `${enabled} de ${total} activadas`;
}
