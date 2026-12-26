"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Camera, Heart, ImageOff, MessageCircle } from "lucide-react";
import { ProfileAction } from "@/components/profile/ProfileHeader";
import { cn, isValidImageUrl } from "@/lib/utils";
import type { Post } from "@/types/posts";

interface ProfilePostsGridProps {
  posts: Post[];
  isMyProfile: boolean;
  /** Abre el modal de subir foto (vive en la página del perfil). */
  onCreatePost?: () => void;
  /** Tocar una foto la abre a pantalla completa. Abrirla en otra pestaña sigue yendo a la publicación. */
  onOpen: (postId: string) => void;
}

export function ProfilePostsGrid({ posts, isMyProfile, onCreatePost, onOpen }: ProfilePostsGridProps) {
  if (posts.length === 0) {
    return (
      <div className="profile-geist flex flex-col items-center gap-4 px-6 pb-12 pt-16 text-center">
        <Camera className="size-9 text-[#8E8E93]" strokeWidth={1.6} aria-hidden="true" />
        <p className="m-0 max-w-[260px] text-balance text-[16px] font-semibold leading-snug text-[#F5F5F7]">
          {isMyProfile ? "Subí tu primera foto de una fiesta" : "Todavía no subió fotos"}
        </p>
        {isMyProfile && onCreatePost && (
          <ProfileAction main className="w-[160px]">
            <button type="button" onClick={onCreatePost}>Subir foto</button>
          </ProfileAction>
        )}
      </div>
    );
  }

  return (
    // Grilla tipo Instagram: 3 por fila, separación mínima. Vertical 9:16 en mobile; en web 3:4, como Instagram.
    <div className="grid grid-cols-3 gap-0.5 md:gap-1">
      {posts.map((post, index) => (
        <Link
          key={post.id}
          href={`/posts/${post.id}`}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            onOpen(post.id);
          }}
          aria-label={post.title || post.content || "Ver publicación"}
          className="group relative aspect-[9/16] overflow-hidden bg-surface-2 block md:aspect-[3/4] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          <PostThumbnail
            url={post.headerImageUrl}
            priority={index < 6}
            loading={index < 9 ? "eager" : "lazy"}
          />

          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-3 sm:gap-6 text-white">
            <span className="flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-semibold">
              <Heart className="size-3.5 sm:size-4 fill-white" aria-hidden="true" />
              <span className="num-mono">{post.likesCount || 0}</span>
            </span>
            <span className="flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-semibold">
              <MessageCircle className="size-3.5 sm:size-4 fill-white" aria-hidden="true" />
              <span className="num-mono">0</span>
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}

/** Llena el cuadro recortando desde el centro optimizado con next/image y WebP. */
function PostThumbnail({
  url,
  priority = false,
  loading,
}: {
  url?: string | null;
  priority?: boolean;
  loading?: "eager" | "lazy";
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    // Si la imagen ya fue cargada desde la caché del navegador antes del montaje
    if (imgRef.current?.complete) {
      setLoaded(true);
    }
  }, []);

  if (!isValidImageUrl(url) || failed) {
    return (
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-ink-3">
        <ImageOff className="size-5" />
      </span>
    );
  }

  const effectiveLoading = loading ?? (priority ? "eager" : "lazy");

  return (
    <>
      {/* Skeleton de carga sutil para feedback visual instantáneo */}
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-surface-3/30 animate-pulse pointer-events-none"
        />
      )}
      <Image
        ref={imgRef}
        src={url.trim()}
        alt=""
        fill
        sizes="(max-width: 768px) 33vw, 260px"
        priority={priority}
        loading={effectiveLoading}
        quality={70}
        decoding="async"
        onError={() => setFailed(true)}
        onLoad={() => setLoaded(true)}
        className={cn(
          "object-cover object-center transition-opacity duration-200",
          loaded ? "opacity-100" : "opacity-0"
        )}
      />
    </>
  );
}
