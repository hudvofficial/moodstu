"use client";
import { Button } from "@/components/ui/button";

import { useState } from "react";
import { CircleCheck, Download, Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { detectPlatform } from "@/lib/detect-platform";

// ═══════════════════════════════════════════
// SelectionSummary — Fixed bottom bar + batch download
// "Đã chọn X/Y ảnh" + "Tải X ảnh"
// ═══════════════════════════════════════════

interface SelectedImage {
  id: string;
  drive_file_id: string | null;
  file_name: string | null;
}

interface BatchImage {
  url: string;
  name: string;
}

interface SelectionSummaryProps {
  review?: () => void;
  locked?: boolean;
  busy?: boolean;
  selectedCount: number;
  totalCount: number | null;
  selectedImages?: SelectedImage[];
  accessToken?: string;
  /** Số ảnh đã chọn CÓ ghi chú — tính từ bảng gallery_comments ở trang cha.
   *  KHÔNG đếm từ cột client_note (đã ngừng ghi từ d45ea00 → ghi chú mới không bao giờ được đếm). */
  notedCount?: number;
}

export default function SelectionSummary({
  selectedCount,
  totalCount,
  selectedImages = [],
  accessToken = "admin",
  notedCount = 0,
  review, locked, busy,
}: SelectionSummaryProps) {
  const [downloading, setDownloading] = useState(false);

  if (selectedCount === 0 && !locked && !review) return null;

  const downloadableImages = selectedImages.filter((i) => i.drive_file_id);

  // Download logic — native download
  const handleBatchDownload = async () => {
    if (downloadableImages.length === 0) return;

    const platform = detectPlatform();
    const isIOS = platform === "ios-safari" || platform === "ios-webview";
    const isMobile = platform !== "desktop";

    // MOBILE + nhiều ảnh: KHÔNG zip. JSZip nạp ảnh gốc (15,5MB/ảnh) vào RAM →
    // 50 ảnh ~1,5GB → Safari giết tab. Chuẩn ngành (Pixieset): khuyên dùng máy tính.
    if (isMobile && downloadableImages.length > 1) {
      toast.info(
        `Điện thoại chỉ tải được từng ảnh. Mở album trên máy tính để tải cả ${downloadableImages.length} ảnh, hoặc mở từng ảnh rồi nhấn giữ để lưu.`,
        { duration: 7000 },
      );
      return;
    }

    if (downloadableImages.length > 50) {
      toast.error(`Vui lòng tải tối đa 50 ảnh mỗi lần. Bạn đang chọn ${downloadableImages.length} ảnh.`);
      return;
    }

    setDownloading(true);

    if (downloadableImages.length > 1) {
      // ─── Batch ZIP download (giữ nguyên JSZip) ────────────────────────
      const progressToastId = toast.loading(
        `Đang tải 0/${downloadableImages.length} ảnh...`,
      );
      try {
        const ids = downloadableImages.map((i) => i.id).join(",");
        const response = await fetch(`/api/gallery-download-batch/${accessToken}?ids=${ids}&client_zip=true`);
        if (!response.ok) {
          const errData = await response.json().catch(() => null);
          throw new Error(errData?.error || "Lỗi khi lấy thông tin tải ảnh");
        }

        const data: { zipName: string; images: BatchImage[] } = await response.json();
        const { zipName, images } = data;

        const JSZip = (await import("jszip")).default;
        const { saveAs } = await import("file-saver");

        const zip = new JSZip();
        const total = images.length;
        let completed = 0;

        // Tải ảnh theo batch nhỏ để tránh lag trình duyệt
        const batchSize = 5;
        for (let i = 0; i < images.length; i += batchSize) {
          const batch = images.slice(i, i + batchSize);
          await Promise.all(batch.map(async (img: BatchImage) => {
            try {
              const imgRes = await fetch(img.url);
              if (imgRes.ok) {
                const blob = await imgRes.blob();
                zip.file(img.name, blob);
              }
            } catch (err) {
              console.error("[selection-download] Failed to download image:", img.name, err);
            } finally {
              completed += 1;
              toast.loading(`Đang tải ${completed}/${total} ảnh...`, { id: progressToastId });
            }
          }));
        }

        const zipBlob = await zip.generateAsync({ type: "blob" });
        saveAs(zipBlob, zipName);
        toast.success(`Đã tải xong ${total} ảnh`, { id: progressToastId });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Đã xảy ra lỗi khi tải ảnh. Vui lòng thử lại.";
        console.error("[selection-download] Error:", err);
        toast.error(message, { id: progressToastId });
      } finally {
        setDownloading(false);
      }
    } else {
      // ─── Single file download ─────────────────────────────────────────
      const img = downloadableImages[0];
      const url = `/api/gallery-download/${accessToken}/${img.id}`;
      const fileName = img.file_name || "photo.jpg";

      if (isIOS) {
        // PHẢI mở tab TRƯỚC khi await: iOS Safari huỷ user-gesture sau await → popup bị chặn.
        // Giống image-viewer.tsx:326. KHÔNG đảo thứ tự 2 dòng này.
        const tab = window.open("", "_blank");
        const toastId = toast.loading("Đang chuẩn bị ảnh...");
        try {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const data = await response.json();
          if (!data.url) throw new Error("No direct URL returned");
          if (!tab) throw new Error("Popup bị chặn");
          tab.location.href = data.url;
          toast.info('Nhấn giữ ảnh → chọn "Lưu hình ảnh"', {
            id: toastId,
            duration: 5000,
          });
        } catch (error) {
          console.error("[selection-download][ios] Error:", error);
          tab?.close();
          toast.error("Không chuẩn bị được ảnh tải xuống. Vui lòng thử lại.", { id: toastId });
        } finally {
          setDownloading(false);
        }
        return;
      }

      // Non-iOS: dùng blob download để tránh popup bị chặn
      const toastId = toast.loading(`Đang tải ${fileName}...`);
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();
        if (!data.url) throw new Error("No direct URL returned");

        const directResponse = await fetch(data.url);
        if (!directResponse.ok) throw new Error(`Drive HTTP ${directResponse.status}`);

        const blob = await directResponse.blob();
        const objectUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
        toast.success(`Đã tải ${fileName}`, { id: toastId });
      } catch (error) {
        console.error("[selection-download] Error:", error);
        try {
          const response = await fetch(url);
          const data = await response.json();
          if (data.url) window.open(data.url, "_blank", "noopener,noreferrer");
        } catch {}
        toast.error("Không thể tải ảnh. Vui lòng thử lại.", { id: toastId });
      } finally {
        setDownloading(false);
      }
    }
  };

  return (
    <div
      className="client-bar" data-empty={!!review && !selectedCount && !locked} data-full={!!totalCount && selectedCount>=totalCount}
    >
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="client-meter" style={{"--progress":(locked?1:selectedCount/(totalCount||1))*360+"deg"} as React.CSSProperties}><CircleCheck size={17}/></span>
          <div>
            <p className="text-sm font-semibold text-text-primary">Đã chọn {selectedCount}{totalCount ? "/"+totalCount : ""} ảnh</p>
            {review && <p className="text-xs text-text-secondary">{locked ? "Đã gửi studio" : busy ? "Đang lưu…" : "Đã lưu nháp"}</p>}
          </div>
          {notedCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              <MessageSquare size={12} />
              {notedCount}
            </span>
          )}
        </div>

        {review && <Button disabled={busy || (!locked && !selectedCount)} onClick={review} className="px-3">
          {locked ? "Biên nhận" : busy ? "Đang lưu…" : "Xem lại"}
        </Button>}
        {/* Batch download button */}
        {downloadableImages.length > 0 && (
          <Button
            onClick={handleBatchDownload}
            disabled={downloading}
            variant="secondary" className="px-2"
          >
            {downloading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            <span>{downloading ? "Đang tải..." : `Tải ${downloadableImages.length} ảnh`}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
