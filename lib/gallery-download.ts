import { detectPlatform } from "@/lib/detect-platform";
import { toast } from "@/lib/toast-manager";
import { TOAST_MESSAGES } from "@/lib/toast-messages";

// ═══════════════════════════════════════════
// Gallery Download Utilities with Retry Logic
// Shared between admin and customer downloads
// ═══════════════════════════════════════════

export interface DownloadOptions {
  /**
   * Maximum number of retry attempts (default: 3)
   */
  maxRetries?: number;

  /**
   * Delay between retries in milliseconds (default: 1000)
   */
  retryDelay?: number;

  /**
   * Show toast notifications (default: true)
   */
  showToast?: boolean;

  /**
   * Custom error message for toast
   */
  errorMessage?: string;

  /**
   * Custom success message for toast
   */
  successMessage?: string;
}

type ImageDownloadOptions = DownloadOptions & { driveFileId?: string | null };

// Một lượt đang chạy cho mỗi ảnh trong tab, kể cả khi đóng/mở lại trình xem.
// Không chặn ảnh khác hoặc lần tải chủ động sau khi lượt trước kết thúc.
const pendingImages = new Map<string, Promise<boolean>>();

export function downloadSingleImage(
  accessToken: string,
  imageId: string,
  fileName?: string,
  options: ImageDownloadOptions = {}
): Promise<boolean> {
  const pending = pendingImages.get(imageId);
  if (pending) return pending;

  // Bắt đầu ngay trong cử chỉ chạm để Safari còn cho mở tab.
  const request = startImageDownload(accessToken, imageId, fileName, options)
    .finally(() => pendingImages.delete(imageId));
  pendingImages.set(imageId, request);
  return request;
}

class PhotoDownloadError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
  }
}

function httpError(status: number, reason?: unknown) {
  const retryable = status === 408 || status === 429 || (status >= 500 && status < 600);
  if (retryable) {
    return new PhotoDownloadError("Dịch vụ tải ảnh đang bận. Vui lòng thử lại sau.", true);
  }
  // Chỉ hiển thị lý do do API album cung cấp, không đưa nội dung lỗi từ máy chủ ảnh vào UI.
  const message = typeof reason === "string" && reason.trim()
    ? reason
    : `Không lấy được ảnh gốc (HTTP ${status}). Vui lòng liên hệ studio.`;
  return new PhotoDownloadError(message);
}

