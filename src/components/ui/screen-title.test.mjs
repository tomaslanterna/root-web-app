import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("cada pestaña usa el mismo título y el logo queda solo en Eventos", () => {
  for (const path of [
    "app/communities/page.tsx",
    "app/match/page.tsx",
    "app/transfers/page.tsx",
    "app/profile/[username]/page.tsx",
    "components/match/MatchSkeleton.tsx",
    "components/profile/ProfileSkeleton.tsx",
    "components/ui/AccountRequiredScreen.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /<ScreenTitle/, path);
    assert.doesNotMatch(source, /<h1|<RootLogo/, path);
  }
  assert.match(read("app/events/page.tsx"), /<RootLogo/);
});
