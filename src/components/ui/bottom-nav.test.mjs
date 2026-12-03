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
  assert.match(css, /--root-glass-tint: rgba\(14, 14, 18, 0\.48\);/);
  assert.match(css, /-webkit-backdrop-filter: blur\(var\(--root-glass-blur\)\)[\s\S]*?\n\s*backdrop-filter: blur/);
  assert.match(css, /--root-nav-h: 68px;/);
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
