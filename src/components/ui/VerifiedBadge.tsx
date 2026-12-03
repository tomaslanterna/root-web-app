import { cn } from "@/lib/utils";

interface VerifiedBadgeProps {
  /** sm: listas y tarjetas (14 px). md: publicaciones y filas destacadas (16 px). lg: nombre del perfil (20 px). */
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZES = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5 md:size-6",
} as const;

/**
 * Tick de identidad verificada (KYC aprobado). Va pegado después del nombre, como en Instagram, X o
 * TikTok: un sello lima con el tilde oscuro. El nombre y el tick van en la misma fila con `min-w-0`
 * en el nombre, para que un nombre largo se corte con "…" y el tick no desaparezca.
 */
export function VerifiedBadge({ size = "sm", className }: VerifiedBadgeProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label="Identidad verificada"
      className={cn("inline-block shrink-0 align-[-0.125em]", SIZES[size], className)}
    >
      <title>Identidad verificada</title>
      {/* Sello ondulado (mismo contorno que el BadgeCheck de lucide), relleno lima. */}
      <path
        fill="var(--color-accent)"
        d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
      />
      <path
        fill="none"
        stroke="var(--color-on-accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m8.6 12.2 2.4 2.4 4.4-4.6"
      />
    </svg>
  );
}
