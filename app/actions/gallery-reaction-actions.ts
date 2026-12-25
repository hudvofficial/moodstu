"use server";

import { withAuth, requireContractAccess } from "@/lib/auth_utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createAdminClient } from "@/lib/supabase/server";
import { isValidUUID, type GalleryImage } from "@/types/gallery";
import type { GalleryCommentSummary } from "./gallery-composite-actions";
import { PUBLIC_IMAGE_COLS as IMAGE_COLS, applyPublicImageFilter, requirePublicGalleryAccess, requirePublicGalleryImageAccess, selectAllRows } from "./gallery-core";

// ═══════════════════════════════════════════
// Gallery Reaction & Comment Server Actions
// Phase 2: Like/Comment System
// ═══════════════════════════════════════════

// ─── Types ─────────────────────────────────

export type ReactionType = "heart" | "star";

export interface ReactionCounts {
  [imageId: string]: { hearts: number; stars: number };
}

export interface GalleryComment {
  id: string;
  image_id: string;
  gallery_id: string;
  content: string;
  author_name: string | null;
  is_mine: boolean;
  created_at: string;
  updated_at: string;
}

// ─── REACTION ACTIONS ──────────────────────

/** Toggle reaction (heart/star) on an image — used by both admin and public */
export async function toggleReaction(
  imageId: string,
  galleryId: string,
  reactionType: ReactionType,
  clientIdentifier: string,
  accessUrl?: string,
  accessToken?: string,
) {
  try {
    if (!imageId || !isValidUUID(imageId) || !galleryId || !isValidUUID(galleryId)) {
      return { success: false, action: "error" as const, error: "Invalid image or gallery id" };
    }

    if (!accessUrl?.trim() || !accessToken?.trim()) {
      return { success: false, action: "error" as const, error: "Gallery access proof required" };
    }

    const supabase: SupabaseClient<Database> = await createAdminClient();

    // Tim = hành động xã giao, KHÔNG cần mật khẩu (nghiệp vụ chốt 15/07):
    // chấp nhận VIEW-token (album có pass) LẪN token đầy đủ (album không pass).
    let access;
    try {
      access = await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), imageId, "view");
    } catch {
      access = await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), imageId);
    }
    const { gallery } = access;

    if (gallery.id !== galleryId) {
      return { success: false, action: "error" as const, error: "Image does not belong to gallery" };
    }

    // Check if reaction exists
    const { data: existing } = await supabase
      .from("gallery_reactions")
      .select("id")
      .eq("image_id", imageId)
      .eq("client_identifier", clientIdentifier)
      .eq("reaction_type", reactionType)
      .maybeSingle();

    if (existing) {
      // Remove reaction
      await supabase
        .from("gallery_reactions")
        .delete()
        .eq("id", existing.id);
      return { success: true, action: "removed" as const };
    } else {
      // Add reaction
      await supabase
        .from("gallery_reactions")
        .insert({
          image_id: imageId,
          gallery_id: galleryId,
          reaction_type: reactionType,
          client_identifier: clientIdentifier,
        });
      return { success: true, action: "added" as const };
    }
  } catch (error) {
    console.error("toggleReaction error:", error);
    return { success: false, action: "error" as const, error: "Unable to update reaction" };
  }
}

/** Get aggregated reaction counts per image for a gallery */
export async function getReactionCounts(galleryId: string): Promise<ReactionCounts> {
  try {
    const supabase: SupabaseClient<Database> = await createAdminClient();

    // selectAllRows: PostgREST cắt 1000 dòng/request IM LẶNG — gallery vượt
    // 1000 lượt reaction sẽ đếm thiếu nếu select 1 phát.
    const data = await selectAllRows<{ image_id: string; reaction_type: string }>((from, to) =>
      supabase
        .from("gallery_reactions")
        .select("image_id, reaction_type")
        .eq("gallery_id", galleryId)
        .order("id")
        .range(from, to),
    );

    const counts: ReactionCounts = {};
    for (const row of data) {
      if (!counts[row.image_id]) {
        counts[row.image_id] = { hearts: 0, stars: 0 };
      }
      if (row.reaction_type === "heart") counts[row.image_id].hearts++;
      if (row.reaction_type === "star") counts[row.image_id].stars++;
    }
    return counts;
  } catch (error) {
    console.error("getReactionCounts error:", error);
    return {};
  }
}

