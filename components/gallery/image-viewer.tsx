"use client";
import { usePhotoGestures } from "./use-photo-gestures";
import SelectionGuide, { GuideHelp, guideSeen } from "./selection-guide";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import useSWR from "swr";
import { ChevronLeft, ChevronRight, Download, Heart, X, CircleCheck, MessageSquare } from "lucide-react";
import type { GalleryImage } from "@/types/gallery";
import { MAX_NOTE_LENGTH } from "@/types/gallery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { detectPlatform } from "@/lib/detect-platform";
import { downloadSingleImage, isOriginalPhotoUrl } from "@/lib/gallery-download";
import { getComments, type GalleryComment } from "@/app/actions/gallery-reaction-actions";
import { getResponsiveThumbnailUrl } from "@/components/contracts/gallery/gallery-helpers";

// ═══════════════════════════════════════════
// ImageViewer — Full-screen gallery slider (Public)
// Cloned UI from Admin Gallery Lightbox
// ═══════════════════════════════════════════

interface ImageViewerProps {
  requiresPassword?:boolean; requestPassword?:()=>void; passwordOpen?:boolean;
  images: GalleryImage[];
  currentIndex: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  onToggleStar: (imageId: string) => void;
  onToggleReaction?: (imageId: string) => void;
  isReacted?: boolean;
  onSaveNote?: (imageId: string, note: string, authorName: string) => Promise<boolean>;
  accessUrl?: string;
  clientIdentifier?: string;
  mode?: "select" | "view";
  accessToken?: string;
  totalImagesCount?: number;
}

// Loader nền PHẢI dùng đúng chuỗi sizes của thẻ <img> thật, nếu không trình duyệt
// chọn candidate khác trong srcSet → tải 2 lần, gắn vào thẻ vẫn trắng.
const PREVIEW_SIZES = "(max-width: 768px) 100vw, 95vw";

function withThumbSize(url: string, size: number): string {
  if (/sz=s\d+/.test(url)) return url.replace(/sz=s\d+/, `sz=s${size}`);
  if (/=s\d+/.test(url)) return url.replace(/=s\d+/, `=s${size}`);
  // Nếu là url lh3 mà chưa có tham số size thì tự thêm
  if (url.includes('lh3.googleusercontent.com') && !url.includes('=s')) {
    return url + `=s${size}`;
  }
  return url;
}

// `full` = bản GỐC (=s0). Menu "Lưu ảnh" native của iOS lưu đúng số byte mà thẻ <img>
// đã tải, nên muốn nhấn-giữ ra ảnh gốc thì chính thẻ <img> phải đang giữ bản gốc.
type ViewerSources = { src: string; srcSet?: string; full: string; mismatched?: boolean };

function getPreviewUrls(image: GalleryImage | undefined): ViewerSources {
  if (!image) return { src: "", full: "" };
  // Ưu tiên dùng image_url (lh3) để tránh lỗi redirect chéo tên miền trên mobile Safari
  const base = image.image_url || image.thumbnail_url;
  if (!base) return { src: "", full: "" };

  const canResize = /sz=s\d+/.test(base) || /=s\d+/.test(base) || base.includes("lh3.googleusercontent.com");
  if (!canResize) return { src: base, full: "" };

  const mobile = withThumbSize(base, 1200);
  const desktop = withThumbSize(base, 2048);
  const original = withThumbSize(base, 0);
  const full = isOriginalPhotoUrl(original, image.drive_file_id) ? original : "";
  const mismatched = !full && isOriginalPhotoUrl(original);
  return { src: desktop, srcSet: `${mobile} 1200w, ${desktop} 2048w`, full, mismatched };
}

