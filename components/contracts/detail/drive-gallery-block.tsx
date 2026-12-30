"use client";

import { useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Check,
  ExternalLink,
  FolderOpen,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { useModal } from "@/lib/context/modal-context";
import { mediaQueries } from "@/lib/breakpoints";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { GalleryShareDetails, GalleryShareLink } from "@/types/gallery";
import {
  useGalleriesQuery,
  useRetouchProgressQuery,
  useDeliveryDateQuery,
  useDeleteGalleryMutation,
  useSyncGalleryMutation,
  useUpdateDriveFolderUrlMutation,
  galleryKeys,
} from "@/hooks/use-gallery-queries";
import { toast } from "@/lib/toast-utils";

interface GalleryRow {
  id: string;
  title: string | null;
  access_url: string | null;
  folder_type: string | null;
  drive_folder_url: string | null;
  status: string;
  shared_at: string | null;
  imageCount: number;
  selectedCount: number;
  heartCount?: number;
  hasPassword: boolean;
  custom_slug?: string | null;
  shareLinks?: GalleryShareLink[];
}

interface DriveGalleryBlockProps {
  contractId: string;
  initialGalleries?: GalleryRow[];
}

function getFolderMeta(folderType: string | null, title: string | null) {
  switch (folderType) {
    case "goc":
      return { Icon: Camera, label: title || "Ảnh gốc" };
    case "da_sua":
      return { Icon: Pencil, label: title || "Ảnh đã sửa" };
    case "chon_in":
      return { Icon: Printer, label: title || "Ảnh chọn in" };
    default:
      return { Icon: FolderOpen, label: title || "Album" };
  }
}

export default function DriveGalleryBlock({ contractId, initialGalleries }: DriveGalleryBlockProps) {
  const router = useRouter();
  const { openModal } = useModal();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editUrl, setEditUrl] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [openAbove, setOpenAbove] = useState(false);
  const [deletingGallery, setDeletingGallery] = useState<GalleryRow | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);

  const { data: galleries = [], isLoading } = useGalleriesQuery(contractId, initialGalleries);
  const { data: progress = { selectedCount: 0, editedCount: 0, progress: 0 } } = useRetouchProgressQuery(contractId);
  const { data: deliveryDate = null } = useDeliveryDateQuery(contractId);

  const deleteMutation = useDeleteGalleryMutation(contractId);
  const syncMutation = useSyncGalleryMutation(contractId);
  const updateUrlMutation = useUpdateDriveFolderUrlMutation(contractId);

  useLayoutEffect(() => {
    const anchor = menuRef.current;
    const popup = popupRef.current;
    if (!openMenuId || !anchor || !popup) return;

    // The mobile layout scrolls normally, but the desktop sidebar is sticky.
    if (!window.matchMedia(mediaQueries.desktop).matches) {
      popup.scrollIntoView({ block: "nearest", behavior: "instant" });
      return;
    }

    const positionMenu = () => {
      const { top, bottom } = anchor.getBoundingClientRect();
      const below = window.innerHeight - bottom;
      setOpenAbove(below < popup.offsetHeight + 8 && top > below);
    };
    positionMenu();
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openMenuId]);

  const handleSync = (galleryId: string) => {
    setOpenMenuId(null);
    syncMutation.mutate(galleryId);
  };

  const handleStartEdit = (gallery: GalleryRow) => {
    setOpenMenuId(null);
    setEditingId(gallery.id);
    setEditUrl(gallery.drive_folder_url || "");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditUrl("");
  };

  const handleSaveEdit = (galleryId: string) => {
    if (!editUrl.trim()) {
      toast("Vui lòng nhập link Drive", "error");
      return;
    }
    updateUrlMutation.mutate(
      { galleryId, url: editUrl.trim() },
      {
        onSuccess: () => {
          setEditingId(null);
          setEditUrl("");
        },
      },
    );
  };

  const handleConfirmDelete = () => {
    if (!deletingGallery) return;
    const id = deletingGallery.id;
    setDeletingGallery(null);
    deleteMutation.mutate(id);
  };

  const handleSharePrepared = useCallback(
    (details: GalleryShareDetails) => {
      queryClient.setQueryData(galleryKeys.list(contractId), (old: GalleryRow[] | undefined) =>
        old?.map((g) =>
          g.id === details.galleryId
            ? { ...g, status: details.status, hasPassword: details.hasPassword, shareLinks: details.shareLinks }
            : g,
        ),
      );
    },
    [contractId, queryClient],
  );

  const handleShare = (gallery: GalleryRow) => {
    setOpenMenuId(null);
    openModal("SHARE_GALLERY", {
      accessUrl: gallery.access_url || undefined,
      customSlug: gallery.custom_slug,
      galleryId: gallery.id,
      galleryTitle: gallery.title || "Album",
      hasPassword: gallery.hasPassword,
      shareLinks: gallery.shareLinks,
      status: gallery.status,
      onSharePrepared: handleSharePrepared,
    });
  };

  const totalImages = galleries.reduce((sum, g) => sum + g.imageCount, 0);
  const hasGalleries = galleries.length > 0;
  const formattedDelivery = deliveryDate ? new Date(deliveryDate).toLocaleDateString("vi-VN") : null;
  const headerSubtitle = hasGalleries
    ? [
        `${galleries.length} thư mục`,
        `${totalImages} ảnh`,
        formattedDelivery ? `Trả ${formattedDelivery}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "Chưa gắn thư mục ảnh";

  if (isLoading && !galleries.length) {
    return (
      <section className="card-base p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FolderOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="section-heading text-text-primary">File ảnh &amp; Drive</h3>
            <p className="text-caption text-text-secondary">Đang tải thư mục...</p>
          </div>
        </div>
        <div className="h-14 w-full animate-pulse rounded-xl bg-bg-muted" />
      </section>
    );
  }

  return (
    <section className="card-base p-4 sm:overflow-visible! sm:p-5">
      {/* Header matching PaymentPlanCard & PaymentReceiptsCard */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FolderOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="section-heading truncate text-text-primary">File ảnh &amp; Drive</h3>
            <p className="truncate text-caption text-text-secondary">{headerSubtitle}</p>
          </div>
        </div>

        {hasGalleries && (
          <Button
            unstyled
            type="button"
            onClick={() => openModal("DRIVE_LINK", { contractId })}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-bg-card px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-bg-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Link</span>
          </Button>
        )}
      </div>

      {/* Empty state: single centered action button, zero redundant copy */}
      {!hasGalleries && (
        <div className="mt-4 flex justify-center rounded-xl border border-dashed border-border bg-bg-hover/40 px-4 py-5">
          <Button
            type="button"
            variant="primary"
            onClick={() => openModal("DRIVE_LINK", { contractId })}
            className="h-10 w-full justify-center gap-2 whitespace-nowrap sm:w-auto sm:px-5"
          >
            <Plus className="h-4 w-4" />
            <span>Gắn link Google Drive</span>
          </Button>
        </div>
      )}

      {/* Linked folders */}
      {hasGalleries && (
        <div className="mt-4 space-y-2">
          {galleries.map((g) => {
            const { Icon, label } = getFolderMeta(g.folder_type, g.title);
            const isSyncing = syncMutation.isPending;
            const isEditing = editingId === g.id;
            const isSaving = updateUrlMutation.isPending;
            const isShared = g.status === "shared";
            const isMenuOpen = openMenuId === g.id;

            const openGallery = () => router.push(`/contracts/${contractId}/gallery?galleryId=${g.id}`);

            if (isEditing) {
              return (
                <div key={g.id} className="space-y-2 rounded-xl bg-bg-hover p-3">
                  <div className="flex items-center gap-2 text-body-sm font-medium text-text-primary">
                    <Icon className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate">{label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="url"
                      className="min-w-0 flex-1"
                      placeholder="Dán link Google Drive folder..."
                      value={editUrl}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditUrl(e.target.value)}
                      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                        if (e.key === "Enter") handleSaveEdit(g.id);
                        if (e.key === "Escape") handleCancelEdit();
                      }}
                      autoFocus
                    />
                    <Button
                      unstyled
                      type="button"
                      onClick={() => handleSaveEdit(g.id)}
                      disabled={isSaving}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-success hover:bg-bg-card"
                      title="Lưu"
                      aria-label="Lưu link"
                    >
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </Button>
                    <Button
                      unstyled
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={isSaving}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-bg-card"
                      title="Hủy"
                      aria-label="Hủy sửa"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            }

            const detailParts = [
              `${g.imageCount} ảnh`,
              g.selectedCount > 0 ? `${g.selectedCount} chọn` : null,
              (g.heartCount || 0) > 0 ? `${g.heartCount} thích` : null,
            ].filter(Boolean);

            return (
              <div
                key={g.id}
                onClick={openGallery}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openGallery();
                  }
                }}
                className="relative flex flex-col gap-2.5 rounded-xl border border-transparent bg-bg-hover/80 p-3 transition-colors hover:border-border hover:bg-bg-hover sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-3 sm:py-2.5"
              >
                {/* Left: icon + folder info */}
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-bg-card text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-body-sm font-semibold text-text-primary">{label}</div>
                    <div className="truncate text-caption text-text-muted">
                      <span className="hidden sm:inline">{detailParts.join(" · ")}</span>
                      <span className="sm:hidden">
                        {g.selectedCount > 0
                          ? `${g.selectedCount} đã chọn`
                          : isShared
                            ? "Đã gửi khách"
                            : "Chưa gửi khách"}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-border bg-bg-card px-2 py-0.5 text-xs font-semibold text-primary sm:hidden">
                    {g.imageCount} ảnh
                  </span>
                </div>

                {/* Right: Desktop 1-line actions + Mobile 2 touch buttons & overflow menu */}
                <div
                  className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5 sm:flex sm:shrink-0 sm:gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Mobile explicit gallery CTA (consistent across every folder) */}
                  <Button
                    unstyled
                    type="button"
                    onClick={openGallery}
                    className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-border bg-bg-card px-3 text-xs font-semibold text-text-primary transition-colors active:bg-bg-muted sm:hidden"
                  >
                    Xem gallery
                  </Button>

                  {/* Primary Share CTA */}
                  <Button
                    unstyled
                    type="button"
                    onClick={() => handleShare(g)}
                    className={
                      isShared
                        ? "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-success/25 bg-success/10 px-2.5 text-xs font-semibold text-success transition-colors hover:bg-success/15 sm:h-8"
                        : "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-bg-card px-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-primary/40 hover:text-primary sm:h-8"
                    }
                    title={isShared ? "Đã chia sẻ — bấm để xem link" : "Gửi link chọn ảnh cho khách"}
                  >
                    {isShared ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                    <span>{isShared ? "Đã gửi" : "Gửi khách"}</span>
                  </Button>

                  {/* Desktop quick open Drive */}
                  {g.drive_folder_url && (
                    <a
                      href={g.drive_folder_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hidden h-8 w-8 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-bg-card hover:text-text-primary sm:inline-flex"
                      title="Mở Google Drive"
                      aria-label="Mở Google Drive"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}

                  {/* Overflow menu (Sync, Edit link, Delete — plus Open Drive on mobile) */}
                  <div className="contents sm:relative sm:block" ref={isMenuOpen ? menuRef : undefined}>
                    <Button
                      unstyled
                      type="button"
                      onClick={() => setOpenMenuId(isMenuOpen ? null : g.id)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-bg-card text-text-secondary transition-colors hover:bg-bg-card hover:text-text-primary sm:h-8 sm:w-8 sm:border-0 sm:bg-transparent"
                      title="Thao tác khác"
                      aria-label="Thao tác khác"
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>

                    {isMenuOpen && (
                      <div
                        ref={popupRef}
                        role="menu"
                        className={`col-span-full rounded-xl border border-border bg-bg-card p-1 shadow-lg max-lg:scroll-mb-[calc(5rem+env(safe-area-inset-bottom))] sm:absolute sm:right-0 sm:z-30 sm:my-1.5 sm:w-44 ${openAbove ? "sm:bottom-full" : "sm:top-full"}`}
                      >
                        {g.drive_folder_url && (
                          <a
                            role="menuitem"
                            href={g.drive_folder_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpenMenuId(null)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-hover sm:hidden"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-text-muted" />
                            <span>Mở Google Drive</span>
                          </a>
                        )}
                        <Button
                          unstyled
                          role="menuitem"
                          type="button"
                          onClick={() => handleSync(g.id)}
                          disabled={isSyncing}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-hover disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 text-text-muted ${isSyncing ? "animate-spin" : ""}`} />
                          <span>Đồng bộ lại</span>
                        </Button>
                        <Button
                          unstyled
                          role="menuitem"
                          type="button"
                          onClick={() => handleStartEdit(g)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-hover"
                        >
                          <Pencil className="h-3.5 w-3.5 text-text-muted" />
                          <span>Sửa link Drive</span>
                        </Button>
                        <div className="my-1 h-px bg-border/60" />
                        <Button
                          unstyled
                          role="menuitem"
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setDeletingGallery(g);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-error hover:bg-error/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa thư mục</span>
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Retouch progress (shown only when customer has selected photos) */}
      {hasGalleries && progress.selectedCount > 0 && (
        <div className="mt-3.5 border-t border-border pt-3">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="text-caption text-text-muted whitespace-nowrap">Tiến độ sửa ảnh</span>
            <span className="text-caption font-semibold text-text-primary text-right">
              {progress.editedCount}/{progress.selectedCount} ({progress.progress}%)
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-muted">
            <div
              className={`h-full rounded-full transition-all duration-500 ${progress.progress >= 100 ? "bg-success" : "bg-primary"}`}
              style={{ width: `${Math.min(progress.progress, 100)}%` }}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deletingGallery)}
        onClose={() => setDeletingGallery(null)}
        onConfirm={handleConfirmDelete}
        title="Xóa thư mục ảnh"
        message={`Xóa thư mục "${deletingGallery ? getFolderMeta(deletingGallery.folder_type, deletingGallery.title).label : ""}"? Tất cả ảnh trong gallery này sẽ bị gỡ khỏi hợp đồng.`}
        confirmLabel="Xóa"
      />
    </section>
  );
}