/** Check which images the current client has reacted to */
export async function getLikedPhotos(galleryId: string, url: string, token: string, client: string): Promise<GalleryImage[]> {
  if (!client || client.length > 100) return [];
  const db = await createAdminClient();
  try {
    await requirePublicGalleryAccess(db, url, token, galleryId, "view");
  } catch {
    await requirePublicGalleryAccess(db, url, token, galleryId, "select");
  }
  const liked = await selectAllRows<GalleryImage & {gallery_reactions: unknown}>((from,to) =>
    applyPublicImageFilter(db.from("gallery_images")
      .select(IMAGE_COLS + ",width,height,blur_hash,blur_data_url,gallery_reactions!inner(image_id)")
      .eq("gallery_id",galleryId).eq("gallery_reactions.gallery_id",galleryId)
      .eq("gallery_reactions.client_identifier",client).eq("gallery_reactions.reaction_type","heart"))
      .order("sort_order").order("id").range(from,to));
  return liked.map(({gallery_reactions: _join,...image})=>image);
}

export async function getClientReactions(galleryId: string, clientIdentifier: string) {
  try {
    const supabase: SupabaseClient<Database> = await createAdminClient();

    const { data, error } = await supabase
      .from("gallery_reactions")
      .select("image_id, reaction_type")
      .eq("gallery_id", galleryId)
      .eq("client_identifier", clientIdentifier);

    if (error) { console.error("getClientReactions query error:", error.message); return {}; }
    if (!data) return {};

    const reactions: { [imageId: string]: { heart: boolean; star: boolean } } = {};
    for (const row of data) {
      if (!reactions[row.image_id]) reactions[row.image_id] = { heart: false, star: false };
      if (row.reaction_type === "heart") reactions[row.image_id].heart = true;
      if (row.reaction_type === "star") reactions[row.image_id].star = true;
    }
    return reactions;
  } catch (error) {
    console.error("getClientReactions error:", error);
    return {};
  }
}

// ─── COMMENT ACTIONS ───────────────────────

/** Ghi chú theo ảnh cho CẢ gallery — cấp dữ liệu cho chip + preview trên grid trang khách. */
export async function getGalleryComments(
  galleryId: string,
  accessUrl: string,
  accessToken: string,
): Promise<Record<string, GalleryCommentSummary[]>> {
  try {
    if (!accessUrl?.trim() || !accessToken?.trim()) return {};
    const supabase: SupabaseClient<Database> = await createAdminClient();
    // Album thí điểm chỉ cho người có quyền chọn đọc lời dặn.
    try {
      const access = await requirePublicGalleryAccess(supabase, accessUrl.trim(), accessToken.trim(), galleryId, "view");
      if (access.gallery.proofing_enabled) return {};
    } catch {
      await requirePublicGalleryAccess(supabase, accessUrl.trim(), accessToken.trim(), galleryId);
    }
    const { data, error } = await supabase
      .from("gallery_comments")
      .select("image_id, content, author_name, updated_at")
      .eq("gallery_id", galleryId)
      .order("created_at", { ascending: true });
    if (error) { console.error("getGalleryComments query error:", error.message); return {}; }
    const map: Record<string, GalleryCommentSummary[]> = {};
    for (const row of data || []) {
      (map[row.image_id] ||= []).push({
        author_name: row.author_name || "Khách",
        content: row.content,
        updated_at: row.updated_at,
      });
    }
    return map;
  } catch (error) {
    console.error("getGalleryComments error:", error);
    return {};
  }
}

