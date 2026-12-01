import type { Post } from "@/types/posts";
import type { EventComment } from "@/types/events";

export interface Community {
  id: string;
  name: string;
  slug: string;
  category: string;
  zone: string;
  prOwnerId?: string;
  countryId: string;
  coverImageUrl: string;
  description: string;
  createdAt: string;
  membersCount: number;
  isMember: boolean;
  canPublish: boolean;
  isActive: boolean;
  unreadCount: number;
  muted: boolean;
  chatMode?: CommunityChatMode;
  promotedEventIds?: string[];
  contact?: { id: string; name: string; username: string; avatarUrl: string };
}

export interface CommunityFilters {
  query?: string;
  category?: string;
  country?: string;
  department?: string;
  limit?: number;
  offset?: number;
  scope?: "mine" | "explore";
}

export interface CreateCommunityInput {
  name: string;
  category: string;
  zone: string;
  countryId: string;
  description: string;
}

export interface CommunityReportInput {
  targetType: "post" | "comment";
  targetId: string;
  reason: "spam" | "abuse" | "other";
  details: string;
}
export interface CommunityReport extends CommunityReportInput {
  id: string;
  content: string;
  reporterName: string;
  status: "pending" | "reviewed" | "dismissed";
  createdAt: string;
}
export interface CommunityReportsResponse { data: CommunityReport[]; meta: PaginationMeta }

export interface PaginationMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface CommunitiesResponse {
  data: Community[];
  meta: PaginationMeta;
}

export interface CommunityMembershipResponse {
  isMember: boolean;
  membersCount: number;
}

export interface CommunityAnnouncementsResponse {
  data: Post[];
  meta: PaginationMeta;
  readThroughPostId?: string;
}

export interface CreateCommunityAnnouncementInput {
  title?: string;
  content: string;
  longContent?: string;
  headerImageUrl?: string;
  eventId?: string;
}

export type CommunityChatMode = "broadcast_only" | "open_chat";

export interface CommunityChatReaction {
  emoji: string;
  count: number;
  users: string[];
}

export interface CommunityChatMessage {
  id: string;
  communityId: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderAvatar?: string;
  senderRole: "RRPP" | "ADMIN" | "MEMBER";
  content: string;
  timestamp: string;
  reactions?: CommunityChatReaction[];
}

export interface CommunityChatSettings {
  mode: CommunityChatMode;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CommunityMember {
  id: string;
  name: string;
  username: string;
  avatarUrl?: string;
  role: "RRPP" | "ADMIN" | "MEMBER";
  joinedAt: string;
  isKycVerified?: boolean;
}

export type CommunityRole = "RRPP" | "MEMBER" | "GUEST";

export interface CommunityRoleState {
  role: CommunityRole;
  isRRPP: boolean;
  isMember: boolean;
  isGuest: boolean;
}

export type CommunityTab = "channel" | "wall";

// ==========================================
// MURO (publicaciones de texto de los miembros + anuncios del RRPP)
// ==========================================

export interface WallReaction {
  emoji: string;
  count: number;
  /** Si quien mira puso esta reacción. */
  reacted: boolean;
}

export interface WallPost {
  id: string;
  communityId: string;
  /** "announcement": la publicó el equipo (RRPP) y notifica a los miembros. "post": la publicó un miembro. */
  kind: "announcement" | "post";
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  authorRole: "RRPP" | "MEMBER";
  isVerified: boolean;
  title?: string;
  content: string;
  longContent?: string;
  headerImageUrl?: string;
  eventId?: string;
  isPinned: boolean;
  timestamp: string;
  likesCount: number;
  isLiked: boolean;
  commentsCount: number;
  reactions: WallReaction[];
}

export interface WallPostsResponse {
  data: WallPost[];
  meta: PaginationMeta;
  /** Último anuncio de la página, para marcar la comunidad como leída. */
  readThroughPostId?: string;
}

export interface WallCommentsResponse {
  data: EventComment[];
  meta: PaginationMeta;
}
