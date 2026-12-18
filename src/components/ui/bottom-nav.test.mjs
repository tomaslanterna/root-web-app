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
  assert.deepEqual(order, ["Eventos", "Comunidades", "Crews", "Perfil"]);
  assert.match(tabSwipe, /\["\/events", "\/communities", "\/match", `\/profile\/\$\{user\.username\}`\]/);
});

test("the pill slides by tab index and stretches while moving", () => {
  assert.match(nav, /"--i": pillIndex/);
  assert.match(nav, /data-moving=\{isPillMoving \? "" : undefined\}/);
  assert.match(css, /translate: calc\(var\(--i, 0\) \* 100%\) 0;/);
  assert.match(css, /\.root-nav\[data-moving\] \.root-nav__pill \{\s*scale: 1\.14 0\.92;/);
});

test("glass material keeps the design values and the WebKit prefix first", () => {
  assert.match(css, /--root-glass-tint: rgba\(28, 28, 32, 0\.2\);/);
  assert.match(css, /-webkit-backdrop-filter: blur\(var\(--root-glass-blur\)\)[\s\S]*?\n\s*backdrop-filter: blur/);
  assert.match(css, /--root-nav-h: 56px;/);
  assert.match(css, /bottom: max\(var\(--root-nav-inset\), calc\(var\(--root-safe-bottom\) - 6px\)\);/);
});

test("reduced motion and reduced transparency are handled", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.root-nav__pill,\s*\.root-nav\[data-moving\] \.root-nav__pill \{\s*scale: 1;\s*transition: none;/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.root-nav \{\s*background: var\(--root-solid-bg\);/);
});

test("the desktop capsule uses the same glass, order and sliding pill", () => {
  assert.match(nav, /const desktopCenterItems = NAV_ITEMS\.filter\(\(item\) => item\.label !== "Perfil"\);/);
  assert.match(nav, /className="root-topnav pointer-events-auto"/);
  assert.match(nav, /"--i": desktopPillIndex/);
  assert.match(nav, /className="root-topnav__item"/);
  assert.match(css, /\.root-topnav \{[\s\S]*?background: var\(--root-glass-gloss\), var\(--root-glass-tint\);/);
  assert.match(css, /\.root-topnav__tabs\[data-moving\] \.root-nav__pill \{\s*scale: 1\.14 0\.92;/);
});

test("like Instagram, the mobile bar shrinks while scrolling down and grows back when scrolling up", () => {
  assert.match(nav, /if \(delta > 8\) \{\s*setIsVisible\(false\);/);
  assert.match(nav, /else if \(delta < -8\) \{\s*setIsVisible\(true\);/);
  assert.match(nav, /data-compact=\{!isVisible \? "" : undefined\}/);
  assert.match(css, /\.root-nav\[data-compact\] \{\s*left: calc\(50% - var\(--root-nav-compact-w\) \/ 2\);/);
  assert.match(css, /\.root-nav\[data-compact\] \.root-nav__item span \{\s*max-height: 0;\s*opacity: 0;/);
});

test("final style: darker pill, white labels, no halos", () => {
  assert.match(css, /--root-pill-bg: rgba\(0, 0, 0, 0\.6\);/);
  assert.match(css, /--root-label-idle: #ffffff;/);
  assert.match(css, /--root-label-size: 10.5px;/);
  assert.match(css, /--root-rim: linear-gradient\(90deg,/);
  assert.doesNotMatch(css, /halo/);
  // El único resplandor es el del tinte en la lente, mientras la píldora viaja (Mathi, 2026-12-18).
  assert.equal(css.match(/drop-shadow/g)?.length, 1);
  assert.match(css, /\.root-nav__lens \.root-nav__item \{[^}]*drop-shadow/);
});

test("like WhatsApp, a long press grabs the pill and releasing on a tab navigates", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /const LONG_PRESS_MS = 350;/);
  assert.match(drag, /if \(index !== activeIndex\) onSelect\(index\);/);
  assert.match(nav, /data-dragging=\{drag \? "" : undefined\}/);
  assert.match(nav, /router\.push\(visibleMobileItems\[index\]\.href\);/);
  assert.match(css, /\.root-nav\[data-dragging\] \.root-nav__pill \{\s*translate: var\(--drag-x\) 0;/);
});

test("WhatsApp lens: the bar grows, the pill turns into clear glass, magnifies and stays on the chosen tab", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /const ACTIVE_DRAG_START_PX = 8;/);
  assert.match(css, /\.root-nav\[data-dragging\] \{\s*scale: 1\.035;/);
  assert.match(css, /\.root-nav\[data-dragging\] \.root-nav__pill::before \{\s*inset: -5px -4px;/);
  assert.match(nav, /setPendingIndex\(index\);/);
  assert.match(nav, /useSlidingPill\(pendingIndex \?\? activeMobileIndex\)/);
});

test("releasing the lens is fast like WhatsApp and never leaves it hanging", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.doesNotMatch(drag, /SETTLE_MS|settling/);
  assert.doesNotMatch(css, /data-settling/);
  assert.match(drag, /onTouchEnd,/);
  assert.match(drag, /if \(dragging\.current\) finish\(event\.currentTarget, event\.clientX\);/);
  assert.match(css, /transition: inset 160ms ease-out/);
  assert.match(nav, /cancelDrag\(\);/);
});

test("the lens follows the finger as one element: rAF, no React re-render per move, no transition", () => {
  const drag = fs.readFileSync(new URL("../../hooks/useTabDrag.ts", import.meta.url), "utf8");
  assert.match(drag, /requestAnimationFrame\(paint\)/);
  assert.match(drag, /node\.style\.setProperty\("--drag-x"/);
  assert.doesNotMatch(nav, /--drag-x|--mag|--drag-stretch/);
  assert.match(css, /\.root-nav\[data-dragging\] \.root-nav__pill \{\s*translate: var\(--drag-x\) 0;\s*scale: 1;\s*[^}]*transition: none;/);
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

test("al cambiar de pestaña la píldora se vuelve vidrio y los íconos se ven teñidos del color de atrás", () => {
  assert.doesNotMatch(css, /\.root-nav__pill::after/);
  assert.match(css, /\.root-nav\[data-traveling\] \.root-nav__lens-glass/);
  assert.match(css, /\.root-nav__lens \.root-nav__item \{[^}]*var\(--tint/);
  assert.match(nav, /data-traveling=\{isPillTraveling/);
  assert.match(nav, /paintNavTints\(/);
  assert.match(nav, /"--tint": `var\(--tint-\$\{index\}/);
});
