import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const composer = read("./WallComposer.tsx");
const card = read("./WallPostCard.tsx");
const comments = read("./WallComments.tsx");
const wall = read("../CommunityWall.tsx");
const services = read("../../../services/communities.ts");

test("el muro solo deja publicar texto", () => {
  assert.doesNotMatch(composer, /type="file"|ImagePlus|accept="image|FormData|headerImageUrl/);
  assert.match(composer, /<MessageComposer/); // caja de texto compartida (textarea), sin adjuntos
  assert.match(services, /createCommunityWallPost\(communityId: string, content: string\)[\s\S]*?\{ content \}/);
  assert.doesNotMatch(wall, /CommunityAnnouncementComposer/);
});

test("usa los endpoints del muro (me gusta, reacciones y comentarios reales)", () => {
  for (const fn of ["getCommunityWall", "toggleWallPostLike", "toggleWallPostReaction", "getWallPostComments", "createWallPostComment"]) {
    assert.match(services, new RegExp(`export async function ${fn}`));
  }
  assert.match(services, /\/wall/);
  assert.doesNotMatch(wall, /likedPosts|likesCounts/); // ya no son me gusta locales
});

test("los comentarios se despliegan y se contraen todos juntos", () => {
  assert.match(card, /aria-expanded=\{commentsOpen\}/);
  assert.match(card, /Ocultar comentarios/);
  assert.match(card, /Ver los \$\{count\} comentarios/);
  assert.match(card, /commentsOpen && \(/);
  // Al desplegar se piden todos (hasta 100 por página) y van del más viejo al más nuevo.
  assert.match(comments, /load\(\)/);
});

test("reacciones con emojis del teclado y reportes en contenido ajeno", () => {
  assert.match(card, /<ReactionPicker/);
  assert.match(read("./ReactionPicker.tsx"), /firstEmoji/);
  assert.match(card, /!isOwn && <ReportContentAction/);
  assert.match(comments, /item\.authorId !== viewer\.id && \(\s*<ReportContentAction/);
});