/**
 * T-20260825-noted-tab: TOÀN BỘ ảnh có ≥1 ghi chú của gallery — không phụ thuộc trang đã tải
 * (ảnh khách note rải khắp album: "Huyền - Vinh" chỉ 11/126 nằm trong 100 ảnh đầu).
 * Cùng gate view-token như getGalleryComments. Lọc bằng embed `gallery_comments!inner` để PostgREST
 * chỉ trả parent có comment — 1 query, KHÔNG .in(id, [...]) → không đụng trần header 16KB.
 * Cột = IMAGE_COLS + blur/kích thước (như RPC v3 trả cho lưới) để tile render giống tab TẤT CẢ.
 */
export async function getPublicNotedImages(
  galleryId: string,
  accessUrl: string,
  accessToken: string,
): Promise<GalleryImage[]> {
  try {
    if (!accessUrl?.trim() || !accessToken?.trim()) return [];
    const supabase: SupabaseClient<Database> = await createAdminClient();
    try {
      const access = await requirePublicGalleryAccess(supabase, accessUrl.trim(), accessToken.trim(), galleryId, "view");
      if (access.gallery.proofing_enabled) return [];
    } catch {
      await requirePublicGalleryAccess(supabase, accessUrl.trim(), accessToken.trim(), galleryId);
    }
    let query = supabase
      .from("gallery_images")
      .select(`${IMAGE_COLS}, width, height, blur_hash, blur_data_url, gallery_comments!inner(id)`)
      .eq("gallery_id", galleryId);
    // Cùng bộ lọc RAW với lưới công khai (fetchPublicGalleryImagesPage) — không để tab GHI CHÚ lộ file RAW.
    query = applyPublicImageFilter(query);
    const { data, error } = await query
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) { console.error("getPublicNotedImages query error:", error.message); return []; }
    // Bỏ mảng embed (chỉ dùng để lọc) — shape còn lại do IMAGE_COLS quyết định, ép kiểu như gallery-core.
    return (data || []).map(({ gallery_comments: _filterOnly, ...img }) => img as unknown as GalleryImage);
  } catch (error) {
    console.error("getPublicNotedImages error:", error);
    return [];
  }
}

/** Get comments for an image. is_mine tính ở server — KHÔNG trả client_identifier ra ngoài. */
export async function getComments(imageId: string, accessUrl?: string, accessToken?: string, clientIdentifier?: string): Promise<GalleryComment[]> {
  const toComment = (row: { id: string; image_id: string; gallery_id: string; content: string; author_name: string | null; client_identifier: string; created_at: string | null; updated_at: string }): GalleryComment => ({
    id: row.id,
    image_id: row.image_id,
    gallery_id: row.gallery_id,
    content: row.content,
    author_name: row.author_name,
    is_mine: !!clientIdentifier && row.client_identifier === clientIdentifier,
    // created_at nullable trong DB (default now()) — coerce về updated_at nếu thiếu
    created_at: row.created_at ?? row.updated_at,
    updated_at: row.updated_at,
  });
  try {
    if (accessUrl?.trim() && accessToken?.trim()) {
      const supabase: SupabaseClient<Database> = await createAdminClient();
      // Chấp nhận view-token (album có pass) LẪN token đầy đủ (album không pass) — xem toggleReaction.
      try {
        const access = await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), imageId, "view");
        if (access.gallery.proofing_enabled) return [];
      } catch {
        await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), imageId);
      }
      const { data, error } = await supabase.from("gallery_comments").select("id, image_id, gallery_id, content, author_name, client_identifier, created_at, updated_at").eq("image_id", imageId).order("created_at", { ascending: true });
      if (error) { console.error("getComments query error:", error.message); return []; }
      return (data || []).map(toComment);
    }
    const result = await withAuth(async (supabase: SupabaseClient<Database>, userId) => {
      await requireContractAccess(supabase, userId);
      const { data, error } = await supabase.from("gallery_comments").select("id, image_id, gallery_id, content, author_name, client_identifier, created_at, updated_at").eq("image_id", imageId).order("created_at", { ascending: true });
      if (error) throw error;
      return (data || []).map(toComment);
    });
    return result.success ? result.data : [];
  } catch (error) {
    console.error("getComments error:", error);
    return [];
  }
}

