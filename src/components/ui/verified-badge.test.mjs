import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const badge = read("./VerifiedBadge.tsx");

test("the badge is a lime seal with an accessible label", () => {
  assert.match(badge, /fill=\{verified \? "var\(--color-accent\)" : "none"\}/);
  assert.match(badge, /verified \? "Identidad verificada" : "Identidad sin verificar"/);
});

test("the profile shows the tick next to the name instead of the 'Verificado' chip", () => {
  const profile = read("../../app/profile/[username]/page.tsx");
  assert.match(profile, /<VerifiedBadge size="lg" verified=\{!!profileUser\.isKycVerified\} \/>/);
  assert.doesNotMatch(profile, />Verificado</);
});

test("every list that knows the verification uses the same badge", () => {
  for (const file of [
    "./PostCard.tsx",
    "../../app/posts/[id]/page.tsx",
    "../search/UserSearchResults.tsx",
    "../profile/FollowListScreen.tsx",
    "../communities/MembersList.tsx",
    "../communities/wall/WallPostCard.tsx",
    "../events/FollowedAttendeesModal.tsx",
    "../../app/afters/[id]/page.tsx",
    "../../app/settings/follow-requests/page.tsx",
  ]) {
    assert.match(read(file), /<VerifiedBadge/, file);
  }
});

test("comments and chats show the tick when the API says the author is verified", () => {
  assert.match(read("./CommentSection.tsx"), /comment\.isVerified && <VerifiedBadge/);
  assert.match(read("../communities/wall/WallComments.tsx"), /item\.isVerified && <VerifiedBadge/);
  assert.match(read("../../app/chat/ChatList.tsx"), /otherUser\?\.isKycVerified && <VerifiedBadge/);
  assert.match(read("../match/ChatConversation.tsx"), /otherUser\?\.isKycVerified && <VerifiedBadge/);
});
