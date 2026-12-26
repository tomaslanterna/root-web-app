import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const nav = fs.readFileSync(new URL("./BottomNav.tsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("./root-nav.css", import.meta.url), "utf8");
const tabSwipe = fs.readFileSync(new URL("../TabSwipe.tsx", import.meta.url), "utf8");

test("the mobile bar is an accessible nav with real links and aria-current", () => {
  assert.match(nav, /aria-label="Navegación principal"\s+inert=\{hideOnMobile\}/);
  assert.match(nav, /<Link[\s\S]*?className="root-nav__item"/);
  assert.match(nav, /aria-current=\{isActive \? "page" : undefined\}/);
});

test("tabs follow the design order and TabSwipe uses the same order", () => {
  const order = [...nav.matchAll(/\{ label: "(\w+)", href: "[^"]+", Icon:/g)].map((m) => m[1]);
  assert.deepEqual(order, ["Eventos", "Comunidades", "Crews", "Perfil", "Transfers"]);
  assert.match(tabSwipe, /\["\/events", "\/communities", "\/match", `\/profile\/\$\{user\.username\}`\]/);
});

test("Transfers shows only for who can use transfers, before Perfil, in the bar and in TabSwipe", () => {
  assert.match(nav, /const items = navItems\(canUseTransfers\(user, TRANSFERS_MODE\)\);/);
  assert.match(nav, /\[\.\.\.NAV_ITEMS\.slice\(0, -1\), TRANSFERS_ITEM, NAV_ITEMS\[NAV_ITEMS\.length - 1\]\]/);
  assert.match(nav, /label: "Transfers", href: "\/transfers", Icon: TicketIcon, IconFill: TicketFillIcon/);
  assert.match(tabSwipe, /\["\/events", "\/communities", "\/match", "\/transfers", `\/profile\/\$\{user\.username\}`\]/);
  // El ancho de la barra achicada y la cápsula de escritorio siguen la cantidad de pestañas.
  assert.match(css, /--root-nav-compact-w: calc\(var\(--root-nav-tabs, 4\) \* 58px/);
  assert.match(css, /grid-template-columns: repeat\(var\(--root-nav-tabs, 3\), minmax\(0, 1fr\)\);/);
});

test("tab roots leave the side swipe to TabSwipe (no SwipeBack, or it would go back instead of changing tab)", () => {
  for (const page of ["events", "communities", "match", "transfers"]) {
    const src = fs.readFileSync(new URL(`../../app/${page}/page.tsx`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /<SwipeBack\b/, `/${page} no tiene que tener SwipeBack`);
  }
});

test("the mobile bubble is drawn by useTabBubble from the spring model, only with transform and opacity", () => {
  const bubble = fs.readFileSync(new URL("../../hooks/useTabBubble.ts", import.meta.url), "utf8");
  assert.match(nav, /useTabBubble\(navRef, pendingIndex \?\? activeMobileIndex, tabCount,/);
  assert.match(nav, /<BubbleSkin kind="dark" \/>[\s\S]*?root-nav__item[\s\S]*?<BubbleSkin kind="fill" \/>\s*<BubbleSkin kind="edge" \/>/);
  assert.match(bubble, /from "@\/lib\/tabbarMotion"/);
  assert.doesNotMatch(bubble, /style\.(left|width|height|top)\s*=/);
  assert.match(bubble, /requestAnimationFrame\(loop\)/);
  assert.match(bubble, /ResizeObserver/);
  // La barra de abajo ya no usa la píldora de CSS ni la lente con copia de íconos.
  assert.doesNotMatch(nav, /root-nav__lens|data-traveling|paintNavTints/);
});

test("glass material keeps the design values and the WebKit prefix first", () => {
  assert.match(css, /--root-glass-tint: rgba\(28, 28, 32, 0\.2\);/);
  assert.match(css, /-webkit-backdrop-filter: blur\(var\(--root-glass-blur\)\)[\s\S]*?\n\s*backdrop-filter: blur/);
  assert.match(css, /--root-nav-h: 60px;/);
  assert.match(css, /bottom: max\(var\(--root-nav-inset\), calc\(var\(--root-safe-bottom\) - 12px\)\);/);
});

test("reduced motion and reduced transparency are handled", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.root-nav__pill,\s*\.root-nav\[data-moving\] \.root-nav__pill \{\s*scale: 1;\s*transition: none;/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.root-nav \{\s*background: var\(--root-solid-bg\);/);
});

test("the desktop capsule uses the same glass, order and sliding pill", () => {
  assert.match(nav, /const desktopCenterItems = items\.filter\(\(item\) => item\.label !== "Perfil"\);/);
  assert.match(nav, /className="root-topnav pointer-events-auto"/);
  assert.match(nav, /"--i": desktopPillIndex/);
  assert.match(nav, /className="root-topnav__item"/);
  assert.match(css, /\.root-topnav \{[\s\S]*?background: var\(--root-glass-gloss\), var\(--root-glass-tint\);/);
  assert.match(css, /\.root-topnav__tabs\[data-moving\] \.root-nav__pill \{\s*scale: 1\.14 0\.92;/);
});

test("the desktop capsule always contains the user chip: it grows with the tabs, the tabs give way and narrow windows show only the photo", () => {
  assert.match(nav, /className="root-topnav pointer-events-auto"\s+style=\{\{ "--root-nav-tabs": desktopCenterItems\.length \} as CSSProperties\}/);
  assert.match(css, /\.root-topnav \{[^}]*max-width: calc\(56rem \+ \(var\(--root-nav-tabs, 3\) - 3\) \* 136px\);/);
  assert.match(css, /\.root-topnav__tabs \{[^}]*flex: 0 1 calc\(var\(--root-nav-tabs, 3\) \* 136px\);[^}]*min-width: 0;/);
  assert.match(css, /\.root-topnav__actions \{[^}]*flex: none;/);
  assert.match(css, /@media \(max-width: 1023px\) \{[\s\S]*?\.root-topnav__chip-label \{\s*display: none;/);
});

test("like Instagram, the mobile bar shrinks while scrolling down and grows back when scrolling up", () => {
  assert.match(nav, /if \(delta > 8\) \{\s*setIsVisible\(false\);/);
  assert.match(nav, /else if \(delta < -8\) \{\s*setIsVisible\(true\);/);
  assert.match(nav, /data-compact=\{!isVisible \? "" : undefined\}/);
  assert.match(css, /\.root-nav\[data-compact\] \{\s*left: calc\(50% - var\(--root-nav-compact-w\) \/ 2\);/);
  assert.match(css, /\.root-nav\[data-compact\] \.root-nav__label \{\s*max-height: 0;\s*opacity: 0;/);
});

test("final style: darker settled bubble, white labels, lime on the chosen tab, no halos", () => {
  assert.match(css, /--root-pill-bg: rgba\(0, 0, 0, 0\.6\);/);
  assert.match(css, /--root-label-idle: #ffffff;/);
  assert.match(css, /--root-label-size: 10.5px;/);
  assert.match(css, /--root-rim: linear-gradient\(90deg,/);
  assert.match(css, /\.root-nav__item \[data-tint-on\] \{\s*color: var\(--root-lime\);/);
  assert.doesNotMatch(css, /halo|drop-shadow/);
});

test("like WhatsApp, a long press grabs the bubble and releasing on a tab navigates", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /const LONG_PRESS_MS = 350;/);
  assert.match(drag, /if \(index !== activeIndex\) onSelect\(index\);/);
  assert.match(nav, /data-dragging=\{drag \? "" : undefined\}/);
  assert.match(nav, /onSelect: openTab,/);
  // Con las dos pantallas deslizándose juntas (useTabPager) y, donde no se anima, cambiando al instante.
  assert.match(nav, /if \(slideToTab\(href, back \? -1 : 1\)\) return;[\s\S]*?markTabSwitch\(\);\s*router\.push\(href\);/);
  assert.match(nav, /onGrab: bubble\.grab,\s*onMove: bubble\.dragTo,\s*onRelease: bubble\.release,/);
});

test("while dragging the bar grows a little and the chosen tab is kept until the route changes", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /const ACTIVE_DRAG_START_PX = 8;/);
  assert.match(css, /\.root-nav\[data-dragging\] \{\s*scale: 1\.035;/);
  assert.match(nav, /setPendingIndex\(index\);/);
});

test("releasing the lens is fast like WhatsApp and never leaves it hanging", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.doesNotMatch(drag, /SETTLE_MS|settling/);
  assert.doesNotMatch(css, /data-settling/);
  assert.match(drag, /onTouchEnd,/);
  assert.match(drag, /if \(dragging\.current\) finish\(event\.currentTarget, event\.clientX\);/);
  assert.match(nav, /cancelDrag\(\);/);
});

test("the bubble follows the finger without a React re-render per move", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /requestAnimationFrame\(paint\)/);
  assert.match(drag, /bubble\.current\.onMove\?\.\(/);
  assert.doesNotMatch(drag + nav + css, /--drag-x/);
});

test("a plain tap navigates on pointerup without waiting for the click", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /const tap = \(node: HTMLElement, clientX: number\) => \{/);
  assert.match(drag, /tap\(event\.currentTarget, event\.clientX\);/);
  assert.match(drag, /else tap\(event\.currentTarget, touch\.clientX\);/);
});

test("desktop top bar matches the mobile tap: the pill moves on press and hover shows a lens preview", () => {
  assert.match(nav, /useSlidingPill\(desktopShownIndex\)/);
  assert.match(nav, /onPointerDown=\{\(event\) => \{[\s\S]*?event\.metaKey \|\| event\.ctrlKey[\s\S]*?setDesktopPendingIndex\(index\)/);
  assert.match(nav, /data-choosing=\{desktopPendingIndex !== null \? "" : undefined\}/);
  assert.match(css, /\.root-topnav__item:hover:not\(\[aria-current="page"\]\)::before \{/);
  assert.match(css, /\.root-topnav__tabs\[data-choosing\] \.root-topnav__item\[data-drag-target\] \{\s*color: var\(--root-lime\);/);
});

test("tapping the current tab, also with the compact bar, scrolls the screen back to the top", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /if \(index === activeIndex\) \{[\s\S]*?onReselect\(index\);/);
  assert.match(nav, /onReselect: \(\) => backToTop\(\)/);
  assert.match(nav, /scrollScreenToTop\(\);\s*setIsVisible\(true\);/);
});

test("al cambiar de pestaña la burbuja se vuelve vidrio sin teñir los íconos con el color de atrás", () => {
  assert.equal(fs.existsSync(new URL("../../lib/navTint.ts", import.meta.url)), false);
  assert.doesNotMatch(nav + css, /--tint|navTint/);
  assert.match(css, /\.root-nav__skin--fill/);
  assert.match(css, /\.root-nav__skin--edge/);
});
