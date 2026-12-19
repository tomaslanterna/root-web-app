"use client";

import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { TRANSFERS_MODE } from "@/lib/features";
import { canUseTransfers } from "@/lib/transfersAccess";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import { markTabSwitch, setNavDirection } from "@/lib/navDirection";

/**
 * Swipe lateral entre las pestañas de la barra, en el mismo orden que la barra:
 * hacia la izquierda va a la pestaña siguiente y hacia la derecha a la anterior.
 * Solo en las pantallas raíz de cada pestaña; en las internas, deslizar a la derecha es volver (SwipeBack).
 * Nunca abre mensajes: la bandeja se abre solo con su botón.
 * Cambia de pestaña al instante, sin animación (como al tocar la barra; ver markTabSwitch).
 */
export function TabSwipe() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();

  // Transfers (solo ADMIN) va antes de Perfil, como en la barra.
  const tabs = user?.username
    ? canUseTransfers(user, TRANSFERS_MODE)
      ? ["/events", "/communities", "/match", "/transfers", `/profile/${user.username}`]
      : ["/events", "/communities", "/match", `/profile/${user.username}`]
    : ["/events", "/login"];
  const current = pathname === "/profile" && user ? tabs.length - 1 : tabs.indexOf(pathname);
  const onTab = current >= 0;

  const go = (index: number, direction: "forward" | "back") => {
    setNavDirection(direction);
    // Igual que al tocar la barra: cambio al instante, sin el swipe del View Transition, que fotografiaba las dos
    // pantallas enteras y esperaba a que la nueva montara (se trababa en iPhone).
    markTabSwitch();
    router.push(tabs[index]);
  };

  // Escuchan en <body>: el gesto vale en toda la pantalla salvo filas con scroll horizontal, campos y capas abiertas.
  // Sin bloquear el scroll (passive): estas son las pantallas que más se scrollean, y el gesto solo navega al soltar.
  const { ref: nextRef } = useHorizontalSwipe(-1, onTab && current < tabs.length - 1, () => go(current + 1, "forward"), undefined, {
    scope: "body",
    passive: true,
  });
  const { ref: previousRef } = useHorizontalSwipe(1, onTab && current > 0, () => go(current - 1, "back"), undefined, {
    scope: "body",
    passive: true,
  });

  return (
    <>
      <div ref={nextRef} hidden />
      <div ref={previousRef} hidden />
    </>
  );
}
