"use client";

import type { MouseEvent } from "react";
import { usePhotoGestures } from "@/components/gallery/use-photo-gestures";
import { useRef, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Heart, Star, X, Image as ImageIcon, Loader2, MoreHorizontal, MessageSquare } from "lucide-react";
import type { GalleryImage } from "@/types/gallery";
import type { GalleryCommentSummary } from "@/app/actions/gallery-composite-actions";
import { downloadSingleFile } from "@/components/gallery/download-manager";
import { Button } from "@/components/ui/button";
import { setGalleryCoverImage } from "@/app/actions/gallery-admin-actions";
import { toast } from "sonner";
import { formatDate } from "@/lib/utils";
import { getResponsiveThumbnailUrl } from "./gallery-helpers";

// ═══════════════════════════════════════════
// GalleryLightbox — Fullscreen image viewer
// ═══════════════════════════════════════════

interface GalleryLightboxProps {
  images: GalleryImage[];
  initialIdx: number;
  onClose: () => void;
  galleryId?: string | null;
  coverImageId?: string | null;
  onSetCoverSuccess?: (imageId: string) => void;
  commentsPerImage?: Record<string, GalleryCommentSummary[]>;
}

// Loader nền PHẢI dùng đúng chuỗi sizes của thẻ <img> thật, nếu không trình duyệt
// chọn candidate khác trong srcSet → tải 2 lần, gắn vào thẻ vẫn trắng.
const PREVIEW_SIZES = "(max-width: 768px) 100vw, 95vw";

function withThumbSize(url: string, size: number): string {
  if (/sz=s\d+/.test(url)) return url.replace(/sz=s\d+/, `sz=s${size}`);
  if (/=s\d+/.test(url)) return url.replace(/=s\d+/, `=s${size}`);
  return url;
}

// `full` = bản GỐC (=s0). Ảnh hiển thị chỉ =s2048; chuột-phải "Lưu ảnh" / nhấn giữ
// sẽ lưu đúng số byte thẻ <img> đang giữ, nên muốn lưu ra gốc thì phải nạp nền =s0
// rồi thay vào <img> (xem useEffect bên dưới). Nút Tải riêng đã dùng =s0 sẵn.
function getPreviewUrls(image: GalleryImage | undefined): { src: string; srcSet?: string; full: string } {
  if (!image) return { src: "", full: "" };
  if (!image.thumbnail_url) return { src: image.image_url, full: image.image_url };

  const base = image.thumbnail_url;
  const canResize = /sz=s\d+/.test(base) || /=s\d+/.test(base);
  if (!canResize) return { src: base, full: base };

  const mobile = withThumbSize(base, 1200);
  const desktop = withThumbSize(base, 2048);
  return { src: desktop, srcSet: `${mobile} 1200w, ${desktop} 2048w`, full: withThumbSize(base, 0) };
}

async function downloadUrl(url: string, fileName: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    if (!res.ok) return false;

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
    return true;
  } catch {
    return false;
  }
}

