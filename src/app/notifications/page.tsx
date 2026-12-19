"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, CheckCheck, ChevronLeft, LockOpen, MessageCircle, RefreshCw, ShieldCheck, Sparkles, Ticket, UserCheck, UserPlus, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/hooks/useNotifications";
import { groupCountLabel, type NotificationGroup } from "@/lib/notificationGroups";
import { cn } from "@/lib/utils";
import type { NotificationCategory } from "@/types/notifications";

const categoryIcon: Record<NotificationCategory, typeof Bell> = {
  messages: MessageCircle,
  events: CalendarDays,
  social: UserPlus,
  crews: Users,
  communities: Sparkles,
  activity: Sparkles,
  account: ShieldCheck,
};

/** Tipos con ícono propio (si no, el de la categoría). */
const typeIcon: Partial<Record<string, typeof Bell>> = {
  // Igual que la fila "Solicitudes de seguimiento" de Ajustes, a donde lleva.
  "social.follow_request": UserCheck,
  // Te aceptaron: ya ves su perfil privado.
  "social.follow_accepted": LockOpen,
  // Cuenta de Mercado Pago para cobrar: lleva a Ajustes → Cobros, con el mismo ícono.
  "payments.reconnect": Wallet,
};

/** Transferencias de entradas (transfer.*): todas con el ícono de entrada. */
function iconForType(type: string) {
  return typeIcon[type] ?? (type.startsWith("transfer.") ? Ticket : undefined);
}

function relativeTime(value: string) {
  const elapsed = new Date(value).getTime() - Date.now();
  const minutes = Math.round(elapsed / 60000);
  const formatter = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}

export default function NotificationsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const notifications = useNotifications();

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, router, user]);

  const open = async (group: NotificationGroup) => {
    await notifications.markRead(group).catch(() => undefined);
    const path = notifications.pathFor(group.item);
    if (path) router.push(path);
  };

  if (!user) return null;

  return (
    <main className="min-h-screen bg-bg pb-24 text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-bg px-4 pb-3 pt-[calc(0.75rem+var(--root-safe-top))]">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2">
          <button type="button" onClick={() => router.back()} aria-label="Volver" className="flex size-11 items-center justify-center rounded-full border border-line bg-surface">
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-display m-0 truncate text-[26px] sm:text-[28px]">Notificaciones</h1>
            {/* "Leer todas" va junto al contador: al lado del título lo pisaba en celulares. */}
            <div className="flex min-h-6 items-center gap-3">
              <p className="m-0 text-xs text-ink-2">{notifications.unreadCount ? `${notifications.unreadCount} sin leer` : "Estás al día"}</p>
              {notifications.unreadCount > 0 && (
                <button type="button" onClick={() => void notifications.markAll()} className="-my-2 flex min-h-10 items-center gap-1 px-1 text-xs font-semibold text-accent">
                  <CheckCheck className="size-4" aria-hidden="true" /> Leer todas
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-2xl px-4 py-4">
        {!notifications.hasLoaded ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((item) => <div key={item} className="h-24 animate-pulse rounded-card bg-surface" />)}
          </div>
        ) : notifications.error ? (
          <div className="rounded-card border border-line bg-surface p-7 text-center">
            <RefreshCw className="mx-auto mb-3 size-6 text-ink-3" />
            <p className="mb-4 text-sm text-ink-2">No pudimos cargar tus notificaciones.</p>
            <Button size="sm" variant="outline" onClick={() => void notifications.reload()}>Reintentar</Button>
          </div>
        ) : notifications.items.length === 0 ? (
          <div className="py-20 text-center">
            <Bell className="mx-auto mb-4 size-8 text-ink-3" />
            <h2 className="font-display text-xl">Todavía no hay novedades</h2>
            <p className="mt-2 text-sm text-ink-2">Los eventos, seguidores y crews van a aparecer acá.</p>
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {notifications.groups.map((group) => {
              const { item } = group;
              const unread = group.isUnread;
              const count = groupCountLabel(group);
              // Mensajes de una crew: ícono de crew aunque la categoría sea "mensajes".
              const Icon = iconForType(item.type) || (item.data?.chat_kind === "crew" ? Users : categoryIcon[item.category]) || Bell;
              return (
                <button key={item.id} type="button" onClick={() => void open(group)} className="flex min-h-[92px] w-full items-start gap-3 p-4 text-left transition-colors hover:bg-surface-2">
                  <span className={cn("mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-control", unread ? "bg-accent/12 text-accent" : "bg-surface-2 text-ink-2")}>
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className={cn("text-sm", unread ? "font-black" : "font-semibold")}>{item.title}</span>
                      {unread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Sin leer" />}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-[13px] leading-relaxed text-ink-2">{item.body}</span>
                    {count && <span className="mt-2 inline-flex rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-bold text-accent">{count}</span>}
                    <span className="label-mono mt-2 block text-ink-3">{relativeTime(item.createdAt)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