// Remount theo ảnh để một lần tải cũ không thể bật menu lưu cho ảnh vừa vuốt tới.
function ViewerPhoto({ sources, alt, placeholder, layer, pressed, showNotice }: {
  sources: ViewerSources;
  alt: string;
  placeholder: string;
  layer: React.RefObject<HTMLDivElement | null>;
  pressed: boolean;
  showNotice: boolean;
}) {
  const { src, srcSet, full } = sources;
  const [preview, setPreview] = useState<"loading" | "ready" | "failed">(
    src && src !== placeholder && src !== full ? "loading" : "failed",
  );
  const [original, setOriginal] = useState<"loading" | "ready" | "failed">("loading");
  const fullImage = useRef<HTMLImageElement>(null);
  const ready = original === "ready";
  // Bản xem nhẹ đi trước để không tranh băng thông với bản gốc. Vẫn thử bản
  // gốc nếu bản xem lỗi. Chính thẻ sẽ nhận nhấn giữ nạp và giải mã ảnh một lần.
  const loadFull = !!full && preview !== "loading" && original !== "failed";
  useEffect(() => {
    const node = fullImage.current;
    if (!node || !loadFull) return;
    let cancelled = false;
    node.onload = async () => {
      try {
        await node.decode();
      } catch {
        // Safari có thể từ chối decode() dù ảnh đã nạp đủ.
      }
      if (!cancelled) setOriginal(node.complete && node.naturalWidth > 0 ? "ready" : "failed");
    };
    node.onerror = () => { if (!cancelled) setOriginal("failed"); };
    node.src = full;
    return () => {
      cancelled = true;
      node.onload = null;
      node.onerror = null;
      node.removeAttribute("src");
    };
  }, [full, loadFull]);

  const frame = "max-h-[100dvh] w-[100vw] max-w-[100vw] object-contain md:h-[98dvh] md:max-h-[98dvh] md:w-auto md:max-w-[95vw]";
  const overlay = "absolute inset-0 h-full w-full object-contain";
  const feedback = `transition-transform duration-200 ${pressed ? "scale-[0.98]" : ""}`;
  const rounded = { borderRadius: "var(--radius-lg)" };
  const fallback = preview === "failed";
  const failed = original === "failed" || !full;

  return <>
    <div ref={layer} className="relative" data-photo-layer="">
      {/* Giữ ảnh lưới cho tới khi có bản xem. Không thay srcSet khi gốc về. */}
      {preview !== "ready" && !ready && placeholder && (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={alt} src={placeholder} className={`${frame} ${feedback}`} style={rounded} />
      )}
      {!fallback && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={alt} src={src} srcSet={srcSet} sizes={PREVIEW_SIZES} decoding="async"
          className={`${preview === "ready" ? frame : overlay} ${feedback}`}
          style={{ ...rounded, visibility: preview === "ready" ? "visible" : "hidden" }}
          onLoad={() => setPreview("ready")}
          onError={() => setPreview("failed")}
        />
      )}
      {loadFull && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={fullImage} alt={alt} decoding="async"
          className={`${fallback && ready ? frame : overlay} ${feedback}`}
          data-gallery-original={ready ? "" : undefined}
          style={{ ...rounded, visibility: ready ? "visible" : "hidden" }}
        />
      )}
    </div>

    {showNotice && !ready && (
      <div
        role={failed ? "alert" : "status"}
        className="pointer-events-none absolute bottom-20 left-1/2 z-30 w-max max-w-[90vw] -translate-x-1/2 rounded-xl px-3 py-2 text-center text-xs font-medium"
        style={{
          background: "var(--gallery-scrim)", color: "var(--gallery-chip)",
          marginBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {failed ? (
          <>
            <p>Đây là bản xem trước. {full ? "Chưa tải được ảnh gốc." : "Vui lòng mở lại album để kiểm tra ảnh gốc."}</p>
            {full && <Button unstyled type="button"
              className="pointer-events-auto mt-1 min-h-11 px-3 text-sm font-semibold underline underline-offset-4"
              onTouchStart={event => event.stopPropagation()}
              onClick={() => setOriginal("loading")}
            >
              Thử lại ảnh gốc
            </Button>}
          </>
        ) : "Đang tải ảnh gốc…"}
      </div>
    )}
  </>;
}

function getStoredClientName(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("mood_client_name")?.trim() || "";
}

export default function ImageViewer({
  requiresPassword=false,requestPassword,passwordOpen=false,
  images,
  currentIndex,
  onClose,
  onIndexChange,
  onToggleStar,
  onToggleReaction,
  isReacted = false,
  onSaveNote,
  accessUrl = "",
  clientIdentifier = "",
  mode = "select",
  accessToken = "admin",
  totalImagesCount,
}: ImageViewerProps) {
  const [longPressActive, setLongPressActive] = useState(false);

  // ── Note panel state ──────────────────────────────────────────────────────
  const failedNote = useRef<{id:string;text:string}|null>(null);
  const bar=useRef<HTMLDivElement>(null);
  const [guide,setGuide]=useState(false);
  const pendingNote=useRef(false);
  useEffect(()=>{
    if(passwordOpen || accessToken==="admin" || mode==="view")return;
    if(requiresPassword){ pendingNote.current=false;return }
    if(!clientIdentifier)return;
    const frame=requestAnimationFrame(()=>{
      if(!guideSeen(clientIdentifier))setGuide(true);
      else if(pendingNote.current){pendingNote.current=false;setNoteOpen(true)}
    });
    return ()=>cancelAnimationFrame(frame);
  },[clientIdentifier,accessToken,mode,requiresPassword,passwordOpen]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState<string>("");
  const [savingNote, setSavingNote] = useState(false);
  const [currentNote, setCurrentNote] = useState<string | null>(null);
  const [clientName, setClientName] = useState(getStoredClientName);
  const [nameInput, setNameInput] = useState(getStoredClientName);
  const [editingName, setEditingName] = useState(() => !getStoredClientName());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editingImageIdRef = useRef<string | null>(null);

  const currentIdx = currentIndex;
  const setCurrentIdx = onIndexChange;
  const img = images[currentIdx];
  const sources = useMemo(() => getPreviewUrls(img), [img]);
  const commentsKey = img?.id ? ["gallery-comments",img.id,accessUrl,accessToken,clientIdentifier] : null;
  const { data: comments = [], mutate: mutateComments } = useSWR<GalleryComment[]>(
    commentsKey,
    () => img ? getComments(img.id, accessUrl, accessToken, clientIdentifier) : Promise.resolve([]),
    { fallbackData: [] },
  );
  const ownComment = comments.find((comment) => comment.is_mine);
  const otherComments = comments.filter((comment) => !comment.is_mine);

  // Ảnh chờ = ĐÚNG url ô lưới đang dùng (=s600) → đã nằm trong cache trình duyệt nên vẽ
  // ngay (đo prod: load 0ms, transferSize 0). Trước đây thẻ <img> trống 0,3–2,3s vì bản
  // =s2048 phải tải mới hoàn toàn — khách thấy màn đen rồi ảnh mới bung ra.
  const placeholder = useMemo(
    () => (img ? getResponsiveThumbnailUrl(img.thumbnail_url, img.image_url, 600) : ""),
    [img],
  );

  // Decode capability from token if not admin
  let clientCapability = "select";
  if (accessToken && accessToken !== "admin") {
    try {
      const [bodyPart] = accessToken.split(".");
      const payload = JSON.parse(atob(bodyPart.replace(/-/g, "+").replace(/_/g, "/")));
      clientCapability = payload.capability || "select";
    } catch {}
  }

  // Khi URL xem trỏ sang tệp khác, cả nút tải lẫn nhấn giữ đều có thể lưu nhầm ảnh.
  const showDownloadButton = Boolean(
    img?.drive_file_id && !sources.mismatched && (accessToken === "admin" || clientCapability !== "view"),
  );

  useEffect(() => {
    const galleryScroll=window.scrollY;const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;window.scrollTo(0,galleryScroll);
    };
  }, []);

  // Preload prev/next images — Image() + srcset mirror y hệt thẻ thật để browser tự chọn
  // ĐÚNG candidate (mobile =s1200). Bản cũ dùng <link prefetch href==s2048> → mobile thẻ
  // thật xin =s1200: trượt cache, tải thừa, bấm next vẫn chờ (albumse prefetch kiểu này).
  useEffect(() => {
    const preload = (idx: number) => {
      const neighbor = images[idx];
      if (!neighbor) return null;
      const { src: nSrc, srcSet: nSrcSet } = getPreviewUrls(neighbor);
      if (!nSrc) return null;
      const loader = new window.Image();
      if (nSrcSet) {
        loader.sizes = PREVIEW_SIZES;
        loader.srcset = nSrcSet;
      }
      loader.src = nSrc;
      return loader;
    };

    const loaders = [preload(currentIdx - 1), preload(currentIdx + 1)].filter(Boolean) as HTMLImageElement[];
    return () => loaders.forEach((l) => { l.src = ""; l.srcset = ""; });
  }, [currentIdx, images]);

  const downloadPhoto = useCallback(() => {
    if (!showDownloadButton || !img) return;
    void downloadSingleImage(accessToken, img.id, img.file_name || "photo.jpg", {
      driveFileId: img.drive_file_id,
    });
  }, [showDownloadButton, img, accessToken]);

  const handleLongPress = useCallback(() => {
    if (!showDownloadButton || !img) return;
    // iOS dùng menu gốc trên chính ảnh đã nạp, không mở thêm lượt tải.
    const platform = detectPlatform();
    if (platform === "ios-safari" || platform === "ios-webview") return;
    // Visual feedback: scale 0.98 ngay, reset sau 300ms
    setLongPressActive(true);
    setTimeout(() => setLongPressActive(false), 300);
    // Haptic feedback (best-effort)
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(50);
      } catch {
        // ignore: vibration API có thể throw trên một số trình duyệt
      }
    }
    downloadPhoto();
  }, [showDownloadButton, img, downloadPhoto]);

  const {layer,hidden,zoomed,reset,handlers}=usePhotoGestures(img?.id,
    guide || noteOpen || !!passwordOpen, delta=>{
      const n=images.length;
      if(n<2)return;
      const next=currentIdx+delta;
      // Don't wrap a partial SWR page as if it were the entire album.
      if((totalImagesCount || n)>n && (next<0 || next>=n))return;
      setCurrentIdx((next+n)%n);
    },onClose,handleLongPress);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if(document.querySelector("dialog[open]"))return;
      if (e.key === "Escape") {
        if (noteOpen) {
          setNoteOpen(false);
        } else if (zoomed) {
          reset();
        } else {
          onClose();
        }
      }
      if (e.key === "ArrowLeft") setCurrentIdx(Math.max(0, currentIdx - 1));
      if (e.key === "ArrowRight") setCurrentIdx(Math.min(images.length - 1, currentIdx + 1));
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIdx, images.length, onClose, setCurrentIdx, noteOpen, zoomed, reset]);


  // ── Sync noteText khi user chuyển ảnh ─────────────────────────────────────
  useEffect(() => {
    if (!img) {
      setNoteText("");
      setCurrentNote(null);
      editingImageIdRef.current = null;
      return;
    }
    if (img.id !== editingImageIdRef.current) {
      const initialNote = ownComment?.content || "";
      setNoteText(initialNote);
      setCurrentNote(initialNote || null);
      editingImageIdRef.current = img.id;
    }
  }, [img, ownComment?.content]);

  useEffect(() => {
    if (!ownComment?.content || noteText || currentNote || failedNote.current?.id===img?.id) return;
    setNoteText(ownComment.content);
    setCurrentNote(ownComment.content);
  }, [currentNote, noteText, ownComment?.content, img?.id]);


  const savingRef = useRef(false);
  const saveNote = useCallback(async (editingId: string, nextNote: string) => {
    const authorName = (editingName ? nameInput : clientName).trim();
    if (!authorName) {
      toast.error("Nhập tên để Mood biết ai dặn nhé");
      return false;
    }

    if(savingRef.current) return false;
    savingRef.current=true;
    try {
    try { localStorage.setItem("mood_client_name", authorName); } catch { /* Private browsing */ }
    setClientName(authorName);
    setNameInput(authorName);
    setEditingName(false);

    const previousComments = comments;
    const trimmedNote = nextNote.trim();
    const optimisticComment: GalleryComment = {
      id: ownComment?.id || "optimistic-" + editingId,
      image_id: editingId,
      gallery_id: ownComment?.gallery_id || "",
      content: trimmedNote,
      author_name: authorName,
      is_mine: true,
      created_at: ownComment?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const optimisticComments = trimmedNote
      ? [...comments.filter((comment) => !comment.is_mine), optimisticComment]
      : comments.filter((comment) => !comment.is_mine);
    await mutateComments(optimisticComments, false);

    const saved = await onSaveNote?.(editingId, nextNote, authorName);
    if (!saved) {
      failedNote.current={id:editingId,text:nextNote};
      await mutateComments(previousComments, false);
      return false;
    }
    failedNote.current=null;
    await mutateComments();
    return true;
    } finally { savingRef.current=false; }
  }, [clientName, comments, editingName, mutateComments, nameInput, onSaveNote, ownComment]);

  // ── Auto-save note với debounce 800ms ─────────────────────────────────────
  useEffect(() => {
    if (!onSaveNote || !noteOpen || savingNote) return;
    const editingId = editingImageIdRef.current;
    if (!editingId) return;
    const initialNote = ownComment?.content || "";
    if (noteText === initialNote || (failedNote.current?.id===editingId && failedNote.current.text===noteText)) return;

    const timer = setTimeout(() => {
      if (!editingImageIdRef.current) return;
      setSavingNote(true);
      void saveNote(editingId, noteText)
        .then((saved) => {
          if (saved && editingImageIdRef.current === editingId) {
            setCurrentNote(noteText.trim() ? noteText : null);
            toast.success("Đã lưu ghi chú");
          }
        })
        .catch((error: unknown) => {
          console.error("[image-viewer] save note error:", error);
          toast.error("Không thể lưu ghi chú");
        })
        .finally(() => setSavingNote(false));
    }, 800);

    debounceTimerRef.current = timer;
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [noteText, onSaveNote, ownComment?.content, saveNote, noteOpen, savingNote]);

  // Cleanup final khi unmount: clear timer & reset editing ref
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      editingImageIdRef.current = null;
    };
  }, []);

  if (!img) return null;

  const handleDownload = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    downloadPhoto();
  };

  const isViewOnly = mode === "view";
  const noteIsActive = Boolean(currentNote?.trim());
  // Chip trắng nhỏ nổi trên ảnh (mẫu albumse) — nền trắng mờ + icon sẫm + bóng nhẹ,
  // thay kiểu chấm đen cũ vốn chỉ đọc được trên nền tối.
  const actionButtonStyle: React.CSSProperties = {
    width: 38,
    height: 38,
    borderRadius: "50%",
    background: "var(--gallery-chip)",
    color: "var(--gallery-ink)",
    boxShadow: "var(--gallery-shadow)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease",
    cursor: "pointer",
    border: "none",
  };

  const handleSaveNoteNow = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!onSaveNote || noteText === (ownComment?.content || "")) { setNoteOpen(false); return; }
    if (debounceTimerRef.current) { clearTimeout(debounceTimerRef.current); debounceTimerRef.current = null; }
    const editingId = editingImageIdRef.current ?? img.id;
    setSavingNote(true);
    void saveNote(editingId, noteText)
      .then((saved) => {
        if (!saved) return;
        if (editingImageIdRef.current === editingId) { setCurrentNote(noteText.trim() ? noteText : null); toast.success("Đã lưu ghi chú"); }
        setNoteOpen(false);
      })
      .catch((error: unknown) => { console.error("[image-viewer] save note error:", error); toast.error("Không thể lưu ghi chú"); })
      .finally(() => setSavingNote(false));
  };

  return (
    <div
      className="fixed inset-0 z-(--z-modal) flex items-center justify-center"
      // Đen đặc (không phải 0.9) — có lớp ambient blur rồi thì để trang sau xuyên 10%
      // chỉ làm nền đục + lộ chữ grid phía sau.
      style={{ background: "var(--gallery-canvas)", overflow: "hidden", touchAction: noteOpen || guide ? "auto" : "none" }}
      {...handlers}
      onClick={e=>{if((e.nativeEvent as PointerEvent).pointerType==="mouse")onClose()}}
      role="dialog"
      aria-modal="true"
    >
      {/* Nền ambient kiểu albumse: chính tấm ảnh (bản thumbnail) blur phủ toàn màn
          thay nền đen trần — dùng placeholder (=s600 đã có sẵn từ grid, không tốn request). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={`bg-${img.id}`}
        src={placeholder}
        alt=""
        aria-hidden
        draggable={false}
        // -z-10: absolute mặc định vẽ ĐÈ lên ảnh nét in-flow (paint order) → phải đẩy
        // xuống dưới ảnh, trên nền đen của root (root có stacking context riêng).
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
      />

      {/* Top bar */}
      <div
        hidden={hidden} className="absolute inset-x-0 top-0 z-20 bg-linear-to-b from-black/70 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="grid grid-cols-3 items-center px-4 py-3"
          style={{
            paddingTop: "calc(var(--space-base) + env(safe-area-inset-top))",
            paddingLeft: "calc(var(--space-base) + env(safe-area-inset-left))",
            paddingRight: "calc(var(--space-base) + env(safe-area-inset-right))",
          }}
        >
          {/* Left: đếm vị trí ảnh — dời từ bar đáy lên đây để bar đáy gọn (mẫu albumse) */}
          <div className="flex justify-start">
            <span className="text-caption font-medium text-white/90 bg-black/30 px-3 py-1 rounded-full whitespace-nowrap">
              {currentIdx + 1} / {totalImagesCount || images.length}
            </span>
          </div>

          {/* Center: File name */}
          <div className="flex justify-center min-w-0">
            <span className="text-sm font-medium text-white/90 truncate px-3 py-1 bg-black/30 rounded-full max-w-[200px] md:max-w-[400px]">
              {img.file_name || "Photo"}
            </span>
          </div>

          {/* Right: Close */}
          <div className="flex justify-end items-center">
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
      {!hidden && !zoomed && currentIdx > 0 && (
        <Button
          unstyled
          type="button"
          className="absolute z-20 inline-flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setCurrentIdx(Math.max(0, currentIdx - 1)); }}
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
      {!hidden && !zoomed && currentIdx < images.length - 1 && (
        <Button
          unstyled
          type="button"
          className="absolute z-20 inline-flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setCurrentIdx(Math.min(images.length - 1, currentIdx + 1)); }}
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

      {/* Wrapper relative shrink-wrap ảnh — mẫu albumse: ảnh phóng TỐI ĐA, hàng chip
          neo vào MÉP DƯỚI TRONG LÒNG ảnh (không neo viewport, không chừa dải đáy —
          bản chừa dải trước đó làm ảnh dọc trên phone kẹp giữa 2 dải đen, chip rơi
          ra ngoài ảnh: ngược mẫu, user bắt lỗi 09/08). */}
      <div className="relative" onClick={(e) => e.stopPropagation()}>
      <ViewerPhoto
        key={`${img.id}:${img.drive_file_id}:${img.image_url}:${img.thumbnail_url}`}
        sources={sources}
        alt={img.file_name || "Ảnh"}
        placeholder={placeholder}
        layer={layer}
        pressed={longPressActive}
        showNotice={!noteOpen && !guide && !passwordOpen}
      />

      {noteOpen && onSaveNote && !isViewOnly && (
        <div
          className="client-note absolute bottom-24 left-1/2 z-30 w-[min(320px,90vw)] -translate-x-1/2 max-h-[75dvh] overflow-auto rounded-lg bg-bg-card p-4 text-text-primary shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Ghi chú ảnh</h2>
            <Button variant="icon"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNoteOpen(false);
              }}
              className="min-h-11 min-w-11"
              aria-label="Đóng ghi chú"
              title="Đóng"
            >
              <X size={16} />
            </Button>
          </div>
          {editingName || !clientName ? (
            <Input
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value.slice(0, 50))}
              onClick={(event) => event.stopPropagation()}
              label="Tên của bạn"
              placeholder="Vd: Minh Anh"
              maxLength={50}
              autoFocus
              className="mb-3"
            />
          ) : (
            <p className="mb-3 text-tiny text-text-muted">Người gửi · {clientName} · <Button unstyled type="button" className="underline" onClick={() => setEditingName(true)}>Đổi tên</Button></p>
          )}
          <Textarea
            unstyled
            disabled={savingNote}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value.slice(0, MAX_NOTE_LENGTH))}
            onClick={(e) => e.stopPropagation()}
            placeholder="Nhập ghi chú…"
            maxLength={MAX_NOTE_LENGTH}
            rows={2} onInput={e=>{const el=e.currentTarget; el.style.height="auto"; el.style.height=Math.min(150,el.scrollHeight+2)+"px"}}
            className="w-full resize-none text-base"
            aria-label="Nội dung ghi chú"
          />
          {otherComments.length > 0 && (
            <div className="mt-3 space-y-1 rounded-md bg-bg-subtle p-2 text-body-sm text-text-secondary">
              {otherComments.map((comment) => (
                <p key={comment.id}><span className="font-medium">{comment.author_name || "Khách"}</span> — {comment.content}</p>
              ))}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between">
            <span
              className={`text-caption font-medium ${
                noteText.length >= MAX_NOTE_LENGTH ? "text-error" : "text-text-muted"
              }`}
            >
              {noteText.length}/{MAX_NOTE_LENGTH}
              {savingNote ? " · đang lưu..." : ""}
            </span>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNoteOpen(false);
              }}

            >
              Huỷ
            </Button>
            <Button variant="primary"
              type="button"
              disabled={savingNote}
              onClick={handleSaveNoteNow}

            >
              Lưu ghi chú
            </Button>
          </div>
        </div>
      )}

      {/* Hàng chip hành động — neo MÉP DƯỚI TRONG LÒNG ảnh (wrapper relative),
          chip trắng nhỏ nổi trên ảnh đúng mẫu albumse; không gradient, không text. */}
      <div
        hidden={hidden} className="absolute inset-x-0 z-20"
        style={{ bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={bar} className="flex items-center justify-center gap-2.5 [&>button]:relative [&>button]:shrink-0 [&>button]:after:absolute [&>button]:after:-inset-[3px] [&>button]:after:rounded-full">
            {!isViewOnly && (
              <>
                {/* CircleCheck — chọn ảnh (is_selected) */}
                <Button unstyled
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onToggleStar(img.id); }}
                  style={{
                    ...actionButtonStyle,
                    background: img.is_selected ? "var(--gallery-selected-tint)" : actionButtonStyle.background,
                    color: img.is_selected ? "var(--gallery-selected)" : actionButtonStyle.color,
                    boxShadow: img.is_selected ? "var(--gallery-selected-glow)" : undefined,
                  }}
                  aria-label={img.is_selected ? "Bỏ chọn ảnh" : "Chọn ảnh"}
                  title={img.is_selected ? "Bỏ chọn ảnh" : "Chọn ảnh"}
                >
                  {/* fill xanh + stroke trắng: tick ✓ trắng nổi trong chấm xanh (stroke mặc định ăn theo color xanh → tick tàng hình) */}
                  <CircleCheck size={20} fill={img.is_selected ? "var(--gallery-selected)" : "none"} stroke={img.is_selected ? "var(--color-text-inverse)" : "currentColor"} />
                </Button>

                {/* Heart — reaction độc lập (isReacted) */}
                <Button unstyled
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleReaction?.(img.id);
                  }}
                  style={{
                    ...actionButtonStyle,
                    background: isReacted ? "var(--gallery-heart-tint)" : actionButtonStyle.background,
                    color: isReacted ? "var(--gallery-heart)" : actionButtonStyle.color,
                    boxShadow: isReacted ? "var(--gallery-heart-glow)" : undefined,
                    opacity: onToggleReaction ? 1 : 0.4,
                    cursor: onToggleReaction ? "pointer" : "default",
                  }}
                  aria-label={isReacted ? "Bỏ yêu thích" : "Yêu thích"}
                  title={isReacted ? "Bỏ yêu thích" : "Yêu thích"}
                  aria-disabled={!onToggleReaction}
                >
                  <Heart size={20} fill={isReacted ? "currentColor" : "none"} />
                </Button>
              </>
            )}

            {!isViewOnly && (
              <Button unstyled
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if(requiresPassword){pendingNote.current=true;requestPassword?.();return}
                  if (onSaveNote) setNoteOpen(true);
                }}
                style={{
                  ...actionButtonStyle,
                  background: noteIsActive ? "var(--gallery-note-tint)" : actionButtonStyle.background,
                  color: noteIsActive ? "var(--gallery-note)" : actionButtonStyle.color,
                  cursor: onSaveNote ? "pointer" : "default",
                  opacity: onSaveNote ? 1 : 0.3,
                }}
                aria-label={noteIsActive ? "Sửa ghi chú" : "Thêm ghi chú"}
                title={noteIsActive ? "Sửa ghi chú" : "Thêm ghi chú"}
                aria-disabled={!onSaveNote}
              >
                <MessageSquare size={20} />
              </Button>
            )}
            {showDownloadButton && <Button unstyled
              type="button"
              onClick={showDownloadButton ? handleDownload : (e) => e.stopPropagation()}
              style={{
                ...actionButtonStyle,
                cursor: showDownloadButton ? "pointer" : "default",
                opacity: showDownloadButton ? 1 : 0.3,
              }}
              aria-label="Tải xuống"
              title="Tải xuống"
              aria-disabled={!showDownloadButton}
            >
              <Download size={20} />
            </Button>}
            {!isViewOnly && accessToken!=="admin" && <GuideHelp open={()=>setGuide(true)}/>}
            {guide && !isViewOnly && <SelectionGuide bar={bar} client={clientIdentifier} restricted={requiresPassword}
              onFinish={()=>{setGuide(false);if(pendingNote.current&&!requiresPassword){pendingNote.current=false;setNoteOpen(true)}}}/>}
        </div>
      </div>
      </div>{/* đóng wrapper relative của ảnh + chip */}
    </div>
  );
}
