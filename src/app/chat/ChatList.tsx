"use client";

import { useMatch } from "@/context/MatchContext";
import { Avatar } from "@/components/ui/Avatar";
import { TemporalTag } from "@/components/match/TempCrewCards";
import { ChevronLeft, Search, SquarePen, Users } from "lucide-react";
import { CrewMonogram, initialsOf, toneFor } from "@/components/match/CrewMonogram";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useChatDirectory } from "@/hooks/useChatDirectory";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { ChatListSkeleton } from "@/components/chat/ChatSkeletons";
import { PullToRefresh } from "@/components/ui/PullToRefresh";
import { NewChatSheet, type NewChatPerson } from "@/components/chat/NewChatSheet";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import "@/components/events/home/home.css";
import { cn } from "@/lib/utils";

type InboxFilter = "all" | "unread" | "crews";
const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "unread", label: "No leídos" },
  { id: "crews", label: "Crews" },
];

// Botones redondos del header, en el mismo vidrio que la cápsula de Buscar y Mensajes de la home.
// Fila de la lista: el separador va en el texto (no en la foto), y la última fila no lo lleva.
const ROW_ITEM = "[&:last-child_.chat-row-text]:border-b-0";
const ROW_TEXT = "chat-row-text flex-1 min-w-0 flex flex-col gap-[3px] self-stretch justify-center py-3 border-b border-white/[0.07]";
// Crews: cuadrado redondeado con el afiche del evento; personas: círculo. Así se distinguen de un vistazo.
const CREW_PHOTO = "size-[54px] rounded-[16px] text-[13px] ring-1 ring-white/10";

