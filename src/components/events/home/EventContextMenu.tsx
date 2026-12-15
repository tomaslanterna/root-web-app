"use client";

import "./home.css";
import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, EyeOff, Loader2, Plus, Share, Users } from "lucide-react";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { useGoWithCrew } from "@/hooks/useGoWithCrew";
import { eventPath } from "@/lib/eventPath";
import { appUrl, shareLink } from "@/lib/share";
import { loginHref } from "@/lib/loginDestination";
import { cn } from "@/lib/utils";
import type { PermanentCrew } from "@/services/match";
import type { Event } from "@/types/events";
import { AgendaRowContent, VoyPill, eventMeta } from "./EventHomeCards";

const MENU_WIDTH = 270;
const EDGE = 16;
const GAP = 12;

interface EventContextMenuProps {
  /** Evento abierto (null: cerrado). */
  event: Event | null;
  /** Dónde estaba la tarjeta al mantenerla apretada. */
  anchor: DOMRect | null;
  isLoggedIn: boolean;
  onClose: () => void;
  setGoing: (event: Event, going: boolean) => Promise<boolean>;
  onHide: (event: Event) => void;
}

/**
 * Menú de mantener apretado un evento, estilo iOS: el fondo se desenfoca, la tarjeta queda adelante en vidrio y arriba
 * (o abajo, si no entra) el menú de vidrio líquido con Voy con mi crew, Voy, Compartir y No me interesa.
 */
export function EventContextMenu(props: EventContextMenuProps) {
  const [shown, setShown] = React.useState<{ event: Event; anchor: DOMRect } | null>(null);
  const [open, setOpen] = React.useState(false);
  // Al abrir con otra tarjeta se toma enseguida (durante el render); al cerrar se queda montado mientras se desvanece.
  if (props.event && props.anchor && shown?.anchor !== props.anchor) {
    setShown({ event: props.event, anchor: props.anchor });
  }

  React.useEffect(() => {
    if (props.event && props.anchor) {
      const frame = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => {
      setOpen(false);
      setShown(null);
    }, 220);
    return () => clearTimeout(timer);
  }, [props.event, props.anchor]);

  if (!shown || typeof document === "undefined") return null;
  // El evento puede cambiar mientras está abierto (por ejemplo, al marcar Voy): se muestra el último.
  const event = props.event && props.event.id === shown.event.id ? props.event : shown.event;
  return createPortal(<MenuLayer {...props} event={event} anchor={shown.anchor} open={open && !!props.event} />, document.body);
}

