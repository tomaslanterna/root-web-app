"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import {
  createCommunityWallPost,
  createWallPostComment,
  getCommunityWall,
  getWallPostComments,
  markCommunityRead,
  setAnnouncementPinned,
  toggleWallPostLike,
  toggleWallPostReaction,
} from "@/services/communities";
import { applyReactionToggle } from "@/lib/emoji";
import type { PaginationMeta, WallPost, WallPostsResponse } from "@/types/communities";
import type { EventComment } from "@/types/events";

const PAGE_SIZE = 10;
const EMPTY_META: PaginationMeta = { total: 0, limit: PAGE_SIZE, offset: 0, hasMore: false };

interface WallPageRequest {
  offset: number;
  append: boolean;
}

/** Muro de una comunidad: publicaciones, me gusta, reacciones y fijado (RRPP). */
export function useCommunityWall(communityId: string) {
  const [posts, setPosts] = useState<WallPost[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>(EMPTY_META);
  const [hasLoaded, setHasLoaded] = useState(false);
  // Para los toques optimistas: el estado de antes del toque, sin re-crear las funciones.
  const postsRef = useRef(posts);
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  const { mutate: markRead } = useMutation((postId: string) => markCommunityRead(communityId, postId));

  const applyPage = useCallback(
    (response: WallPostsResponse, append: boolean) => {
      setPosts((current) => {
        if (!append) return response.data;
        const seen = new Set(current.map((post) => post.id));
        return [...current, ...response.data.filter((post) => !seen.has(post.id))];
      });
      setMeta(response.meta);
      setHasLoaded(true);
      // Abrir el muro deja leídos los anuncios (el contador de no leídos de la comunidad).
      if (response.readThroughPostId) void markRead(response.readThroughPostId).catch(() => undefined);
    },
    [markRead],
  );

  const listMutation = useMutation<WallPostsResponse, WallPageRequest>(
    ({ offset }) => getCommunityWall(communityId, PAGE_SIZE, offset),
    { onSuccess: (response, { append }) => applyPage(response, append) },
  );

  const publishMutation = useMutation<WallPost, string>((content) => createCommunityWallPost(communityId, content), {
    onSuccess: (created) => {
      // Va arriba de todo, debajo de las fijadas.
      setPosts((current) => {
        const pinned = current.filter((post) => post.isPinned);
        return [...pinned, created, ...current.filter((post) => !post.isPinned)];
      });
      setMeta((current) => ({ ...current, total: current.total + 1 }));
    },
  });

  const pinMutation = useMutation(
    async ({ postId, pinned }: { postId: string; pinned: boolean }) => {
      await setAnnouncementPinned(communityId, postId, pinned);
      // Fijar cambia el orden del servidor: se vuelve a la primera página en vez de reordenar acá.
      return getCommunityWall(communityId, PAGE_SIZE, 0);
    },
    { onSuccess: (response) => applyPage(response, false) },
  );

  const updatePost = useCallback((postId: string, change: (post: WallPost) => WallPost) => {
    setPosts((current) => current.map((post) => (post.id === postId ? change(post) : post)));
  }, []);

  const { mutate: like } = useMutation(({ postId }: { postId: string }) => toggleWallPostLike(communityId, postId));
  const toggleLike = useCallback(
    async (postId: string) => {
      const before = postsRef.current.find((post) => post.id === postId);
      if (!before) return;
      updatePost(postId, (post) => ({
        ...post,
        isLiked: !post.isLiked,
        likesCount: Math.max(0, post.likesCount + (post.isLiked ? -1 : 1)),
      }));
      try {
        const result = await like({ postId });
        updatePost(postId, (post) => ({ ...post, isLiked: result.liked, likesCount: result.likesCount }));
      } catch {
        updatePost(postId, (post) => ({ ...post, isLiked: before.isLiked, likesCount: before.likesCount }));
        throw new Error("like failed");
      }
    },
    [like, updatePost],
  );

  const { mutate: react } = useMutation(({ postId, emoji }: { postId: string; emoji: string }) =>
    toggleWallPostReaction(communityId, postId, emoji),
  );
  const toggleReaction = useCallback(
    async (postId: string, emoji: string) => {
      const before = postsRef.current.find((post) => post.id === postId);
      if (!before) return;
      updatePost(postId, (post) => ({ ...post, reactions: applyReactionToggle(post.reactions, emoji) }));
      try {
        const reactions = await react({ postId, emoji });
        updatePost(postId, (post) => ({ ...post, reactions }));
      } catch (error) {
        updatePost(postId, (post) => ({ ...post, reactions: before.reactions }));
        throw error;
      }
    },
    [react, updatePost],
  );

  const addComments = useCallback(
    (postId: string, delta: number) => updatePost(postId, (post) => ({ ...post, commentsCount: Math.max(0, post.commentsCount + delta) })),
    [updatePost],
  );

  return {
    posts,
    meta,
    hasLoaded,
    load: listMutation.mutate,
    isLoading: listMutation.isLoading,
    error: listMutation.error,
    publish: publishMutation.mutate,
    isPublishing: publishMutation.isLoading,
    publishError: publishMutation.error,
    toggleLike,
    toggleReaction,
    pin: pinMutation.mutate,
    isPinning: pinMutation.isLoading,
    pinError: pinMutation.error,
    addComments,
  };
}

const COMMENTS_PAGE = 100;

/** Comentarios de una publicación del muro: se traen todos juntos al desplegar (del más viejo al más nuevo). */
export function useWallComments(communityId: string, postId: string) {
  const [comments, setComments] = useState<EventComment[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const listMutation = useMutation(
    ({ offset }: { offset: number }) => getWallPostComments(communityId, postId, COMMENTS_PAGE, offset),
    {
      onSuccess: (response, { offset }) => {
        setComments((current) => {
          if (offset === 0) return response.data;
          const seen = new Set(current.map((comment) => comment.id));
          return [...current, ...response.data.filter((comment) => !seen.has(comment.id))];
        });
        setTotal(response.meta.total);
        setHasMore(response.meta.hasMore);
        setHasLoaded(true);
      },
    },
  );

  const createMutation = useMutation((content: string) => createWallPostComment(communityId, postId, content), {
    onSuccess: (comment) => {
      setComments((current) => [...current, comment]);
      setTotal((current) => current + 1);
    },
  });

  const fetchPage = listMutation.mutate;
  const load = useCallback(() => fetchPage({ offset: 0 }), [fetchPage]);
  const loadMore = useCallback(() => fetchPage({ offset: comments.length }), [fetchPage, comments.length]);

  return {
    comments,
    total,
    hasMore,
    hasLoaded,
    load,
    loadMore,
    isLoading: listMutation.isLoading,
    error: listMutation.error,
    comment: createMutation.mutate,
    isCommenting: createMutation.isLoading,
  };
}
