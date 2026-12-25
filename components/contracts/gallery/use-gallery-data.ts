"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { getGallerySummariesByContract } from "@/app/actions/gallery-admin-actions";
import { toggleImageStar } from "@/app/actions/gallery-selection-actions";
import { getGalleryImagesPaginated } from "@/app/actions/gallery-image-helpers";
import { type ReactionCounts } from "@/app/actions/gallery-reaction-actions";
import { createAlbum, getAlbumsByGallery, type GalleryAlbum } from "@/app/actions/gallery-album-actions";
import { getGalleryDataV2, getGalleryMetadataAll, getGalleryCommentContentAll, type GalleryCommentSummary, type GalleryDataV2Result } from "@/app/actions/gallery-composite-actions";
import type { GalleryImage, GalleryShareDetails, GallerySummary } from "@/types/gallery";
import { type FileFilter, type StatsFilter, groupByFileGroup } from "./gallery-helpers";
import { type SortOption } from "./gallery-sort-dropdown";
import { useNetworkQuality } from "@/hooks/use-network-quality";
import { usePrefetchGallery } from "@/hooks/use-gallery-prefetch";
import { toast } from "sonner";

// ═══════════════════════════════════════════
// useGalleryData — All state + data logic for GalleryFullPage
// Extracted to keep component under 255 lines
// ═══════════════════════════════════════════

export interface UseGalleryDataInitial {
  galleries?: GallerySummary[];
  galleryData?: GalleryDataV2Result;
  galleryDataFor?: string | null; // galleryId của initialGalleryData (chỉ seed khi match)
}

