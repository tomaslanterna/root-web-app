"use client";

import type { ReactNode } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { cn } from "@/lib/utils";

export interface ActionSheetAction {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Acción que no se deshace fácil (bloquear, denunciar): se muestra en rojo. */
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface ActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  actions: ActionSheetAction[];
}

/** Menú de acciones (⋯) en la hoja de vidrio (GlassSheet). Al elegir una, se cierra y después corre la acción. */
export function ActionSheet({ isOpen, onClose, title, actions }: ActionSheetProps) {
  return (
    <GlassSheet open={isOpen} onClose={onClose} title={title || "Acciones"} bareHeader={!title}>
      <div className="px-1 pt-1">
      <ul role="menu" aria-label={title || "Acciones"} className="m-0 p-0 list-none flex flex-col gap-1">
        {actions.map((action) => (
          <li key={action.id} role="none">
            <button
              type="button"
              role="menuitem"
              disabled={action.disabled}
              onClick={() => {
                onClose();
                action.onSelect();
              }}
              className={cn(
                "w-full h-14 px-3 flex items-center gap-3 rounded-control text-left text-[15px] font-semibold transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent",
                action.destructive ? "text-danger hover:bg-danger/10" : "text-ink hover:bg-white/[0.06]",
              )}
            >
              {action.icon && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-9 shrink-0 rounded-full flex items-center justify-center [&>svg]:size-[18px]",
                    action.destructive ? "bg-danger/10" : "bg-white/[0.08]",
                  )}
                >
                  {action.icon}
                </span>
              )}
              <span className="min-w-0 truncate">{action.label}</span>
            </button>
          </li>
        ))}
      </ul>
      </div>
    </GlassSheet>
  );
}
