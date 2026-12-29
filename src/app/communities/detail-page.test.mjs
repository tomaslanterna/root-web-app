import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("./[id]/page.tsx", import.meta.url), "utf8");
const wall = fs.readFileSync(
  new URL("../../components/communities/CommunityWall.tsx", import.meta.url),
  "utf8",
);
const roleHook = fs.readFileSync(new URL("../../hooks/useCommunities.ts", import.meta.url), "utf8");
const infoPanel = fs.readFileSync(
  new URL("../../components/communities/CommunityInfoPanel.tsx", import.meta.url),
  "utf8",
);
const membersList = fs.readFileSync(
  new URL("../../components/communities/MembersList.tsx", import.meta.url),
  "utf8",
);
const broadcastChannel = fs.readFileSync(
  new URL("../../components/communities/BroadcastChannel.tsx", import.meta.url),
  "utf8",
);
const profilePage = fs.readFileSync(
  new URL("../profile/[username]/page.tsx", import.meta.url),
  "utf8",
);

test("community detail keeps only channel and wall as independent tabs", () => {
  const tabsBlock = page.match(/const TABS:[\s\S]*?\];/)?.[0] ?? "";

  assert.match(tabsBlock, /label: "Canal"/);
  assert.match(tabsBlock, /label: "Muro"/);
  assert.doesNotMatch(tabsBlock, /label: "Eventos"/);
  assert.doesNotMatch(tabsBlock, /label: "Miembros"/);
});

test("community detail has no cover header: a strip with back and info, then the tabs", () => {
  assert.doesNotMatch(page, /<CommunityHeader|Unirme/);
  // La portada va una sola vez y en miniatura, dentro de la cápsula del encabezado (rediseño del 20/12).
  assert.equal(page.match(/<CommunityCover\b/g)?.length, 1);
  assert.match(page.slice(page.indexOf("<header"), page.indexOf("</header>")), /<CommunityCover [^>]*sizes="36px"/);
  assert.match(page, /<SwipeBack onBack=\{goBack\} \/>/);
  assert.match(page, /aria-label="Volver"/);
  assert.match(page, /aria-haspopup="dialog"/);
  assert.doesNotMatch(page, /Bookmark|Share2|>root</);
  const strip = page.indexOf("<header");
  const tabs = page.indexOf('role="tablist"');
  const content = page.indexOf("<main");
  assert.ok(strip > -1 && strip < tabs && tabs < content, "strip, tabs, content in that order");
});

test("only the tab content scrolls and the composers stay pinned at the bottom", () => {
  assert.match(page, /flex h-\[100dvh\][^"]*flex-col overflow-hidden/);
  assert.doesNotMatch(page, /sticky/);
  assert.match(broadcastChannel, /data-testid="community-chat-footer"[\s\S]*?className="[^"]*shrink-0/);
  assert.doesNotMatch(broadcastChannel, /fixed bottom-0/);
  assert.match(wall, /ref=\{listRef\} className="min-h-0 flex-1 overflow-y-auto/);
  assert.match(wall, /data-testid="community-wall-composer"[\s\S]*?className="[^"]*shrink-0/);
});

test("managing a community depends on the backend permission, not the global RRPP role", () => {
  const hook = roleHook.slice(roleHook.indexOf("export function useCommunityRole"));
  assert.match(hook, /community\?\.canPublish/);
  assert.doesNotMatch(hook.slice(0, hook.indexOf("if (isRRPP)")), /userRole|user\.role/);
});

test("community information panel owns events, members, and existing actions", () => {
  assert.match(page, /<CommunityInfoPanel/);
  assert.match(infoPanel, /<PromotedEvents/);
  assert.match(infoPanel, /<MembersList/);
  assert.match(infoPanel, /Esta comunidad todavía no agregó una descripción/);
  assert.match(infoPanel, /onChangeMembership/);
  assert.match(infoPanel, /onToggleMuted/);
  assert.match(infoPanel, /onContact/);
  assert.match(infoPanel, /CommunityModeration/);
});

test("each community member links to the existing profile route", () => {
  assert.match(membersList, /from=communities&returnTo=/);
  assert.match(membersList, /encodeURIComponent\(currentCommunityUrl\)/);
  assert.match(membersList, /aria-label=\{`Ver perfil de \$\{member\.name\}`\}/);
});

test("profiles opened from a community expose a safe return action", () => {
  assert.match(profilePage, /fromCommunities/);
  assert.match(profilePage, /requestedReturnTo\?\.startsWith\("\/"\)/);
  assert.match(profilePage, /!requestedReturnTo\.startsWith\("\/\/"\)/);
  assert.match(profilePage, /router\.replace\(communityReturnTo\)/);
  assert.match(profilePage, /aria-label=\{fromCommunities \? "Volver a la comunidad" : "Volver"\}/);
});

test("community chat stays inside the responsive app column", () => {
  assert.match(broadcastChannel, /data-testid="community-chat"/);
  assert.match(broadcastChannel, /w-full min-w-0 max-w-full/);
  assert.match(broadcastChannel, /data-testid="community-chat-footer"/);
  assert.doesNotMatch(broadcastChannel, /fixed bottom-0 inset-x-0/);
});

test("broadcast-only chat shows the same composer as every chat, disabled, with the notice as placeholder", () => {
  assert.equal(broadcastChannel.match(/<MessageComposer/g)?.length, 1);
  assert.match(broadcastChannel, /disabled=\{isInputDisabled\}/);
  assert.match(
    broadcastChannel,
    /placeholder=\{isInputDisabled \? "Solo el RRPP puede escribir acá" : getPlaceholder\(\)\}/,
  );
  assert.doesNotMatch(broadcastChannel, /broadcast-only-notice/);
});

test("useBackNavigation se llama antes de los return de carga y error (mismo orden de hooks en cada render)", () => {
  const hook = page.indexOf("useBackNavigation(origin");
  assert.ok(hook > 0);
  assert.ok(hook < page.indexOf("return <CommunityDetailSkeleton"));
});

test("cambiar la portada: solo quien gestiona la comunidad, con el mismo 5:2 en la info y en la tarjeta", () => {
  const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
  const info = read("../../components/communities/CommunityInfoPanel.tsx");
  const card = read("../../components/communities/CommunityCard.tsx");
  const editor = read("../../components/communities/CommunityCoverEditor.tsx");
  const service = read("../../services/communities.ts");
  assert.match(info, /isRRPP && onSaveCover \? \(\s*<CommunityCoverEditor/);
  assert.match(info, /aspect-\[5\/2\]/);
  assert.match(card, /aspect-\[5\/2\]/);
  assert.match(editor, /cropCommunityCoverToJpeg/);
  assert.match(editor, /Guardar portada/);
  assert.match(service, /api\.put<Community>\(`\$\{communityPath\(id\)\}\/cover`/);
  assert.match(service, /api\.delete<Community>\(`\$\{communityPath\(id\)\}\/cover`\)/);
  assert.match(page, /onSaveCover=\{saveCover\}/);
});