export function useGalleryData(
  contractId: string,
  galleryId: string | null,
  folderType: string | null,
  initial?: UseGalleryDataInitial,
) {
  // SSR seed: chỉ áp dụng nếu galleryDataFor khớp galleryId hiện tại (tránh hiển thị nhầm)
  const seedData = (initial?.galleryData && initial.galleryDataFor === galleryId)
    ? initial.galleryData
    : null;
  // Network-aware pagination
  const { isSlowNetwork, effectiveType, saveData } = useNetworkQuality();
  const pageSize = useMemo(() => {
    if (isSlowNetwork || saveData) return 30;   // Aggressive limit on slow connections
    if (effectiveType === "3g") return 50;
    return 60;  // First batch nhỏ hơn → render nhanh; load-more khi scroll (infinite scroll có sẵn)
  }, [isSlowNetwork, effectiveType, saveData]);

  const [galleries, setGalleries] = useState<GallerySummary[]>(initial?.galleries ?? []);
  const [loading, setLoading] = useState(!(initial?.galleries && initial.galleries.length > 0));
  const [activeGalleryId, setActiveGalleryId] = useState<string | null>(() => {
    if (galleryId) return galleryId;
    // Khi page.tsx không có galleryId trong URL nhưng SSR đã trả về summaries, chọn ngay album đầu/match folderType
    const seedGalleries = initial?.galleries;
    if (seedGalleries && seedGalleries.length > 0) {
      if (folderType) {
        const match = seedGalleries.find((g) => g.folder_type === folderType);
        return match?.id || seedGalleries[0].id;
      }
      return seedGalleries[0].id;
    }
    return null;
  });
  const [fileFilter, setFileFilter] = useState<FileFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>(() => {
    if (typeof window !== "undefined") return (localStorage.getItem("gallery_sort_mode") as SortOption) || "manual";
    return "manual";
  });
  const [reactionCounts, setReactionCounts] = useState<ReactionCounts>(seedData?.reactionCounts ?? {});
  const [commentCount, setCommentCount] = useState(seedData?.totalCommentCount ?? 0);
  const [commentCountsPerImage, setCommentCountsPerImage] = useState<Record<string, number>>(seedData?.commentCountsPerImage ?? {});
  const [commentsPerImage, setCommentsPerImage] = useState<Record<string, GalleryCommentSummary[]>>({});
  const [activeFilter, changeFilter] = useState<StatsFilter>("all");
  const setActiveFilter=(value:StatsFilter)=>{
    changeFilter(value);
    try{if(activeGalleryId)sessionStorage.setItem("mood.gallery.filter."+activeGalleryId,value)}catch{}
  };
  const [albums, setAlbums] = useState<GalleryAlbum[]>(seedData?.albums ?? []);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    if (typeof window !== "undefined") return (localStorage.getItem("gallery_view_mode") as "grid" | "list") || "grid";
    return "grid";
  });
  const [newAlbumName, setNewAlbumName] = useState("");
  const [showAlbumInput, setShowAlbumInput] = useState(false);
  const [watermarkOn, setWatermarkOn] = useState(() => {
    if (typeof window !== "undefined") return localStorage.getItem("gallery_watermark") === "true";
    return false;
  });

  // ─── Lazy-load pagination state ────────────
  const [paginatedImages, setPaginatedImages] = useState<GalleryImage[]>(seedData?.images ?? []);
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMoreImages, setHasMoreImages] = useState(seedData?.hasMore ?? false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalImageCount, setTotalImageCount] = useState(seedData?.totalCount ?? 0);

  // Điều phối nạp trang bằng ref, KHÔNG bằng state: có 2 nguồn kích onLoadMore
  // (use-masonry-grid.ts:120 intersection + :146 auto-trigger) và chốt chặn bằng
  // state `loadingMore` không chặn được 2 lời gọi trong CÙNG một tick — đo được
  // trên prod: 2 lần "Loading more nextPage=5" liên tiếp, append trùng 60 ảnh,
  // rồi nhảy thẳng sang trang 7 làm mất trọn trang 6.
  const isLoadingMoreRef = useRef(false);
  const nextPageRef = useRef(1);
  // pageSize đổi theo chất lượng mạng (30/50/60). Chốt lại theo phiên nạp để
  // offset = page × pageSize luôn khớp với các trang đã lấy.
  const loadPageSizeRef = useRef(pageSize);

  // ─── Handlers ───────────────────────────

  const handleWatermarkToggle = () => {
    setWatermarkOn((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") localStorage.setItem("gallery_watermark", String(next));
      return next;
    });
  };

  const handleSort = (newSort: SortOption) => {
    setSortBy(newSort);
    if (typeof window !== "undefined") localStorage.setItem("gallery_sort_mode", newSort);
  };

  const handleViewMode = (mode: "grid" | "list") => {
    setViewMode(mode);
    if (typeof window !== "undefined") localStorage.setItem("gallery_view_mode", mode);
  };

  // ─── Load galleries ───────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await getGallerySummariesByContract(contractId);
    if (res.success && res.data) {
      setGalleries(res.data);
      if (!activeGalleryId && res.data.length > 0) {
        if (folderType) {
          const match = res.data.find((g) => g.folder_type === folderType);
          setActiveGalleryId(match?.id || res.data[0].id);
        } else {
          setActiveGalleryId(res.data[0].id);
        }
      }
    }
    setLoading(false);
  }, [contractId, folderType, activeGalleryId]);

  // Skip lần đầu nếu SSR đã trả về summaries — dùng one-shot ref để chỉ skip mount đầu,
  // các lần contractId đổi sau (không xảy ra trong route hiện tại nhưng phòng) vẫn fetch.
  const skipFirstGalleriesLoadRef = useRef(!!(initial?.galleries && initial.galleries.length > 0));
  useEffect(() => {
    if (skipFirstGalleriesLoadRef.current) {
      skipFirstGalleriesLoadRef.current = false;
      return;
    }
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: refetch only when contractId changes (skip-first handled above)
  }, [contractId]);

  // ─── Active gallery ───────────────────────
  const activeGallery = galleries.find((g) => g.id === activeGalleryId);

  // ─── Load ALL gallery data when gallery changes (V2: single RPC) ───
  // Skip lần đầu nếu SSR đã seed data khớp activeGalleryId — tiết kiệm waterfall ~300-500ms.
  const skipFirstGalleryDataLoadRef = useRef(!!seedData);
  useEffect(() => {
    if (!activeGalleryId) return;

    let previous:StatsFilter="all";
    try{
      const saved=sessionStorage.getItem("mood.gallery.filter."+activeGalleryId);
      if(saved==="selected"||saved==="commented"||saved==="hearted"||saved==="starred")previous=saved;
    }catch{}
    changeFilter(previous);
    // One-shot: nếu lần đầu mount và seed khớp galleryId → bỏ qua fetch (đã có data).
    if (skipFirstGalleryDataLoadRef.current) {
      skipFirstGalleryDataLoadRef.current = false;
      return;
    }

    let cancelled = false;

    // Reset state
    setPaginatedImages([]);
    setCurrentPage(0);
    setHasMoreImages(false);
    setTotalImageCount(0);
    setLoadingMore(true);
    setActiveAlbumId(null);

    // Trang 0 do effect này nạp → lần load-more đầu tiên là trang 1.
    isLoadingMoreRef.current = false;
    nextPageRef.current = 1;
    loadPageSizeRef.current = pageSize;

    const loadGalleryData = async () => {
      // Hot path: V3 RPC đã trả reactionCounts + comment counts + albums (RPC đọc gallery_comments).
      // Chỉ commentsPerImage (nội dung) là V3 KHÔNG có → lấy riêng 1 query nhẹ,
      // KHÔNG gọi getGalleryMetadataAll (4 query) trên đường thành công.
      const [v2Result, commentsContentRes] = await Promise.all([
        getGalleryDataV2(activeGalleryId, 0, pageSize),
        getGalleryCommentContentAll(activeGalleryId),
      ]);

      if (cancelled) return;

      if (v2Result.success && v2Result.data) {
        // V2/V3 RPC thành công — dùng thẳng, chỉ ghép commentsPerImage từ query nạc.
        const data = v2Result.data;
        const commentsContent = commentsContentRes.success && commentsContentRes.data ? commentsContentRes.data : {};
        setPaginatedImages(data.images);
        setTotalImageCount(data.totalCount);
        setHasMoreImages(data.hasMore);
        setReactionCounts(data.reactionCounts);
        setCommentCount(data.totalCommentCount);
        setCommentCountsPerImage(data.commentCountsPerImage);
        setCommentsPerImage(commentsContent);
        setAlbums(data.albums);
        setCurrentPage(0);
        setLoadingMore(false);
        return;
      }

      // V2/V3 RPC không dùng được → fallback đầy đủ (metadata cấp reactions+albums+counts qua query rời).
      console.warn("[useGalleryData] V2 RPC unavailable, using legacy fallback");
      const [imagesRes, metadataRes] = await Promise.all([
        getGalleryImagesPaginated(activeGalleryId, 0, pageSize),
        getGalleryMetadataAll(activeGalleryId),
      ]);

      if (cancelled) return;

      if (imagesRes.success && imagesRes.data) {
        setPaginatedImages(imagesRes.data.images);
        setTotalImageCount(imagesRes.data.totalCount);
        setHasMoreImages(imagesRes.data.hasMore);
        setCurrentPage(0);
      }

      if (metadataRes.success && metadataRes.data) {
        setReactionCounts(metadataRes.data.reactionCounts);
        setCommentCount(metadataRes.data.totalCommentCount);
        setCommentCountsPerImage(metadataRes.data.commentCountsPerImage);
        setCommentsPerImage(metadataRes.data.commentsPerImage);
        setAlbums(metadataRes.data.albums);
      }

      setLoadingMore(false);
    };

    void loadGalleryData();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: reload only when the active gallery changes
  }, [activeGalleryId]);

  const loadMoreImages = useCallback(async () => {
    // Chốt chặn PHẢI là ref: state `loadingMore` chỉ đổi ở lần render sau nên
    // 2 lời gọi trong cùng một tick đều lọt qua (đo được trên prod).
    if (!activeGalleryId || isLoadingMoreRef.current || !hasMoreImages) {
      console.log('[useGalleryData] 🚫 LOAD MORE BLOCKED:', {
        activeGalleryId,
        loadingMore: isLoadingMoreRef.current,
        hasMoreImages,
        currentImages: paginatedImages.length,
        totalCount: totalImageCount,
        reason: !activeGalleryId ? 'NO_GALLERY' : isLoadingMoreRef.current ? 'ALREADY_LOADING' : 'NO_MORE_DATA'
      });
      return;
    }
    isLoadingMoreRef.current = true;
    console.log('[useGalleryData] 🔄 LOAD MORE STARTING...');
    setLoadingMore(true);

    // Số trang đi theo ref, KHÔNG suy ra từ độ dài mảng: mảng có thể ngắn hơn
    // (khử trùng) hoặc dài hơn (bug cũ) → tính lại là nhảy cóc, mất trọn 1 trang.
    const nextPage = nextPageRef.current;
    const size = loadPageSizeRef.current;
    console.log('[useGalleryData] Loading more:', { nextPage, pageSize: size, currentLoaded: paginatedImages.length });

    try {
      const res = await getGalleryImagesPaginated(activeGalleryId, nextPage, size);

      if (res.success && res.data) {
        const fetched = res.data.images;

        // Khử trùng BÊN TRONG updater — so với `prev` là trạng thái mới nhất,
        // không phải ảnh chụp cũ trong closure.
        setPaginatedImages((prev) => {
          const seen = new Set(prev.map((img) => img.id));
          const merged = [...prev];
          for (const img of fetched) {
            if (seen.has(img.id)) continue;
            seen.add(img.id);
            merged.push(img);
          }
          return merged;
        });

        console.log('[useGalleryData] Loaded more:', {
          page: nextPage,
          fetched: fetched.length,
          hasMore: res.data.hasMore,
        });

        nextPageRef.current = nextPage + 1;
        setTotalImageCount(res.data.totalCount);
        setHasMoreImages(res.data.hasMore);
        setCurrentPage(nextPage);
      }
    } finally {
      isLoadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [activeGalleryId, hasMoreImages, paginatedImages.length, totalImageCount]);

  const images = useMemo(() => paginatedImages, [paginatedImages]);
  const groupedImages = groupByFileGroup(images);

  // Diagnostic: Check Drive file completeness
  useEffect(() => {
    const missingDriveId = images.filter(i => !i.drive_file_id);
    const missingDimensions = images.filter(i => !i.width || !i.height);
    if (missingDriveId.length > 0 || missingDimensions.length > 0) {
      console.warn('[useGalleryData] ⚠️ INCOMPLETE DATA:', {
        totalImages: images.length,
        missingDriveId: missingDriveId.length,
        missingDimensions: missingDimensions.length,
        groups: groupedImages.length,
      });
    }
  }, [images, groupedImages.length]);

  // ─── Debug logs ─────────────────────────────
  useEffect(() => {
    const debugData = {
      activeGalleryId,
      paginatedImagesLength: paginatedImages.length,
      groupedImagesLength: groupedImages.length,
      totalImageCount,
      hasMoreImages,
      loadingMore,
      fileFilter,
      activeFilter,
      activeAlbumId,
    };
    console.log('[useGalleryData] 📊 STATE:',
      `Images: ${debugData.paginatedImagesLength} → Groups: ${debugData.groupedImagesLength}`,
      `Total: ${debugData.totalImageCount}`,
      `HasMore: ${debugData.hasMoreImages}`,
      `Loading: ${debugData.loadingMore}`
    );
  }, [activeGalleryId, paginatedImages.length, groupedImages.length, totalImageCount, hasMoreImages, loadingMore, fileFilter, activeFilter, activeAlbumId]);

  // ─── Smart Prefetch (Phase 2) ──────────────
  usePrefetchGallery(
    activeGalleryId,
    paginatedImages.length,
    totalImageCount,
    hasMoreImages,
    pageSize,
    {
      enabled: true,
      prefetchThreshold: 0.6, // Prefetch when user viewed 60% of loaded images
      debounceMs: 1000, // Wait 1s before prefetch (avoid rapid-fire during fast scroll)
    }
  );

  // ─── Filter + Sort ────────────────────────
  const filteredGroups = useMemo(() => {
    console.log(`[useGalleryData] 🔍 FILTER START: ${groupedImages.length} groups, filter="${fileFilter}", activeFilter="${activeFilter}"`);

    let filtered = groupedImages.filter((group) => {
      if (fileFilter === "all") return true;
      if (fileFilter === "raw") return group.hasRaw;
      if (fileFilter === "jpg") return group.hasJpg;
      return true;
    });

    if (activeAlbumId) {
      filtered = filtered.filter((g) => g.images.some((img: GalleryImage) => (img as GalleryImage & { album_id?: string }).album_id === activeAlbumId));
    }

    if (activeFilter === "starred") {
      filtered = filtered.filter((g) => g.images.some((img) => img.is_starred));
    } else if (activeFilter === "selected") {
      filtered = filtered.filter((g) => g.images.some((img) => img.is_selected));
    } else if (activeFilter === "hearted") {
      filtered = filtered.filter((g) => g.images.some((img) => (reactionCounts[img.id]?.hearts || 0) > 0));
    } else if (activeFilter === "commented") {
      filtered = filtered.filter((g) => g.images.some((img) => (commentCountsPerImage[img.id] || 0) > 0));
    }

    console.log(`[useGalleryData] ✅ FILTER DONE: ${groupedImages.length} → ${filtered.length} (dropped ${groupedImages.length - filtered.length})`);

    return [...filtered].sort((a, b) => {
      const nameA = a.displayImage.file_name || "";
      const nameB = b.displayImage.file_name || "";
      const dateA = new Date(a.displayImage.created_at).getTime();
      const dateB = new Date(b.displayImage.created_at).getTime();
      switch (sortBy) {
        case "manual": return 0;
        case "name-asc": return nameA.localeCompare(nameB);
        case "name-desc": return nameB.localeCompare(nameA);
        case "date-desc": return dateB - dateA;
        case "date-asc": return dateA - dateB;
        default: return 0;
      }
    });
  }, [groupedImages, fileFilter, sortBy, activeAlbumId, activeFilter, reactionCounts, commentCountsPerImage]);

  // ─── Album ────────────────────────────────
  const handleCreateAlbum = async () => {
    if (!newAlbumName.trim() || !activeGalleryId) return;
    try {
      await createAlbum(activeGalleryId, newAlbumName.trim());
      const updated = await getAlbumsByGallery(activeGalleryId);
      setAlbums(updated);
      setNewAlbumName("");
      setShowAlbumInput(false);
    } catch { /* silent */ }
  };

  // ─── Counts ───────────────────────────────
  const rawCount = groupedImages.filter((g) => g.hasRaw).length;
  const jpgCount = groupedImages.filter((g) => g.hasJpg).length;
  const selectedCount = activeGallery?.selectedCount ?? images.filter((i) => i.is_selected).length;
  // ⚠️ Vẫn đếm trên `images` = các trang ĐÃ TẢI nên phụ thuộc mức độ cuộn.
  // Chưa sửa được bằng dữ liệu sẵn có: RPC get_gallery_data_v3 không trả tổng số
  // ảnh is_starred. Xem T-20260807-gallery-pagination-race §3(a).
  const starredCount = images.filter((i) => i.is_starred).length;
  const hasPassword = activeGallery?.hasPassword ?? !!(activeGallery?.password_hash || activeGallery?.password);
  const effectiveTotalImageCount = totalImageCount || activeGallery?.imageCount || images.length;
  // Đếm trên reactionCounts (RPC trả cho TOÀN gallery) chứ không trên `images`
  // (chỉ là các trang đã tải) — nếu không, con số đổi theo mức độ cuộn: đo được
  // 67 khi vừa vào, 102 sau khi cuộn, trong khi sự thật là 95.
  const totalHearts = Object.values(reactionCounts).filter((c) => c.hearts > 0).length;

  // ─── Star toggle (Admin đề xuất ảnh) ──────
  const handleToggleStar = useCallback(async (imageId: string, currentStarred: boolean) => {
    const nextStarred = !currentStarred;

    setPaginatedImages((prev) => prev.map((img) =>
      img.id === imageId
        ? {
          ...img,
          is_starred: nextStarred,
          starred_at: nextStarred ? new Date().toISOString() : null,
        }
        : img,
    ));

    const res = await toggleImageStar(imageId, nextStarred);
    if (!res.success) {
      setPaginatedImages((prev) => prev.map((img) =>
        img.id === imageId
          ? {
            ...img,
            is_starred: currentStarred,
            starred_at: currentStarred ? new Date().toISOString() : null,
          }
          : img,
      ));
    }
  }, []);

  const patchGalleryShareDetails = useCallback((details: GalleryShareDetails) => {
    setGalleries((prev) => prev.map((gallery) =>
      gallery.id === details.galleryId
        ? {
          ...gallery,
          access_url: details.accessUrl,
          status: details.status,
          hasPassword: details.hasPassword,
          shareLinks: details.shareLinks, // ✅ Update share links!
          shared_at: gallery.shared_at || new Date().toISOString(),
        }
        : gallery,
    ));
  }, []);

  // ─── Display/download helpers ─────────────
  const displayImages = filteredGroups.map((g) => g.displayImage);
  const allDownloadFiles = useMemo(() =>
    images.filter((i) => i.drive_file_id).map((i) => ({ imageId: i.id, fileName: i.file_name || "photo" })),
  [images]);
  const selectedDownloadFiles = useMemo(() =>
    images.filter((i) => i.is_selected && i.drive_file_id).map((i) => ({ imageId: i.id, fileName: i.file_name || "photo" })),
  [images]);

  const fetchAllSelectedDownloadFiles = useCallback(async () => {
    if (!activeGalleryId) return [];
    const { getAllSelectedImagesForAction } = await import("@/app/actions/gallery-image-helpers");
    const res = await getAllSelectedImagesForAction(activeGalleryId);
    if (!res.success || !res.data) {
      // Surface lỗi server — nuốt im lặng làm Download Manager hiện "0 file" giống hệt "chưa chọn ảnh nào"
      const message = (!res.success && res.error) || "Lỗi tải danh sách ảnh đã chọn";
      console.error("[useGalleryData] fetchAllSelectedDownloadFiles:", message);
      toast.error(message);
      return [];
    }
    return res.data.filter((i: any) => i.drive_file_id).map((i: any) => ({ imageId: i.id, fileName: i.file_name || "photo" }));
  }, [activeGalleryId]);

  const fetchAllHeartedDownloadFiles = useCallback(async () => {
    if (!activeGalleryId) return [];
    const { getAllHeartedImagesForAction } = await import("@/app/actions/gallery-image-helpers");
    const res = await getAllHeartedImagesForAction(activeGalleryId);
    if (!res.success || !res.data) {
      const message = (!res.success && res.error) || "Lỗi tải danh sách ảnh được thả tim";
      console.error("[useGalleryData] fetchAllHeartedDownloadFiles:", message);
      toast.error(message);
      return [];
    }
    return res.data.filter((i: any) => i.drive_file_id).map((i: any) => ({ imageId: i.id, fileName: i.file_name || "photo" }));
  }, [activeGalleryId]);

  const fetchAllDownloadFiles = useCallback(async () => {
    if (!activeGalleryId) return [];
    const { getAllImagesForAction } = await import("@/app/actions/gallery-image-helpers");
    const res = await getAllImagesForAction(activeGalleryId);
    if (!res.success || !res.data) {
      const message = (!res.success && res.error) || "Lỗi tải danh sách ảnh";
      console.error("[useGalleryData] fetchAllDownloadFiles:", message);
      toast.error(message);
      return [];
    }
    return res.data.filter((i: any) => i.drive_file_id).map((i: any) => ({ imageId: i.id, fileName: i.file_name || "photo" }));
  }, [activeGalleryId]);

  return {
    // State
    galleries, loading, activeGalleryId, fileFilter, sortBy, reactionCounts, commentCount,
    commentCountsPerImage, commentsPerImage, activeFilter, albums, activeAlbumId, viewMode, newAlbumName,
    showAlbumInput, watermarkOn,
    // Derived
    activeGallery, images, groupedImages, filteredGroups, displayImages,
    rawCount, jpgCount, selectedCount, starredCount, hasPassword, totalHearts,
    allDownloadFiles, selectedDownloadFiles, totalImageCount: effectiveTotalImageCount,
    // Pagination
    hasMoreImages, loadingMore, loadMoreImages,
    // Fetchers
    fetchAllSelectedDownloadFiles, fetchAllHeartedDownloadFiles, fetchAllDownloadFiles,
    // Setters
    setActiveGalleryId, setFileFilter, setActiveFilter, setActiveAlbumId,
    setNewAlbumName, setShowAlbumInput,
    // Handlers
    handleSort, handleViewMode, handleWatermarkToggle, handleCreateAlbum, handleToggleStar,
    patchGalleryShareDetails,
  };
}
