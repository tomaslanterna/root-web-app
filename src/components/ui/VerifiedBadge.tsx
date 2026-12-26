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
 * TikTok: el sello de 12 puntas de Instagram en el lima de root, nunca azul (Emil, 26/12), con el tilde
 * oscuro. El nombre y el tick van en la misma fila con `min-w-0`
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
      {/* El trazo del mismo color redondea las puntas. */}
      <path
        fill="var(--color-accent)"
        stroke="var(--color-accent)"
        strokeWidth="1.2"
        strokeLinejoin="round"
        d="M22.63 14.85L20.18 16.72L19.78 19.78L16.73 20.18L14.85 22.63L12.00 21.45L9.15 22.63L7.28 20.18L4.22 19.78L3.82 16.72L1.37 14.85L2.55 12.00L1.37 9.15L3.82 7.27L4.22 4.22L7.27 3.82L9.15 1.37L12.00 2.55L14.85 1.37L16.72 3.82L19.78 4.22L20.18 7.27L22.63 9.15L21.45 12.00Z"
      />
      <path
        fill="none"
        stroke="var(--color-on-accent)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m7.9 12.1 2.6 2.7 5.6-5.7"
      />
    </svg>
  );
}
