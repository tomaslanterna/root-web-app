import "./settings.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { SettingsIcon, type SettingsIconName } from "@/components/settings/SettingsIcons";
import { cn } from "@/lib/utils";

/** Grupo de filas con su título en lima. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-[26px]">
      <h2 className="m-0 px-1.5 pb-2 font-display text-[11px] uppercase leading-none tracking-[0.06em] text-accent">{title}</h2>
      <div className="settings-card">{children}</div>
    </section>
  );
}

interface RowTextProps {
  /** Sin ícono, la fila es solo texto (preferencias de notificaciones). */
  icon?: SettingsIconName;
  label: string;
  /** Una línea chica debajo del nombre. */
  detail?: ReactNode;
  /** Va en el tono de error. */
  alert?: boolean;
}

function RowText({ icon, label, detail, alert, admin }: RowTextProps & { admin?: boolean }) {
  return (
    <>
      {icon && (
        <span className="settings-row__icon">
          <SettingsIcon name={icon} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px] py-3">
        <span className="text-[15.5px] font-medium leading-[1.2]">{label}</span>
        {admin && (
          <span className="flex h-5 items-center rounded-[6px] bg-white/[0.08] px-[7px] font-display text-[9px] tracking-[0.04em] text-[rgba(245,245,247,0.7)] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)]">
            ADMIN
          </span>
        )}
        {detail && <span className={cn("text-[12.5px] leading-[1.25]", alert ? "text-danger" : "text-[rgba(245,245,247,0.55)]")}>{detail}</span>}
      </span>
    </>
  );
}

export function SettingsChevron() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[13px] shrink-0 opacity-[0.38]">
      <path d="M9 5.5l6.5 6.5L9 18.5" />
    </svg>
  );
}

interface SettingsRowProps extends RowTextProps {
  /** Lo elegido hoy, en gris a la derecha. */
  value?: ReactNode;
  /** El valor en lima ("Activadas"). */
  valueActive?: boolean;
  /** Etiqueta ADMIN debajo del nombre. */
  admin?: boolean;
  /** A dónde va; si no, `onClick`. */
  href?: string;
  onClick?: () => void;
}

export function SettingsRow({ value, valueActive, href, onClick, ...text }: SettingsRowProps) {
  const content = (
    <>
      <RowText {...text} />
      {value != null && value !== "" && (
        <span className={cn("max-w-[45%] shrink-0 truncate text-[15px]", valueActive ? "text-accent" : "text-[rgba(245,245,247,0.55)]")}>{value}</span>
      )}
      <SettingsChevron />
    </>
  );
  if (href) return <Link href={href} className="settings-row">{content}</Link>;
  return <button type="button" onClick={onClick} className="settings-row">{content}</button>;
}

interface SettingsSwitchRowProps extends RowTextProps {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

/** Fila con interruptor: se prende y se apaga tocando cualquier parte. */
export function SettingsSwitchRow({ checked, disabled, onToggle, ...text }: SettingsSwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={cn("settings-row disabled:opacity-60", !text.icon && "settings-row--plain")}
    >
      <RowText {...text} />
      <span aria-hidden="true" className="settings-switch" />
    </button>
  );
}