const ROUND_GLASS = "glass size-10 shrink-0 rounded-full flex items-center justify-center transition-[filter] hover:brightness-125 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function ChatList({ className, onBack, backButtonRef }: { className?: string; embedded?: boolean; onBack?: () => void; backButtonRef?: React.Ref<HTMLButtonElement> }) {
  const { squads } = useMatch();
  const { user: currentUser } = useAuth();
  const router = useRouter();

  const {
    chats,
    isLoading,
    error,
    refresh,
    createDirect,
    searchUsers,
  } = useChatDirectory();

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [inboxFilter, setInboxFilter] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");

  // Una crew se lista aparte solo si su chat todavía no está en la lista de conversaciones. Mientras esa lista
  // carga está vacía: sin esta guarda aparecían todas las crews un instante y desaparecían al llegar los chats.
  const userSquads = squads.filter(
    (s) =>
      s.members?.some((m) => m.userId === currentUser?.id) &&
      (isLoading ? !s.chatRoomId : !chats.some((chat) => chat.id === s.chatRoomId)),
  );

  // Sugerencias de "Nuevo chat": la gente de tus chats directos, la conversación más reciente primero.
  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    const people: NewChatPerson[] = [];
    for (const chat of [...chats].sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))) {
      if (chat.type !== "DIRECT") continue;
      const other = chat.participants?.find((p) => p.id !== currentUser?.id);
      if (!other || seen.has(other.id)) continue;
      seen.add(other.id);
      people.push(other);
      if (people.length === 8) break;
    }
    return people;
  }, [chats, currentUser?.id]);

  const handleStartChat = async (targetUserId: string) => {
    const chat = await createDirect(targetUserId);
    setIsSearchModalOpen(false);
    router.push(`/chat/${chat.id}`);
  };

  const query = inboxFilter.trim().toLowerCase();
  const visibleChats = chats
    .filter((chat) => chat.type !== "TRANSFER")
    .map((chat) => {
      const otherUser =
        chat.participants?.find((p) => p.id !== currentUser?.id) || chat.participants?.[0];
      const title =
        chat.type === "CREWS"
          ? chat.name || `Crew · ${chat.participants?.length ?? 0} integrantes`
          : otherUser?.name || "Usuario";
      return { chat, otherUser, title };
    })
    .filter(({ chat }) =>
      filter === "all" || (filter === "unread" ? (chat.unread_count ?? 0) > 0 : chat.type === "CREWS"))
    .filter(({ title, otherUser }) =>
      !query ||
      title.toLowerCase().includes(query) ||
      (otherUser?.username ?? "").toLowerCase().includes(query),
    );
  const unreadCount = chats.filter((chat) => chat.type !== "TRANSFER" && (chat.unread_count ?? 0) > 0).length;
  // Las crews sin chat todavía no tienen mensajes: no van en "No leídos".
  const visibleSquads = userSquads.filter(
    (sq) => filter !== "unread" && (!query || sq.name.toLowerCase().includes(query) || (sq.eventTitle ?? "").toLowerCase().includes(query)),
  );

  const rowClass = "group flex items-center gap-3 px-4 hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

  return (
    <div className={`flex flex-col h-full bg-bg text-ink ${className || ""}`}>
      <header className="sticky top-0 z-30 bg-bg border-b border-line px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3">
        {onBack && (
          <button ref={backButtonRef} type="button" onClick={onBack} aria-label="Volver" className={cn(ROUND_GLASS, "text-ink")}>
            <ChevronLeft className="size-[22px] -ml-px" aria-hidden="true" />
          </button>
        )}
        <h1 className="font-display text-[26px] m-0 flex-1 min-w-0 truncate">Chats</h1>
        <button type="button" onClick={() => setIsSearchModalOpen(true)} aria-label="Nuevo chat" className={cn(ROUND_GLASS, "text-accent")}>
          <SquarePen className="size-[19px]" aria-hidden="true" />
        </button>
      </header>

      {/* Tirar hacia abajo recarga las conversaciones; el logo sale debajo de este header. */}
      <PullToRefresh onRefresh={refresh} mouse={false}>
      <div className="glass mx-4 mt-4 h-10 shrink-0 px-3.5 flex items-center gap-2 rounded-full text-ink-3 focus-within:text-ink-2">
        <Search className="size-[17px] shrink-0" aria-hidden="true" />
        <input
          type="search"
          aria-label="Buscar conversaciones"
          placeholder="Buscar por nombre o @usuario"
          value={inboxFilter}
          onChange={(e) => setInboxFilter(e.target.value)}
          className="flex-1 min-w-0 bg-transparent border-0 outline-none text-ink text-[15px] placeholder:text-ink-3"
        />
      </div>

      {/* Filtros con los mismos chips de vidrio de la home: el activo va en lima. */}
      <div role="group" aria-label="Mostrar" className="mx-4 mt-3 flex items-center gap-2 shrink-0">
        {FILTERS.map(({ id, label }) => {
          const active = filter === id;
          return (
            <div key={id} data-active={active || undefined} className="home-chip glass">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(id)}
                className="inline-flex items-center gap-1.5 px-3 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {label}
                {id === "unread" && unreadCount > 0 && <span className={cn("num-mono text-[11px]", active ? "text-on-accent/70" : "text-accent")}>{unreadCount}</span>}
              </button>
            </div>
          );
        })}
      </div>

      {error && (
        <button type="button" onClick={() => void refresh()} className="mx-4 mt-3 min-h-11 text-left text-sm text-danger">
          {error} Reintentar
        </button>
      )}

      {/* Una sola lista, como WhatsApp: sin títulos de sección. Cada fila se separa de la siguiente con una línea fina que
          arranca donde arranca el texto, y personas (foto redonda) y crews (cuadrado con el afiche) se distinguen por la foto. */}
      <ul aria-label="Chats" className="mt-3 pb-2">
        {visibleSquads.map((sq) => (
          <li key={sq.id} className={ROW_ITEM}>
            <Link href={`/chat/squad/${sq.id}`} className={rowClass}>
              <CrewMonogram name={sq.eventTitle || sq.name} imageUrl={sq.eventImage || undefined} className={CREW_PHOTO} />
              <span className={ROW_TEXT}>
                <span className="flex items-center gap-1.5 min-w-0">
                  <Users className="size-3.5 shrink-0 text-ink-3" aria-label="Crew" />
                  <span className="text-[16px] font-semibold truncate">{sq.name}</span>
                </span>
                <span className="text-[14px] text-ink-2 truncate">{sq.eventTitle || "Todavía no hay mensajes"}</span>
              </span>
            </Link>
          </li>
        ))}

        {isLoading ? (
          <li><ChatListSkeleton /></li>
        ) : visibleChats.length === 0 ? (
          // Si la carga falló ya se ve el aviso con Reintentar: decir "no tenés chats" sería falso.
          error || (filter === "crews" && visibleSquads.length > 0) ? null : (
            <li className="mx-4 py-10 text-center text-[15px] text-ink-2">
              {query
                ? "No hay chats con ese nombre."
                : filter === "unread"
                  ? "Estás al día: no tenés mensajes sin leer."
                  : filter === "crews"
                    ? "Todavía no estás en ninguna crew."
                    : "Todavía no tenés chats."}
            </li>
          )
        ) : (
          visibleChats.map(({ chat, otherUser, title }) => {
            const unread = chat.unread_count ?? 0;
            const isCrew = chat.type === "CREWS";
            return (
              <li key={chat.id} className={ROW_ITEM}>
                <Link href={`/chat/${chat.id}`} className={rowClass}>
                  {isCrew ? (
                    <CrewMonogram name={title} imageUrl={chat.event_image?.trim() || undefined} className={CREW_PHOTO} />
                  ) : (
                    <span className="relative size-[54px] shrink-0 rounded-full" style={{ backgroundColor: toneFor(otherUser?.name || title) }}>
                      <Avatar
                        src={otherUser?.avatarUrl}
                        fallback={initialsOf(otherUser?.name || "U")}
                        name={otherUser?.name}
                        username={otherUser?.username}
                        className="size-full rounded-full border-0 bg-transparent text-[17px] font-semibold"
                      />
                    </span>
                  )}
                  <span className={ROW_TEXT}>
                    <span className="flex justify-between items-baseline gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {isCrew && <Users className="size-3.5 shrink-0 self-center text-ink-3" aria-label="Crew" />}
                        <span className={cn("text-[16px] truncate", unread ? "font-bold" : "font-semibold")}>{title}</span>
                        {!isCrew && otherUser?.isKycVerified && <VerifiedBadge className="shrink-0" />}
                        {chat.crew_type === "temporary" && <span className="shrink-0"><TemporalTag /></span>}
                      </span>
                      <span className={cn("text-[13px] shrink-0 tabular-nums", unread ? "text-accent font-semibold" : "text-ink-3")}>
                        {formatChatTime(chat.updated_at)}
                      </span>
                    </span>
                    <span className="flex justify-between items-center gap-2">
                      <span className={cn("text-[14px] truncate", unread ? "text-ink" : "text-ink-2")}>
                        {chat.last_message || "Todavía no hay mensajes"}
                      </span>
                      {!!unread && (
                        <span
                          aria-label={`${unread} sin leer`}
                          className="min-w-[20px] h-[20px] px-1.5 shrink-0 rounded-full bg-accent text-on-accent text-[12px] font-bold tabular-nums flex items-center justify-center"
                        >
                          {unread}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })
        )}
      </ul>
      </PullToRefresh>

      <NewChatSheet
        open={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        suggestions={suggestions}
        search={searchUsers}
        onSelect={handleStartChat}
        currentUserId={currentUser?.id}
      />
    </div>
  );
}

const chatTimeZone = "America/Montevideo";

// "21:14" hoy, "Ayer", día de la semana en los últimos 7 días, si no "20 oct".
function formatChatTime(raw: string) {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: chatTimeZone }).format(d);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (dayKey(date) === dayKey(today)) {
    return new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: chatTimeZone }).format(date);
  }
  if (dayKey(date) === dayKey(yesterday)) return "Ayer";
  const clean = (value: string) => value.replace(/\./g, "").replace(/^\w/, (c) => c.toUpperCase());
  if (today.getTime() - date.getTime() < 7 * 86_400_000) {
    return clean(new Intl.DateTimeFormat("es-AR", { weekday: "short", timeZone: chatTimeZone }).format(date));
  }
  return new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: chatTimeZone }).format(date).replace(/\./g, "");
}
