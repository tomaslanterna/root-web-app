"use client";

import { useRouter } from "next/navigation";
import { CalendarPlus, ChevronRight, Image, Moon, Users } from "lucide-react";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import { cn } from "@/lib/utils";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useAuth } from "@/context/AuthContext";
import { canCreateCommunity } from "@/lib/communityPermissions";

interface QuickActionMenuProps {
  isOpen: boolean;
  onClose: () => void;
}

interface QuickAction {
  title: string;
  description: string;
  icon: typeof Image;
  href: string;
  /** Pide identidad verificada (subir afters y mandar eventos). */
  needsKyc?: boolean;
  isNew?: boolean;
  /** Solo RRPP y ADMIN (crear una comunidad). Al resto no se le muestra. */
  communityCreatorsOnly?: boolean;
}

const ACTIONS: QuickAction[] = [
  { title: "Nueva publicación", description: "Fotos, tracks o sets para la comunidad", icon: Image, href: "/create/post" },
  { title: "Subir un after", description: "Para seguir después de una fiesta", icon: Moon, href: "/afters/new", needsKyc: true, isNew: true },
  { title: "Mandanos tu evento", description: "Lo revisamos y lo sumamos a root", icon: CalendarPlus, href: "/events/submit", needsKyc: true, isNew: true },
  { title: "Nueva comunidad RRPP", description: "Tu grupo de listas, accesos y beneficios", icon: Users, href: "/communities", communityCreatorsOnly: true },
];

/** Menú "+": ¿Qué querés subir? La hoja de vidrio (diálogo centrado en escritorio). */
export function QuickActionMenu({ isOpen, onClose }: QuickActionMenuProps) {
  const router = useRouter();
  const requireKyc = useRequireKyc();
  const { user } = useAuth();
  const canCreate = canCreateCommunity(user);
  const actions = ACTIONS.filter((action) => !action.communityCreatorsOnly || canCreate);

  const open = (action: QuickAction) => {
    onClose();
    if (action.needsKyc) requireKyc(() => router.push(action.href));
    else router.push(action.href);
  };

  return (
    <GlassSheet open={isOpen} onClose={onClose} title="¿Qué querés subir?">
      <ul className="m-0 flex list-none flex-col gap-2 px-2 pt-1 pb-1">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <li key={action.title}>
              <button
                type="button"
                onClick={() => open(action)}
                className={cn(
                  "flex w-full items-center gap-3.5 rounded-2xl p-3.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent",
                  action.isNew
                    ? "bg-accent/[0.07] shadow-[inset_0_0_0_0.5px_rgba(212,255,0,0.35)] hover:bg-accent/10"
                    : "bg-white/[0.05] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.08)] hover:bg-white/[0.08]",
                )}
              >
                <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", action.isNew ? "bg-accent text-on-accent" : "bg-white/[0.08] text-ink")}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    {action.title}
                    {action.isNew && <span className="label-mono rounded-md bg-accent px-1.5 py-0.5 text-[9px] text-on-accent">Nuevo</span>}
                  </span>
                  <span className="text-[13px] text-ink-2">{action.description}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </GlassSheet>
  );
}