function MenuLayer({
  event,
  anchor,
  open,
  isLoggedIn,
  onClose,
  setGoing,
  onHide,
}: Omit<EventContextMenuProps, "event" | "anchor"> & { event: Event; anchor: DOMRect; open: boolean }) {
  const router = useRouter();
  const crewsState = useGoWithCrew();
  const { crews, status, loadCrews, goWithCrew, isSending } = crewsState;
  const [mode, setMode] = React.useState<"main" | "crews">("main");
  const menuRef = React.useRef<HTMLDivElement>(null);
  const previewRef = React.useRef<HTMLDivElement>(null);
  const [layout, setLayout] = React.useState<{ menuTop: number; previewTop: number; left: number; width: number; menuLeft: number; below: boolean } | null>(null);

  useNativeBackHandler(open, onClose);

  React.useEffect(() => {
    if (isLoggedIn) loadCrews();
  }, [isLoggedIn, loadCrews]);

  // Sin scroll de fondo y Escape cierra.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  // Ubica la vista previa donde estaba la tarjeta (sin salirse) y el menú arriba; si no entra arriba, abajo.
  React.useLayoutEffect(() => {
    const menu = menuRef.current;
    const preview = previewRef.current;
    if (!menu || !preview) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const safeTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--root-safe-top")) || 0;
    const width = Math.min(vw - EDGE * 2, 420);
    const left = Math.max(EDGE, Math.min(anchor.left + anchor.width / 2 - width / 2, vw - width - EDGE));
    const menuH = menu.offsetHeight;
    const previewH = preview.offsetHeight;
    const top = Math.max(EDGE + safeTop, Math.min(anchor.top, vh - previewH - EDGE - 24));
    const fitsAbove = top - GAP - menuH >= EDGE + safeTop;
    let previewTop = top;
    let menuTop: number;
    let below = false;
    if (fitsAbove) {
      menuTop = top - GAP - menuH;
    } else if (top + previewH + GAP + menuH <= vh - EDGE) {
      menuTop = top + previewH + GAP;
      below = true;
    } else {
      // Pantalla chica: se apilan desde arriba.
      menuTop = EDGE + safeTop;
      previewTop = menuTop + menuH + GAP;
    }
    setLayout({ menuTop, previewTop, left, width, menuLeft: left, below });
  }, [anchor, mode, status, crews.length]);

  // El primer ítem recibe el foco (teclado y lectores de pantalla).
  React.useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [open, mode]);

  const going = event.userRsvp === "going";
  const close = () => onClose();

  const withCrew = async (crew: PermanentCrew) => {
    if (isSending) return;
    const ok = going || (await setGoing(event, true));
    if (!ok) return;
    await goWithCrew(event, crew);
    close();
  };

  const crewItem = (): { title: string; subtitle: string; action: () => void } => {
    if (!isLoggedIn) {
      return { title: "Voy con mi crew", subtitle: "Ingresá para avisarle a tu crew", action: () => { close(); router.push(loginHref()); } };
    }
    if (status === "loading" || status === "idle") {
      return { title: "Voy con mi crew", subtitle: "Buscando tus crews…", action: () => undefined };
    }
    if (status === "error") {
      return { title: "Voy con mi crew", subtitle: "No pudimos cargar tus crews. Tocá para reintentar", action: loadCrews };
    }
    if (crews.length === 0) {
      return { title: "Armá tu crew", subtitle: "Creá una y vayan juntos", action: () => { close(); router.push("/match?crear=1"); } };
    }
    if (crews.length === 1) {
      const crew = crews[0];
      return { title: "Voy con mi crew", subtitle: isSending ? `Avisando a ${crew.name}…` : `Avisa a ${crew.name} y abre el chat`, action: () => void withCrew(crew) };
    }
    return { title: "Voy con mi crew", subtitle: "Elegí la crew y abre el chat", action: () => setMode("crews") };
  };

  const share = () => {
    close();
    const { time, place } = eventMeta(event);
    void shareLink({ title: event.title, text: [event.title, time, place].filter(Boolean).join(" · "), url: appUrl(eventPath(event)) });
  };

  const crew = crewItem();
  const itemClass =
    "ctx-menu__item w-full flex items-center justify-between gap-3 px-4 text-left text-[17px] text-[#F5F5F7] outline-none focus-visible:bg-white/[0.1] transition-colors";

  return (
    <div className="ctx-layer" data-open={open || undefined} onContextMenu={(e) => e.preventDefault()}>
      <div className="ctx-backdrop" aria-hidden="true" onClick={close} />

      <div
        ref={menuRef}
        role="menu"
        aria-label={`Opciones de ${event.title}`}
        className="ctx-menu ctx-glass"
        style={{
          top: layout?.menuTop ?? -9999,
          left: layout?.menuLeft ?? 0,
          width: MENU_WIDTH,
          ["--ctx-origin" as string]: layout?.below ? "20% 0%" : "20% 100%",
        }}
      >
        {mode === "main" ? (
          <>
            <button type="button" role="menuitem" onClick={crew.action} className={cn(itemClass, "min-h-[64px] py-2.5")}>
              <span className="min-w-0 flex flex-col gap-0.5">
                <span className="text-[17px] font-semibold text-accent leading-tight">{crew.title}</span>
                <span className="text-[13px] text-[#AEAEB2] leading-snug">{crew.subtitle}</span>
              </span>
              {isSending ? (
                <Loader2 className="size-5 shrink-0 text-accent animate-spin" aria-hidden="true" />
              ) : (
                <Users className="size-5 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={going}
              onClick={() => {
                close();
                void setGoing(event, !going);
              }}
              className={cn(itemClass, "min-h-[46px]")}
            >
              Voy
              {going ? <Check className="size-5 shrink-0" strokeWidth={2.4} aria-hidden="true" /> : <Plus className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />}
            </button>
            <button type="button" role="menuitem" onClick={share} className={cn(itemClass, "min-h-[46px]")}>
              Compartir
              <Share className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onHide(event);
              }}
              className={cn(itemClass, "min-h-[46px]")}
            >
              No me interesa
              <EyeOff className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <button type="button" role="menuitem" onClick={() => setMode("main")} className={cn(itemClass, "min-h-[46px] justify-start gap-1.5 text-[15px] text-[#AEAEB2]")}>
              <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
              ¿Con qué crew vas?
            </button>
            <div className="max-h-[50vh] overflow-y-auto overscroll-contain">
              {crews.map((item) => (
                <button key={item.id} type="button" role="menuitem" disabled={isSending} onClick={() => void withCrew(item)} className={cn(itemClass, "min-h-[52px] py-2")}>
                  <span className="min-w-0 flex flex-col">
                    <span className="truncate font-semibold">{item.name}</span>
                    <span className="text-[13px] text-[#AEAEB2] tabular-nums">
                      {item.memberCount} {item.memberCount === 1 ? "integrante" : "integrantes"}
                    </span>
                  </span>
                  {isSending ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0 text-[#8E8E93]" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div
        ref={previewRef}
        className="ctx-preview flex items-center gap-3 p-4"
        style={{ top: layout?.previewTop ?? -9999, left: layout?.left ?? 0, width: layout?.width ?? "auto" }}
      >
        <AgendaRowContent event={event} trailing={<VoyPill event={event} onToggleGoing={(e) => void setGoing(e, e.userRsvp !== "going")} />} />
      </div>
    </div>
  );
}