// Ảnh hiển thị và ảnh tải phải cùng trỏ đến bản không thu nhỏ của đúng tệp.
// Link chỉ xem có thể thiếu mã Drive riêng nhưng vẫn có URL ảnh gốc.
export function isOriginalPhotoUrl(url: unknown, driveFileId?: string | null): url is string {
  if (typeof url !== "string") return false;
  const match = /^https:\/\/[^?#]+\/d\/([\w-]+)=s0$/.exec(url);
  return !!match && (!driveFileId || match[1] === driveFileId);
}

async function getOriginalUrl(accessToken: string, imageId: string, driveFileId?: string | null) {
  const response = await fetch(`/api/gallery-download/${accessToken}/${imageId}`);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw httpError(response.status, data?.error);

  const url: unknown = data?.url;
  if (!isOriginalPhotoUrl(url, driveFileId)) {
    throw new PhotoDownloadError("Không xác định được ảnh gốc. Vui lòng mở lại album.");
  }
  return url;
}

async function getPhotoBlob(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw httpError(response.status);
  const blob = await response.blob();
  if (!blob.size || !blob.type.startsWith("image/")) {
    throw new PhotoDownloadError("Tệp nhận được không phải ảnh hợp lệ. Vui lòng liên hệ studio.");
  }
  return blob;
}

function savePhoto(blob: Blob, fileName?: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = fileName || "";
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function startImageDownload(
  accessToken: string,
  imageId: string,
  fileName: string | undefined,
  options: ImageDownloadOptions
): Promise<boolean> {
  const { maxRetries = 3, retryDelay = 1000, showToast = true, errorMessage, successMessage, driveFileId } = options;
  const platform = detectPlatform();
  if (platform === "ios-webview") {
    if (showToast) toast.info("Để lưu ảnh, chọn ⋯ → Mở bằng trình duyệt rồi thử lại.", { duration: 6000 });
    return false;
  }

  let tab: Window | null = null;
  if (platform === "ios-safari") {
    // Safari cần mở tab ngay khi chạm. Chỉ chuyển tới ảnh sau khi kiểm tra quyền.
    try {
      tab = window.open("", "_blank");
      if (tab) tab.opener = null;
    } catch {
      tab?.close();
      tab = null;
    }
    if (!tab) {
      if (showToast) toast.info("Trình duyệt chặn mở tab ảnh. Cho phép mở tab rồi thử lại.", { duration: 6000 });
      return false;
    }
  }

  const toastId = showToast ? toast.loading(TOAST_MESSAGES.GALLERY.DOWNLOAD_START) : undefined;
  try {
    let photo: string | Blob;
    // Chỉ thử lại bước nhận dữ liệu. Sau khi giao cho trình duyệt không được bấm tải lần hai.
    for (let attempt = 1; ; attempt++) {
      try {
        const url = await getOriginalUrl(accessToken, imageId, driveFileId);
        photo = tab ? url : await getPhotoBlob(url);
        break;
      } catch (error) {
        const failure = error instanceof TypeError
          ? new PhotoDownloadError("Không kết nối được máy chủ ảnh. Vui lòng kiểm tra mạng và thử lại.", true)
          : error;
        if (!(failure instanceof PhotoDownloadError) || !failure.retryable || attempt >= maxRetries) {
          throw failure;
        }
        if (toastId !== undefined) {
          toast.updateLoading(String(toastId), TOAST_MESSAGES.GALLERY.DOWNLOAD_RETRY(attempt + 1, maxRetries));
        }
        await new Promise(resolve => setTimeout(resolve, retryDelay * 2 ** (attempt - 1)));
      }
    }

    if (typeof photo === "string") {
      if (!tab || tab.closed) throw new PhotoDownloadError("Tab ảnh đã đóng. Vui lòng thử lại.");
      tab.location.href = photo;
      if (toastId !== undefined) toast.info("Nhấn giữ ảnh trong tab vừa mở để lưu vào Ảnh.", { id: toastId });
    } else {
      savePhoto(photo, fileName);
      if (toastId !== undefined) {
        toast.success(successMessage || TOAST_MESSAGES.GALLERY.DOWNLOAD_SUCCESS(fileName), { id: toastId });
      }
    }
    return true;
  } catch (error) {
    tab?.close();
    if (toastId !== undefined) {
      toast.error(errorMessage || TOAST_MESSAGES.GALLERY.DOWNLOAD_ERROR(fileName), {
        id: toastId,
        description: error instanceof PhotoDownloadError ? error.message : "Vui lòng thử lại.",
      });
    }
    return false;
  }
}

/**
 * Download multiple images as ZIP
 *
 * @param accessToken - Gallery access token or "admin"
 * @param imageIds - Array of image UUIDs (optional, downloads all selected if empty)
 * @param options - Download options
 * @returns Promise<boolean> - true if download succeeded
 */
export async function downloadBatchAsZip(
  accessToken: string,
  imageIds?: string[],
  options: DownloadOptions = {}
): Promise<boolean> {
  const {
    maxRetries = 2, // Fewer retries for batch (heavy operation)
    retryDelay = 2000,
    showToast = true,
    errorMessage,
    successMessage,
  } = options;

  const count = imageIds?.length || 0;
  const displayName = count > 0 ? `${count} ảnh` : "album";

  // Show loading toast
  let toastId: string | number | undefined;
  if (showToast) {
    const message = count > 0
      ? TOAST_MESSAGES.GALLERY.DOWNLOAD_BATCH_START(count)
      : TOAST_MESSAGES.GALLERY.DOWNLOAD_START;
    toastId = toast.loading(message);
  }

  // Build URL
  const baseUrl = `/api/gallery-download-batch/${accessToken}`;
  const url = imageIds && imageIds.length > 0
    ? `${baseUrl}?ids=${imageIds.join(",")}&client_zip=true`
    : `${baseUrl}?client_zip=true`;

  let lastError: Error | null = null;

  // Retry loop
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.images || !Array.isArray(data.images)) throw new Error("Invalid ZIP payload");

      const JSZip = (await import("jszip")).default;
      const { saveAs } = await import("file-saver");
      const zip = new JSZip();

      for (const img of data.images) {
        const imgRes = await fetch(img.url);
        if (imgRes.ok) {
          const blob = await imgRes.blob();
          zip.file(img.name, blob);
        }
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      saveAs(zipBlob, data.zipName || `${displayName}.zip`);

      // Assume success (no reliable way to detect native download completion)
      if (showToast && toastId) {
        const message = count > 0
          ? TOAST_MESSAGES.GALLERY.DOWNLOAD_BATCH_SUCCESS(count)
          : TOAST_MESSAGES.GALLERY.DOWNLOAD_SUCCESS();
        toast.success(
          successMessage || message,
          { id: toastId, duration: 5000 }
        );
      }
      return true;

    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Unknown error");

      // If not the last attempt, wait before retrying
      if (attempt < maxRetries - 1) {
        const delay = retryDelay * Math.pow(2, attempt);
        await new Promise(resolve => setTimeout(resolve, delay));

        if (showToast && toastId) {
          toast.updateLoading(String(toastId), TOAST_MESSAGES.GALLERY.DOWNLOAD_RETRY(attempt + 2, maxRetries));
        }
      }
    }
  }

  // All retries failed
  if (showToast && toastId) {
    const message = count > 0
      ? `Không thể tải ${count} ảnh. Vui lòng thử lại sau.`
      : TOAST_MESSAGES.GALLERY.DOWNLOAD_ERROR();
    toast.error(
      errorMessage || message,
      { id: toastId }
    );
  }

  return false;
}

/**
 * Download from arbitrary URL (for non-Drive images)
 *
 * @param url - Image URL
 * @param fileName - File name for download
 * @param options - Download options
 * @returns Promise<boolean> - true if download succeeded
 */
export async function downloadFromUrl(
  url: string,
  fileName: string,
  options: DownloadOptions = {}
): Promise<boolean> {
  const {
    maxRetries = 3,
    retryDelay = 1000,
    showToast = true,
  } = options;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      // Create temporary link element
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();

      // Cleanup
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
      }, 100);

      if (showToast) {
        toast.success(TOAST_MESSAGES.GALLERY.DOWNLOAD_SUCCESS(fileName));
      }

      return true;

    } catch (error) {
      console.error(`[downloadFromUrl] Attempt ${attempt + 1} failed:`, error);

      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, retryDelay * Math.pow(2, attempt)));
      }
    }
  }

  // All retries failed - try fallback to window.open
  try {
    window.open(url, "_blank", "noopener,noreferrer");
    if (showToast) {
      toast.info("Đã mở ảnh trong tab mới"); // Keep this - not a gallery download
    }
    return true;
  } catch {
    if (showToast) {
      toast.error(TOAST_MESSAGES.GALLERY.DOWNLOAD_ERROR(fileName));
    }
    return false;
  }
}
