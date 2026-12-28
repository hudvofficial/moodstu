import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { downloadSingleImage, isOriginalPhotoUrl } from "@/lib/gallery-download";
import { detectPlatform } from "@/lib/detect-platform";
import { toast } from "@/lib/toast-manager";

jest.mock("@/lib/detect-platform", () => ({ detectPlatform: jest.fn() }));
jest.mock("@/lib/toast-manager", () => ({
  toast: {
    loading: jest.fn(() => 17),
    updateLoading: jest.fn(),
    error: jest.fn(),
    success: jest.fn(),
    info: jest.fn(),
  },
}));

const url = "https://photos.invalid/d/file-a=s0";
const lookup = (status: number, data: object) => new Response(JSON.stringify(data), { status });
const fetchStub = jest.fn<typeof fetch>();
const originalFetch = globalThis.fetch;
const run = (id = "photo-a") =>
  downloadSingleImage("fake-token", id, "synthetic.jpg", { retryDelay: 0, driveFileId: "file-a" });

beforeEach(() => {
  jest.clearAllMocks();
  fetchStub.mockReset();
  globalThis.fetch = fetchStub;
  jest.mocked(detectPlatform).mockReturnValue("android");
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("Tải ảnh từ link khách", () => {
  it("gộp chỉ lượt trùng đang chạy và nhả khóa khi kết thúc lỗi", async () => {
    fetchStub.mockImplementation(async () => lookup(403, { error: "Chưa mở tải" }));
    const pending = run();
    const samePhoto = run();
    const otherPhoto = run("photo-b");
    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(fetchStub.mock.calls.map(([path]) => path)).toEqual([
      "/api/gallery-download/fake-token/photo-a",
      "/api/gallery-download/fake-token/photo-b",
    ]);
    await expect(Promise.all([pending, samePhoto, otherPhoto])).resolves.toEqual([false, false, false]);
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(3);
    expect(toast.loading).toHaveBeenCalledTimes(3);
    expect(toast.error).toHaveBeenCalledTimes(3);
  });

  it.each([400, 401, 402, 403, 404, 410])("dừng khi API trả %i và giữ nguyên lý do", async status => {
    const reason = "Album chưa cho phép tải ảnh";
    fetchStub.mockResolvedValueOnce(lookup(status, { error: reason }));
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(expect.any(String), { id: 17, description: reason });
    expect(toast.updateLoading).not.toHaveBeenCalled();
  });

  it.each([408, 429, 500, 502, 503, 504])("thử lại %i trên cùng thông báo, dừng ở 402", async status => {
    fetchStub.mockResolvedValueOnce(lookup(status, {}))
      .mockResolvedValueOnce(lookup(402, { error: "Chưa thanh toán" }));
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(toast.loading).toHaveBeenCalledTimes(1);
    expect(toast.updateLoading).toHaveBeenCalledWith("17", expect.any(String));
    expect(toast.error).toHaveBeenCalledWith(expect.any(String), { id: 17, description: "Chưa thanh toán" });
  });

  it("không chuyển tiếp nội dung lỗi của máy chủ tệp", async () => {
    fetchStub.mockResolvedValueOnce(lookup(200, { url }))
      .mockResolvedValueOnce(lookup(403, { error: "Nội dung bên ngoài" }));
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledWith(expect.any(String), {
      id: 17, description: expect.stringMatching(/HTTP 403/),
    });
  });

  it.each([
    "https://photos.invalid/d/file-a=s1200",
    "https://photos.invalid/d/file-b=s0",
    "https://photos.invalid/d/file-a=s0?size=600",
    "http://photos.invalid/d/file-a=s0",
    "https://photos.invalid/thumbnail?id=file-a&sz=s0",
    "",
    null,
  ])("không dùng URL không xác định được bản gốc %s", async candidate => {
    fetchStub.mockResolvedValueOnce(lookup(200, { url: candidate }));
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("chỉ xem vẫn nhận diện được ảnh gốc khi thiếu mã tệp riêng", () => {
    expect(isOriginalPhotoUrl(url, null)).toBe(true);
    expect(isOriginalPhotoUrl(url, "file-a")).toBe(true);
    expect(isOriginalPhotoUrl(url, "file-b")).toBe(false);
    expect(isOriginalPhotoUrl(url.replace("=s0", "=s600"), null)).toBe(false);
  });

  it("WebView iOS chỉ hiện chỉ dẫn, không tải nền", async () => {
    jest.mocked(detectPlatform).mockReturnValue("ios-webview");
    await expect(run()).resolves.toBe(false);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(toast.loading).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledTimes(1);
  });
});
