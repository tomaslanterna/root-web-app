import type { ReactNode } from "react";
import { CommunityCard } from "./CommunityCard";
import type { Community } from "@/types/communities";

interface CommunityListProps {
  communities: Community[];
  isLoading?: boolean;
  /** Lo que se muestra cuando no hay ninguna. */
  empty: ReactNode;
}

export function CommunityList({ communities, isLoading, empty }: CommunityListProps) {
  if (isLoading) {
    return (
      <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-3 md:gap-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-[272px] rounded-[18px] bg-[#16161A] animate-pulse" />
        ))}
      </div>
    );
  }

  if (communities.length === 0) {
    return <>{empty}</>;
  }

  return (
    <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-3 md:gap-5">
      {communities.map((community) => (
        <CommunityCard key={community.id} community={community} />
      ))}
    </div>
  );
}
