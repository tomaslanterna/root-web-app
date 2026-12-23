/**
 * Contenedor de la pantalla raíz de una pestaña. `useTabPager` lo busca para mover la pantalla entera al pasar de una
 * pestaña a otra. `touch-action: pan-y` le deja al navegador solo el scroll vertical: el gesto horizontal es de la app.
 *
 * Lo que adentro vaya `position: fixed` lleva `data-viewport-fixed`: mientras la pantalla se mueve, queda fijo a ella.
 */
export function TabScreen({ tab, children }: { tab: string; children: React.ReactNode }) {
  return (
    <div data-tab-screen={tab} className="w-full bg-bg [touch-action:pan-y]">
      {children}
    </div>
  );
}
