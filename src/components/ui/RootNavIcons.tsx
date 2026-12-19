import type { SVGProps } from "react";

/**
 * Íconos de la barra inferior (24 × 24). La versión de línea es para la pestaña inactiva y la `Fill` para la activa.
 * Pintan con `currentColor`; #0E0E12 (--root-glyph-cutout) son los recortes internos de los rellenos.
 */
type IconProps = SVGProps<SVGSVGElement>;

const base = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
const line = {
  ...base,
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function CalendarFillIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4.5" width="18" height="16.5" rx="3.75" fill="currentColor" />
      <path d="M3 9.75h18" stroke="#0E0E12" strokeWidth="1.5" />
      <path d="M8 2.75v3.5M16 2.75v3.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...line} {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

export function GlobeFillIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9.25" fill="currentColor" />
      <path
        d="M3.2 12h17.6M12 3.1c2.6 2.4 3.9 5.4 3.9 8.9s-1.3 6.5-3.9 8.9c-2.6-2.4-3.9-5.4-3.9-8.9s1.3-6.5 3.9-8.9z"
        stroke="#0E0E12"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <svg {...line} {...props}>
      <circle cx="12" cy="12" r="8.75" />
      <path d="M3.25 12h17.5M12 3.25c2.6 2.4 3.9 5.3 3.9 8.75s-1.3 6.35-3.9 8.75c-2.6-2.4-3.9-5.3-3.9-8.75s1.3-6.35 3.9-8.75z" />
    </svg>
  );
}

export function PeopleFillIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="8" r="3.8" fill="currentColor" />
      <path
        d="M2.2 19.6c.7-3.6 3.4-5.6 6.8-5.6s6.1 2 6.8 5.6c.1.5-.3.9-.8.9H3c-.5 0-.9-.4-.8-.9z"
        fill="currentColor"
      />
      <circle cx="16.9" cy="8.6" r="3" fill="currentColor" opacity="0.65" />
      <path
        d="M17.3 13.6c2.6.3 4.2 2 4.6 4.6.1.5-.3.8-.7.8h-3.6c-.2-2-1-3.9-2.4-5.1.6-.2 1.3-.3 2.1-.3z"
        fill="currentColor"
        opacity="0.65"
      />
    </svg>
  );
}

export function PeopleIcon(props: IconProps) {
  return (
    <svg {...line} {...props}>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 19.5c.8-3.3 3.3-5 6.5-5s5.7 1.7 6.5 5" />
      <path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M17.5 14.8c2 .6 3.4 2.2 4 4.7" />
    </svg>
  );
}

// Entrada con muescas a los costados y el troquel punteado: la reventa (solo ADMIN, ver BottomNav).
const TICKET =
  "M5.5 6h13A2.5 2.5 0 0 1 21 8.5V10a2 2 0 0 0 0 4v1.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5V14a2 2 0 0 0 0-4V8.5A2.5 2.5 0 0 1 5.5 6z";
const TICKET_PERFORATION = "M15 8.6v1.1M15 11.45v1.1M15 14.3v1.1";

export function TicketFillIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d={TICKET} fill="currentColor" />
      <path d={TICKET_PERFORATION} stroke="#0E0E12" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function TicketIcon(props: IconProps) {
  return (
    <svg {...line} {...props}>
      <path d={TICKET} />
      <path d={TICKET_PERFORATION} />
    </svg>
  );
}

export function PersonCircleFillIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <circle cx="12" cy="9.8" r="3.3" fill="#0E0E12" />
      <path
        d="M6.2 18.2c1.3-2.3 3.3-3.4 5.8-3.4s4.5 1.1 5.8 3.4A9.5 9.5 0 0 1 12 21.5a9.5 9.5 0 0 1-5.8-3.3z"
        fill="#0E0E12"
      />
    </svg>
  );
}

export function PersonCircleIcon(props: IconProps) {
  return (
    <svg {...line} {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="3.2" />
      <path d="M6.3 18.4c1.3-2.2 3.3-3.3 5.7-3.3s4.4 1.1 5.7 3.3" />
    </svg>
  );
}
