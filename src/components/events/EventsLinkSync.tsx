"use client";

import { Suspense, type ComponentProps } from "react";
import { useEventsLink } from "@/hooks/useEventsLink";

function Sync(props: Parameters<typeof useEventsLink>[0]) {
  useEventsLink(props);
  return null;
}

/** Aplica los filtros que vienen en la URL de /events. El Suspense deja el resto de la pantalla estático. */
export function EventsLinkSync(props: ComponentProps<typeof Sync>) {
  return (
    <Suspense fallback={null}>
      <Sync {...props} />
    </Suspense>
  );
}
