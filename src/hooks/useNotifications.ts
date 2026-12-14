"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import {
  getNotifications,
  getNotificationPreferences,
  markAllNotificationsRead,
  markNotificationRead,
  notificationPath,
  updateNotificationPreferences,
} from "@/services/notifications";
import { parsePendingFollowRequests, setFollowRequestCount } from "@/lib/followRequestCount";
import { groupNotifications, type NotificationGroup } from "@/lib/notificationGroups";
import { isPreferenceEnabled, withAllPreferences } from "@/lib/notificationPreferences";
import type { AppNotification, NotificationPreferences } from "@/types/notifications";

/** Con un backend viejo (una fila por mensaje) se marcan como mucho estas filas por toque; el resto queda agrupado igual. */
const MAX_GROUP_READS = 20;

export function useNotifications() {
  const { user } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  const list = useMutation(getNotifications, {
    onSuccess: (page) => {
      setItems(page.data);
      setUnreadCount(page.unreadCount);
      setHasLoaded(true);
      // El mismo resumen trae las solicitudes de seguimiento pendientes (contador de Ajustes).
      if (user) setFollowRequestCount(user.id, parsePendingFollowRequests(page));
    },
  });
  const load = list.mutate;
  useEffect(() => {
    if (!user) return;
    void load(0).catch(() => setHasLoaded(true));
  }, [user, load]);
  // Los mensajes de un mismo chat (una crew, por ejemplo) se muestran en una sola fila.
  const groups = useMemo(() => groupNotifications(items), [items]);
  const markRead = useCallback(async (group: NotificationGroup) => {
    const unreadIds = new Set(items.filter((entry) => !entry.readAt && group.ids.includes(entry.id)).map((entry) => entry.id));
    if (unreadIds.size === 0) return;
    const ids = [...unreadIds].slice(0, MAX_GROUP_READS);
    await Promise.all(ids.map((id) => markNotificationRead(id)));
    const readAt = new Date().toISOString();
    const marked = new Set(ids);
    setItems((current) => current.map((entry) => marked.has(entry.id) ? { ...entry, readAt } : entry));
    setUnreadCount((current) => Math.max(0, current - marked.size));
  }, [items]);
  const markAll = useCallback(async () => {
    await markAllNotificationsRead();
    const readAt = new Date().toISOString();
    setItems((current) => current.map((entry) => entry.readAt ? entry : { ...entry, readAt }));
    setUnreadCount(0);
  }, []);
  const pathFor = useCallback((item: AppNotification) => user ? notificationPath({ ...item.data, type: item.type, recipient_id: user.id }, user.id) : null, [user]);
  return { items, groups, unreadCount, hasLoaded, isLoading: list.isLoading, error: list.error, markRead, markAll, pathFor, reload: () => load(0) };
}

export function useNotificationPreferences() {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState<NotificationPreferences>();
  const load = useMutation(getNotificationPreferences, { onSuccess: setPreferences });
  const save = useMutation(updateNotificationPreferences, { onSuccess: setPreferences });
  const loadPreferences = load.mutate;
  useEffect(() => {
    if (user) void loadPreferences(undefined).catch(() => undefined);
  }, [user, loadPreferences]);
  /** Cambia al instante y vuelve atrás si falla el guardado. El PUT lleva todas las categorías juntas. */
  const apply = useCallback((change: (current: NotificationPreferences) => NotificationPreferences) => {
    if (!preferences || save.isLoading) return;
    const next = change(preferences);
    setPreferences(next);
    void save.mutate(next).catch(() => setPreferences(preferences));
  }, [preferences, save]);
  const toggle = useCallback((key: keyof NotificationPreferences) => {
    apply((current) => ({ ...current, [key]: !isPreferenceEnabled(current, key) }));
  }, [apply]);
  /** "Todo": prende o apaga todas las categorías en una sola request. */
  const setAll = useCallback((value: boolean) => {
    apply((current) => withAllPreferences(current, value));
  }, [apply]);
  return { preferences, toggle, setAll, isLoading: load.isLoading || save.isLoading, isSaving: save.isLoading, error: load.error || save.error, saveError: save.error };
}
