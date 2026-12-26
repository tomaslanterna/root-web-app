import type { ReactNode } from "react";

interface IconProps {
  className?: string;
}

function Icon({ className, stroke, children }: IconProps & { stroke: number; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

/** Subir foto: cuadrado con +. */
export function AddPhotoIcon({ className }: IconProps) {
  return (
    <Icon className={className} stroke={2}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <path d="M12 8v8M8 12h8" />
    </Icon>
  );
}

/** Pestaña Fiestas: calendario. */
export function PartiesIcon({ className }: IconProps) {
  return (
    <Icon className={className} stroke={1.9}>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
      <circle cx="8.5" cy="14.5" r=".6" fill="currentColor" />
      <circle cx="12" cy="14.5" r=".6" fill="currentColor" />
    </Icon>
  );
}

export function PrivateIcon({ className, stroke = 2.2 }: IconProps & { stroke?: number }) {
  return (
    <Icon className={className} stroke={stroke}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </Icon>
  );
}
