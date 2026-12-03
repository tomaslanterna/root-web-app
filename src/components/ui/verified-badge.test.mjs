import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const badge = read("./VerifiedBadge.tsx");

test("the badge is a lime seal with an accessible label", () => {
  assert.match(badge, /fill="var\(--color-accent\)"/);
  assert.match(badge, /aria-label="Identidad verificada"/);
});

test("the profile shows the tick next to the name instead of the 'Verificado' chip", () => {
  const profile = read("../../app/profile/[username]/page.tsx");
  assert.match(profile, /profileUser\.isKycVerified && <VerifiedBadge size="lg" \/>/);
  assert.doesNotMatch(profile, />Verificado</);
});

test("every list that knows the verification uses the same badge", () => {
  for (const file of [
    "./PostCard.tsx",
    "../../app/posts/[id]/page.tsx",
    "../../app/search/page.tsx",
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
