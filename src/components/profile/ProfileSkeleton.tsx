import React from "react";
import { HEADER_ACTION, HeaderCapsule } from "@/components/ui/HeaderCapsule";
import { ProfileHandle } from "@/components/profile/ProfileHeader";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { cn } from "@/lib/utils";

interface ProfileSkeletonProps {
  className?: string;
  /** Mismos botones que tendrá el header ya cargado, así nada se corre al terminar de cargar. */
  showBack?: boolean;
  isMine?: boolean;
  /** Si ya se sabe de quién es (viene en la URL), el usuario se ve desde el primer momento. */
  username?: string;
}

export function ProfileSkeleton({ className, showBack = false, isMine = true, username }: ProfileSkeletonProps) {
  return (
    <div
      aria-label="Cargando perfil..."
      role="status"
      className={cn(
        "flex min-h-[100dvh] flex-col bg-bg pb-[calc(var(--root-mobile-nav-clearance)+1rem)] text-ink md:pb-16 select-none",
        className,
      )}
    >
      <SectionGlow fixed />
      {/* Header fijo idéntico al del perfil (sin latir) */}
      <header className="sticky top-0 z-30 w-full md:relative">
        <div className="w-full max-w-3xl mx-auto lg:max-w-[935px] pl-5 pr-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3 lg:px-0 lg:pt-2 lg:pb-6">
          {showBack && <div className="glass glass--clear size-[42px] shrink-0 rounded-full" />}
          {username ? (
            <ProfileHandle username={username} />
          ) : (
            <div className="flex h-11 flex-1 items-center"><span className="profile-bone h-4 w-32 rounded-full" /></div>
          )}
          <HeaderCapsule clear>
            {Array.from({ length: isMine ? 3 : 2 }, (_, i) => <span key={i} className={HEADER_ACTION} />)}
          </HeaderCapsule>
        </div>
      </header>

      {/* Mismas medidas que la cabecera ya cargada (profile-header.css): al llegar los datos nada se corre. */}
      <div className="relative flex flex-1 flex-col">
        <div className="mx-auto w-full max-w-3xl md:pt-6 lg:max-w-[935px] lg:pt-0">
          <div className="profile-top">
            <span className="profile-photo profile-bone" />
            <div className="profile-info">
              <div className="flex h-[21px] items-center md:h-[26px]"><span className="profile-bone h-3.5 w-36 rounded-full" /></div>
              <div className="profile-counts">
                {Array.from({ length: 3 }, (_, i) => (
                  <span key={i} className="flex h-[38px] flex-col justify-center gap-2">
                    <span className="profile-bone h-3.5 w-9 rounded-full" />
                    <span className="profile-bone h-2.5 w-14 rounded-full" />
                  </span>
                ))}
              </div>
            </div>
            <div className="profile-actions">
              <span className="profile-action profile-bone" />
              <span className="profile-action profile-bone" />
            </div>
          </div>
        </div>

        <div className="mx-auto mt-3.5 w-full max-w-3xl md:mt-10 lg:max-w-[935px]">
          <div className="flex border-b border-line md:justify-center md:gap-16">
            {Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="flex h-12 flex-1 items-center justify-center md:w-32 md:flex-none">
                <span className="profile-bone size-[22px] rounded-md" />
              </div>
            ))}
          </div>
        </div>

        {/* Grilla: 3 por fila, el mismo formato que ProfilePostsGrid. */}
        <div className="mx-auto w-full max-w-3xl pt-0.5 md:pt-1 lg:max-w-[935px]">
          <div className="grid grid-cols-3 gap-0.5 md:gap-1">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="profile-bone aspect-[9/16] md:aspect-[3/4]" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
