import type { ReactNode } from "react";

/** Íconos de línea de Configuración (17px, trazo 1.8), los del diseño de Emil. */
const ICONS = {
  name: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" /></>,
  photo: <><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><circle cx="12" cy="12.8" r="3.3" /></>,
  bio: <path d="M5 6h14M5 10.5h14M5 15h9" />,
  verified: <><path d="M21.27 14.48L19.10 16.10L18.79 18.79L16.10 19.10L14.48 21.27L12.00 20.20L9.52 21.27L7.90 19.10L5.21 18.79L4.90 16.10L2.73 14.48L3.80 12.00L2.73 9.52L4.90 7.90L5.21 5.21L7.90 4.90L9.52 2.73L12.00 3.80L14.48 2.73L16.10 4.90L18.79 5.21L19.10 7.90L21.27 9.52L20.20 12.00Z" /><path d="M8.8 12.1l2.2 2.3 4.3-4.5" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  genres: <path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2" />,
  country: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5z" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  requests: <><circle cx="10" cy="8.5" r="3.5" /><path d="M3.5 20c.7-3.6 3.2-5.6 6.5-5.6 1.6 0 3 .5 4.1 1.3M15.5 18.5l2 2 3.5-4" /></>,
  blocked: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>,
  panel: <><path d="M4 20h16" /><rect x="6" y="11" width="3" height="6" rx="1" /><rect x="11" y="7" width="3" height="10" rx="1" /><rect x="16" y="13" width="3" height="4" rx="1" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  send: <path d="M20 4L9.5 14.5M20 4l-6.5 16-4-6.5L3 9.5z" />,
  review: <><rect x="4.5" y="4" width="15" height="16.5" rx="2.5" /><path d="M8.5 12.3l2.4 2.4 4.6-4.9M9 4V2.8h6V4" /></>,
  card: <><rect x="3.5" y="6" width="17" height="12" rx="2.5" /><path d="M3.5 10h17M7 15h3" /></>,
  transfers: <path d="M5 8h13l-3-3M19 16H6l3 3" />,
  flag: <path d="M6 21V4M6 4h10l-1.5 3.5L16 11H6" />,
  test: <path d="M9.5 3.5h5M10.5 3.5v6L5.6 18a1.7 1.7 0 0 0 1.5 2.5h9.8a1.7 1.7 0 0 0 1.5-2.5l-4.9-8.5v-6M8 14.5h8" />,
  support: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6" /><circle cx="12" cy="17" r=".5" fill="currentColor" /></>,
  terms: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4M9.5 12h5M9.5 15.5h5" /></>,
  privacy: <path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6z" />,
} satisfies Record<string, ReactNode>;

export type SettingsIconName = keyof typeof ICONS;

export function SettingsIcon({ name }: { name: SettingsIconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[17px]">
      {ICONS[name]}
    </svg>
  );
}