export default function GalleryLightbox({ images, initialIdx, onClose, galleryId, coverImageId, onSetCoverSuccess, commentsPerImage = {} }: GalleryLightboxProps) {
  const [currentIdx, setCurrentIdx] = useState(initialIdx);
  const menu = useRef<HTMLDetailsElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  function flashZoom(ratio: number) {
    const node = indicator.current;
    if (!node) return;
    node.textContent = Math.max(1, Math.round(ratio * 100)) + "%";
    node.hidden = false;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { node.hidden = true }, 800);
  }
  const retain=useRef(0);
  const [locked,lock]=useState(false);
  const [notes,showNotes]=useState(true);
  const [isSettingCover, setIsSettingCover] = useState(false);

  // Sync index when the initial index prop changes. Adjust state during render
  // instead of in an effect to avoid a cascading render.
  const [prevInitialIdx, setPrevInitialIdx] = useState(initialIdx);
  if (initialIdx !== prevInitialIdx) {
    setPrevInitialIdx(initialIdx);
    setCurrentIdx(initialIdx);
  }

  // Clamp index if the images list changes while lightbox is open. Adjust state
  // during render instead of in an effect to avoid a cascading render.
  const [prevImagesLength, setPrevImagesLength] = useState(images.length);
  if (images.length !== prevImagesLength) {
    setPrevImagesLength(images.length);
    setCurrentIdx((idx) => Math.min(Math.max(idx, 0), Math.max(images.length - 1, 0)));
  }

  const img = images[currentIdx];

  const { src, srcSet, full } = useMemo(() => getPreviewUrls(img), [img]);
  const imageComments = img ? commentsPerImage[img.id] || [] : [];

  // Ảnh chờ = ĐÚNG url ô lưới đang dùng (=s600) → đã nằm trong cache trình duyệt nên vẽ
  // ngay (đo prod: load 0ms, transferSize 0). Trước đây thẻ <img> trống 0,3–2,3s vì bản
  // =s2048 phải tải mới hoàn toàn — đó là cái "chớp" user thấy khi mở ảnh.
  const placeholder = useMemo(
    () => img ? getResponsiveThumbnailUrl(img.thumbnail_url, img.image_url, 600) : "",
    [img],
  );

  // Nạp nền bản xem rồi mới gắn vào thẻ — đổi src trực tiếp sẽ có khoảnh khắc thẻ rỗng.
  const [previewState, setPreviewState] = useState<{ key: string; ok: boolean } | null>(null);
  const previewReady = Boolean(src) && previewState?.key === src && previewState.ok;

  useEffect(() => {
    if (!src || src === placeholder) return;
    let cancelled = false;
    const loader = new window.Image();
    if (srcSet) {
      loader.sizes = PREVIEW_SIZES;
      loader.srcset = srcSet;
    }
    loader.onload = () => { if (!cancelled) setPreviewState({ key: src, ok: true }); };
    loader.onerror = () => { if (!cancelled) setPreviewState({ key: src, ok: false }); };
    loader.src = src;
    return () => { cancelled = true; loader.onload = null; loader.onerror = null; };
  }, [src, srcSet, placeholder]);

  // Nạp nền bản gốc (=s0) rồi thay vào <img>, để chuột-phải "Lưu ảnh"/nhấn giữ ra bản gốc.
  // HOÃN tới khi bản xem đã hiện: đo prod cho thấy bản gốc 19,4 MB chạy SONG SONG với bản
  // 450 KB ngay từ đầu và giành băng thông của nó. State gắn KHÓA theo url gốc thay vì
  // reset trong effect — tránh setState đồng bộ trong effect (react-hooks/set-state-in-effect).
  const [fullState, setFullState] = useState<{ key: string; ok: boolean } | null>(null);
  const needsUpgrade = Boolean(full && full !== src);
  const displaySrc = needsUpgrade && fullState?.key === full && fullState.ok
    ? full
    : previewReady ? src : placeholder;

  useEffect(() => {
    if (!full || full === src) return;
    if (!previewReady) return;
    let cancelled = false;
    const loader = new window.Image();
    loader.onload = () => { if (!cancelled) setFullState({ key: full, ok: true }); };
    loader.onerror = () => { if (!cancelled) setFullState({ key: full, ok: false }); };
    loader.src = full;
    return () => { cancelled = true; loader.onload = null; loader.onerror = null; };
  }, [full, src, previewReady]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Preload prev/next images for smoother navigation (avoid loading full-size originals)
  useEffect(() => {
    const preload = (idx: number) => {
      const next = images[idx];
      if (!next) return null;
      const { src: nextSrc } = getPreviewUrls(next);
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.as = "image";
      link.href = nextSrc;
      document.head.appendChild(link);
      return link;
    };

    const links = [preload(currentIdx - 1), preload(currentIdx + 1)].filter(Boolean) as HTMLLinkElement[];
    return () => links.forEach((l) => l.remove());
  }, [currentIdx, images]);

  const {layer,handlers,desktop,pixel,zoomed,reset}=usePhotoGestures(img?.id,false,
    delta=>setCurrentIdx(i=>Math.max(0,Math.min(images.length-1,i+delta))),onClose,()=>{},flashZoom);
  useEffect(() => {
    const panel = menu.current;
    const badge = indicator.current;
    function dismiss(event: Event) {
      if (panel?.open && !panel.contains(event.target as Node)) panel.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.clearTimeout(timer.current);
      if (badge) badge.hidden = true;
      if (panel) panel.open = false;
    };
  }, [img?.id]);
  useEffect(()=>{
    const node=layer.current;
    const stop=(event:WheelEvent)=>{if(!event.ctrlKey)event.preventDefault()};
    node?.addEventListener("wheel",stop,{passive:false});
    return ()=>node?.removeEventListener("wheel",stop);
  },[layer]);
  // Keyboard shortcuts (desktop): Esc close, ←/→ navigate
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
        return;
      }
      if (e.key === "Escape") {if(zoomed){retain.current=0;reset()}else onClose()}
      if (e.key === "ArrowLeft") setCurrentIdx((idx) => Math.max(0, idx - 1));
      if (e.key === "ArrowRight") setCurrentIdx((idx) => Math.min(images.length - 1, idx + 1));
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [images.length, onClose,zoomed,reset]);

  if (!img) return null;

  const downloadFileName = img.file_name || "photo";
  const handleDownload = async (e: MouseEvent) => {
    e.stopPropagation();

    if (img.drive_file_id) {
      const ok = await downloadSingleFile("admin", img.id, downloadFileName);
      if (!ok) {
        // Fallback: direct Google Drive CDN (bypass Vercel bandwidth)
        window.open(`https://lh3.googleusercontent.com/d/${img.drive_file_id}=s0`, "_blank", "noopener,noreferrer");
      }
      return;
    }

    const ok = await downloadUrl(img.image_url, downloadFileName);
    if (!ok) window.open(img.image_url, "_blank", "noopener,noreferrer");
  };

  const isCover = img.id === coverImageId;

  const handleSetCover = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!galleryId || isCover) return;
    setIsSettingCover(true);
    try {
      const res = await setGalleryCoverImage(galleryId, img.id);
      if (res.success) {
        toast.success("Đã đặt làm ảnh bìa");
        onSetCoverSuccess?.(img.id);
      } else {
        toast.error(res.error || "Không thể đặt ảnh bìa");
      }
    } catch {
      toast.error("Lỗi khi đặt ảnh bìa");
    } finally {
      setIsSettingCover(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-(--z-modal) flex items-center justify-center"
      style={{ background: "var(--gallery-lightbox)" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {/* Top bar */}
      <div
        className="absolute inset-x-0 top-0 z-30 bg-linear-to-b from-black/70 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="grid grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[1fr_minmax(0,auto)_1fr] items-center px-4 py-3"
          style={{
            paddingTop: "calc(var(--space-base) + env(safe-area-inset-top))",
            paddingLeft: "calc(var(--space-base) + env(safe-area-inset-left))",
            paddingRight: "calc(var(--space-base) + env(safe-area-inset-right))",
          }}
        >
          {/* Left: Trống */}
          <div className="hidden xl:flex justify-start"></div>

          {/* Center: File name */}
          <div className="flex justify-start xl:justify-center min-w-0">
            <span title={img.file_name||undefined} className="text-sm font-medium text-white/90 truncate px-3 py-1 bg-black/30 rounded-full max-w-full md:max-w-[400px]">
              {img.file_name || "Photo"}
            </span>
          </div>

          {/* Right: Actions */}
          <div className="flex justify-end items-center gap-1">
            {img.is_starred && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 bg-white/10 text-white/90 text-caption font-semibold"
                style={{ borderRadius: "var(--radius-md)" }}
                title="Ảnh đề xuất"
              >
                <Star size={14} className="fill-warning text-warning" />
                Đề xuất
              </span>
            )}
            {img.is_selected && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 bg-white/10 text-white/90 text-caption font-semibold"
                style={{ borderRadius: "var(--radius-md)" }}
                title="Khách chọn"
              >
                <Heart size={14} className="fill-error text-error" />
                Khách chọn
              </span>
            )}
            {galleryId && (
              <Button
                unstyled
                type="button"
                onClick={handleSetCover}
                disabled={isSettingCover || isCover}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-caption font-semibold transition-all"
                style={{
                  borderRadius: "var(--radius-md)",
                  background: isCover ? "var(--gallery-control-active)" : "var(--gallery-control)",
                  color: isCover ? "white" : "var(--gallery-label)",
                  cursor: isCover ? "default" : "pointer",
                }}
                aria-label="Đặt ảnh bìa"
              >
                {isSettingCover ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ImageIcon size={14} className={isCover ? "text-white" : ""} />
                )}
                {isCover ? "Ảnh bìa hiện tại" : "Đặt làm ảnh bìa"}
              </Button>
            )}
            {!!imageComments.length && (
              <Button unstyled aria-label="Ghi chú" title="Ghi chú" aria-pressed={notes}
                className="grid size-11 place-items-center rounded-full text-white aria-pressed:bg-white/15"
                onClick={() => showNotes(!notes)}><MessageSquare size={17} /></Button>
            )}
            <details ref={menu} className="relative text-white">
              <summary aria-label="Tùy chọn thu phóng" title="Tùy chọn thu phóng"
                className="grid size-11 cursor-pointer list-none place-items-center rounded-full hover:bg-white/15 [&::-webkit-details-marker]:hidden">
                <MoreHorizontal size={19} />
              </summary>
              <div className="absolute right-0 top-full mt-1 max-h-[calc(100dvh-5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-48 overflow-y-auto overscroll-contain rounded-xl bg-elevated p-1 text-sm text-text-primary shadow-xl">
                {[0, 1, 2].map(n => (
                  <Button unstyled key={n} className="block min-h-11 w-full rounded-lg px-3 text-left hover:bg-black/5"
                    onClick={() => {
                      retain.current = n;
                      pixel(n);
                      if (!n && indicator.current) indicator.current.hidden = true;
                      if (menu.current) {
                        menu.current.open = false;
                        menu.current.querySelector("summary")?.focus();
                      }
                    }}>{n ? n * 100 + "%" : "Vừa màn hình"}</Button>
                ))}
                <Button unstyled className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 aria-pressed:bg-primary/10"
                  aria-pressed={locked} onClick={() => lock(!locked)}>
                  Giữ tỷ lệ khi đổi ảnh {locked && <span aria-hidden>✓</span>}
                </Button>
              </div>
            </details>
            <Button
              unstyled
              type="button"
              onClick={(e) => { e.stopPropagation(); onClose(); }}
              className="inline-flex items-center justify-center"
              style={{
                width: "var(--icon-container-sm)",
                height: "var(--icon-container-sm)",
                borderRadius: "var(--radius-md)",
                background: "var(--gallery-control)",
                color: "var(--gallery-label)",
              }}
              aria-label="Đóng"
              title="Đóng"
            >
              <X size={18} />
            </Button>
          </div>
        </div>
      </div>

      {/* Navigation arrows */}
      {currentIdx > 0 && (
        <Button
          unstyled
          type="button"
          className="absolute z-20 inline-flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setCurrentIdx((idx) => Math.max(0, idx - 1)); }}
          aria-label="Ảnh trước"
          title="Ảnh trước"
          style={{
            top: "50%",
            transform: "translateY(-50%)",
            left: "calc(var(--space-base) + env(safe-area-inset-left))",
            width: "var(--icon-container-sm)",
            height: "var(--icon-container-sm)",
            borderRadius: "var(--radius-md)",
            background: "var(--gallery-control)",
            color: "var(--gallery-label)",
          }}
        >
          <ChevronLeft size={22} />
        </Button>
      )}
      {currentIdx < images.length - 1 && (
        <Button
          unstyled
          type="button"
          className="absolute z-20 inline-flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setCurrentIdx((idx) => Math.min(images.length - 1, idx + 1)); }}
          aria-label="Ảnh tiếp theo"
          title="Ảnh tiếp theo"
          style={{
            top: "50%",
            transform: "translateY(-50%)",
            right: "calc(var(--space-base) + env(safe-area-inset-right))",
            width: "var(--icon-container-sm)",
            height: "var(--icon-container-sm)",
            borderRadius: "var(--radius-md)",
            background: "var(--gallery-control)",
            color: "var(--gallery-label)",
          }}
        >
          <ChevronRight size={22} />
        </Button>
      )}

      <span ref={indicator} hidden className="pointer-events-none absolute bottom-[20%] left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs tabular-nums text-white" />
      <div className="absolute inset-0 touch-none overflow-hidden overscroll-none" {...handlers} {...desktop}
        onTouchMove={e=>{if(e.touches.length>1)retain.current=0;handlers.onTouchMove(e)}} onWheel={e=>{retain.current=0;desktop.onWheel(e)}}>
      <div ref={layer} className="h-full w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={img.id}
        src={displaySrc}
        srcSet={displaySrc === src ? srcSet : undefined}
        sizes={displaySrc === src ? PREVIEW_SIZES : undefined}
        alt={img.file_name || "Photo"}
        className="size-full select-none object-contain"
        style={{ borderRadius: "var(--radius-lg)" }}
        decoding="async"
        onClick={(e) => e.stopPropagation()}
        draggable={false}
        onLoad={()=>{if(retain.current&&(locked||zoomed))pixel(retain.current)}}
      />
      </div></div>

      {notes && imageComments.length > 0 && (
        <div
          className="absolute max-h-[35dvh] overflow-auto bottom-20 left-1/2 md:left-auto md:right-5 md:translate-x-0 z-20 w-[min(420px,90vw)] -translate-x-1/2 rounded-lg bg-elevated/95 p-3 text-text-primary shadow-xl backdrop-blur"
          onClick={(event) => event.stopPropagation()}
        >
          <h2 className="mb-2 text-sm font-semibold">Ghi chú của khách</h2>
          <div className="space-y-2">
            {imageComments.map((comment, index) => (
              <div key={comment.updated_at + index} className="text-body-sm">
                <p><span className="font-medium">{comment.author_name}</span> — {comment.content}</p>
                <p className="mt-0.5 text-tiny text-text-muted">{formatDate(comment.updated_at)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom bar */}
      <div
        className="absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/70 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between gap-3 px-4 pt-3"
          style={{
            paddingBottom: "calc(var(--space-base) + env(safe-area-inset-bottom))",
            paddingLeft: "calc(var(--space-base) + env(safe-area-inset-left))",
            paddingRight: "calc(var(--space-base) + env(safe-area-inset-right))",
          }}
        >
          <div className="flex items-center">
            <span className="text-caption font-medium text-white/90 bg-black/40 px-3 py-1.5 rounded-full">
              {currentIdx + 1} / {images.length}
            </span>
          </div>
          <Button
            unstyled
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-3 py-2"
            style={{
              borderRadius: "var(--radius-md)",
              background: "var(--gallery-control)",
              color: "var(--gallery-label)",
            }}
            aria-label="Tải xuống"
            title="Tải xuống"
          >
            <Download size={16} />
            <span className="text-caption font-semibold">Tải xuống</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