/** Upsert a client note for an image */
export async function upsertComment(imageId: string, galleryId: string, content: string, authorName: string, clientIdentifier: string, accessUrl: string, accessToken: string) {
  try {
    if (!accessUrl?.trim() || !accessToken?.trim()) return { success: false as const, error: "Thiếu quyền truy cập." };
    if (!clientIdentifier?.trim()) return { success: false as const, error: "Thiếu định danh client." };
    const trimmed = (content || "").trim();
    if (trimmed.length > 500) return { success: false as const, error: "Ghi chú tối đa 500 ký tự." };
    const supabase: SupabaseClient<Database> = await createAdminClient();
    // Ghi chú = chỉ dẫn hậu kỳ/in ấn → CÙNG gate với chọn ảnh (mật khẩu Mood cấp).
    // Giữ đúng hành vi updateClientNote cũ; KHÔNG được nới xuống "view".
    const { gallery } = await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), imageId, "select", { enforceDeadline: true });
    if(gallery.id!==galleryId) return { success: false as const, error: "Ảnh không thuộc album." };
    // Xoá trắng ô = xoá ghi chú của chính mình.
    if (!trimmed) {
      const { error } = await supabase.from("gallery_comments").delete().eq("image_id", imageId).eq("client_identifier", clientIdentifier);
      if(error) return { success: false as const, error: error.message };
      return { success: true as const, data: null };
    }
    const author = (authorName || "").trim().slice(0, 50) || "Khách";
    const { data, error } = await supabase.from("gallery_comments").upsert({ image_id: imageId, gallery_id: gallery.id, content: trimmed, author_name: author, client_identifier: clientIdentifier, updated_at: new Date().toISOString() }, { onConflict: "image_id,client_identifier" }).select().single();
    if (error) return { success: false as const, error: error.message };
    return { success: true as const, data };
  } catch (error) {
    console.error("upsertComment error:", error);
    return { success: false as const, error: error instanceof Error ? error.message : "Không thể lưu ghi chú" };
  }
}

/** Delete a comment (only the creator can delete) */
export async function deleteComment(commentId: string, clientIdentifier: string, accessUrl: string, accessToken: string) {
  try {
    if (!accessUrl?.trim() || !accessToken?.trim()) return { success: false as const, error: "Thiếu quyền truy cập." };
    const supabase: SupabaseClient<Database> = await createAdminClient();
    const { data: comment, error } = await supabase.from("gallery_comments").select("image_id, client_identifier").eq("id", commentId).single();
    if (error || !comment) return { success: false as const, error: "Không tìm thấy ghi chú." };
    await requirePublicGalleryImageAccess(supabase, accessUrl.trim(), accessToken.trim(), comment.image_id, "select", { enforceDeadline: true });
    if (comment.client_identifier !== clientIdentifier) return { success: false as const, error: "Không có quyền xóa comment này" };
    const { error: deleteError } = await supabase.from("gallery_comments").delete().eq("id", commentId).eq("client_identifier", clientIdentifier);
    if (deleteError) return { success: false as const, error: deleteError.message };
    return { success: true as const };
  } catch (error) {
    console.error("deleteComment error:", error);
    return { success: false as const, error: error instanceof Error ? error.message : "Không thể xóa comment" };
  }
}

/** Get comment counts per image for a gallery (for filter bar) */
export async function getCommentCountsPerImage(galleryId: string): Promise<Record<string, number>> {
  try {
    const supabase: SupabaseClient<Database> = await createAdminClient();
    const { data: album } = await supabase.from("galleries").select("*").eq("id",galleryId).maybeSingle();
    if (!album || ("proofing_enabled" in album && album.proofing_enabled)) return {};

    const { data, error } = await supabase
      .from("gallery_comments")
      .select("image_id")
      .eq("gallery_id", galleryId);

    if (error) { console.error("getCommentCountsPerImage query error:", error.message); return {}; }
    if (!data) return {};

    const counts: Record<string, number> = {};
    for (const row of data) {
      counts[row.image_id] = (counts[row.image_id] || 0) + 1;
    }
    return counts;
  } catch (error) {
    console.error("getCommentCountsPerImage error:", error);
    return {};
  }
}
