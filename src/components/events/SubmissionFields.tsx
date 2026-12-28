import "@/components/settings/settings.css";
import "./event-submission.css";
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const ICONS = {
  calendar: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  image: <><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9.5" cy="9.5" r="1.8" /><path d="M20 15l-4.5-4.5L6 20" /></>,
  send: <path d="M20 4L9.5 14.5M20 4l-6.5 16-4-6.5L3 9.5z" />,
};

export function SubmissionIcon({ name, className }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {ICONS[name]}
    </svg>
  );
}

/** Label lima y su tarjeta, como en Configuración. */
export function SubmissionSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-[26px]">
      <h2 className="m-0 px-1.5 pb-2 font-display text-[11px] uppercase leading-none tracking-[0.06em] text-accent">{title}</h2>
      <div className="settings-card !rounded-[22px] flex flex-col gap-3.5 px-4 pb-[18px] pt-4">{children}</div>
    </section>
  );
}

const labelClass = "px-1 pb-[7px] text-[13.5px] font-semibold leading-[1.3] text-[rgba(245,245,247,0.8)]";

interface FieldProps {
  /** Id del campo; sin él (grupos de chips) el nombre es un <span> con `labelId`. */
  htmlFor?: string;
  labelId?: string;
  label: string;
  hint?: ReactNode;
  hintId?: string;
  error?: string | null;
  className?: string;
  children: ReactNode;
}

/** Nombre del campo, el campo y debajo la ayuda o el error. */
export function SubmissionField({ htmlFor, labelId, label, hint, hintId, error, className, children }: FieldProps) {
  return (
    <div className={cn("flex min-w-0 flex-col", className)} data-invalid={error ? "" : undefined}>
      {htmlFor ? <label htmlFor={htmlFor} className={labelClass}>{label}</label> : <span id={labelId} className={labelClass}>{label}</span>}
      {children}
      {hint && <span id={hintId} className="px-1 pt-[7px] text-[12.5px] leading-[1.35] text-[rgba(245,245,247,0.5)]">{hint}</span>}
      {error && <span role="alert" className="px-1 pt-[7px] text-[12.5px] leading-[1.35] text-danger">{error}</span>}
    </div>
  );
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: keyof typeof ICONS;
  /** Borde lima: el link de entradas. */
  highlighted?: boolean;
}

export function SubmissionInput({ icon, highlighted, ...input }: TextInputProps) {
  return (
    <div className={cn("submit-field", highlighted && "submit-field--key")}>
      {icon && <SubmissionIcon name={icon} />}
      <input {...input} className="submit-field__input" />
    </div>
  );
}

interface PickerInputProps {
  id: string;
  type: "date" | "time";
  value: string;
  /** Cómo se muestra lo elegido. */
  display: string;
  placeholder: string;
  onChange: (value: string) => void;
}

/** Fecha u hora: el selector del teléfono sobre una caja propia, que nunca se sale de su columna. */
export function SubmissionPicker({ id, type, value, display, placeholder, onChange }: PickerInputProps) {
  return (
    <div className="submit-field">
      <SubmissionIcon name={type === "date" ? "calendar" : "clock"} />
      <span aria-hidden="true" className={cn("min-w-0 truncate", !value && "submit-field__placeholder")}>{value ? display : placeholder}</span>
      <input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} className="submit-field__native" />
    </div>
  );
}
