"use client";

import { usePathname } from "next/navigation";
import { TabPreviews } from "@/components/TabPreviews";
import { useAuth } from "@/context/AuthContext";
import { useTabPager } from "@/hooks/useTabPager";
import { TRANSFERS_MODE } from "@/lib/features";
import { canUseTransfers } from "@/lib/transfersAccess";

/**
 * Swipe lateral entre las pestañas de la barra, en el mismo orden que la barra:
 * hacia la izquierda va a la pestaña siguiente y hacia la derecha a la anterior.
 * Solo en las pantallas raíz de cada pestaña; en las internas, deslizar a la derecha es volver (SwipeBack).
 * Nunca abre mensajes: la bandeja se abre solo con su botón.
 * La pantalla de al lado entra siguiendo el dedo, como en Instagram (useTabPager), y tocar la barra hace lo mismo.
 */
export function TabSwipe() {
  const pathname = usePathname();
  const { user } = useAuth();

  // Transfers (solo ADMIN) va antes de Perfil, como en la barra. Sin sesión, el último lugar es Ingresar.
  const tabs = user?.username
    ? canUseTransfers(user, TRANSFERS_MODE)
      ? ["/events", "/communities", "/match", "/transfers", `/profile/${user.username}`]
      : ["/events", "/communities", "/match", `/profile/${user.username}`]
    : ["/events", "/communities", "/match", "/login"];
  const { previews, backdropRef } = useTabPager(tabs, tabs.indexOf(pathname));

  return (
    <>
      {/* El negro del hueco y de las esquinas mientras las dos pantallas se mueven. */}
      <div ref={backdropRef} aria-hidden="true" className="fixed inset-0 z-[1] bg-black" style={{ display: "none" }} />
      <TabPreviews previews={previews} />
    </>
  );
}
