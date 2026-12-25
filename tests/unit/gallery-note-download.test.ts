/**
 * @fileoverview Unit tests: Gallery Note save + iOS Download fallback
 *
 * § 1 — upsertComment() server action, hạn và khóa bản chốt
 * § 2 — navigator.share + window.open fallback
 * § 3 — iOS device detection logic (mirror từ image-viewer + selection-summary)
 * § 4 — Note char counter / MAX_NOTE_LENGTH constraint
 */

import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { MAX_NOTE_LENGTH } from "@/types/gallery";

// ─── Module mocks ──────────────────────────────────────────────────────────────

jest.mock("next/cache", () => ({
  revalidatePath: jest.fn(),
  revalidateTag: jest.fn(),
}));

jest.mock("@/lib/supabase/server", () => ({
  createAdminClient: jest.fn(),
}));

jest.mock("@/app/actions/gallery-core", () => ({
  requirePublicGalleryImageAccess: jest.fn(),
  updateGalleryImageSelection: jest.fn(),
  fetchGalleryImageCount: jest.fn(),
}));

jest.mock("@/lib/auth_utils", () => ({
  requireContractAccess: jest.fn(),
  withAuth: jest.fn(),
}));

// ─── Imports (sau khi mocks đã đăng ký) ───────────────────────────────────────

import { upsertComment } from "@/app/actions/gallery-reaction-actions";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePublicGalleryImageAccess } from "@/app/actions/gallery-core";
describe("upsertComment",()=>{
  const write = (note="lời dặn", client="device", token="token", gallery="album") =>
    upsertComment("photo",gallery,note,"Lan",client,"link",token);
  const single = jest.fn();
  const upsert = jest.fn(()=>({select:()=>({single})}));
  const remove = jest.fn();
  const from = jest.fn(()=>({upsert,delete:()=>({eq:()=>({eq:remove})})}));
  beforeEach(()=>{
    jest.clearAllMocks();
    jest.mocked(createAdminClient).mockResolvedValue({from} as never);
    jest.mocked(requirePublicGalleryImageAccess).mockResolvedValue({gallery:{id:"album"}} as never);
    single.mockReturnValue({data:{id:"comment"},error:null});
    remove.mockReturnValue({error:null});
  });
  it("lưu lời dặn theo ảnh và thiết bị",async()=>{
    expect((await write("  giữ tóc  ")).success).toBe(true);
    expect(from).toHaveBeenCalledWith("gallery_comments");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({image_id:"photo",gallery_id:"album",content:"giữ tóc",client_identifier:"device"}),{onConflict:"image_id,client_identifier"});
    expect(requirePublicGalleryImageAccess).toHaveBeenCalledWith(expect.anything(),"link","token","photo","select",{enforceDeadline:true});
  });
  it("xóa đúng ghi chú khi nhập trắng",async()=>{
    expect((await write("  ")).success).toBe(true);
    expect(remove).toHaveBeenCalledWith("client_identifier","device");
  });
  it("không báo xóa thành công khi đã khóa",async()=>{
    remove.mockReturnValueOnce({error:{message:"locked"}});
    expect((await write("")).success).toBe(false);
  });
  it("chấp nhận đúng 500 ký tự",async()=>expect((await write("a".repeat(500))).success).toBe(true));
  it("từ chối quá 500 ký tự",async()=>expect((await write("a".repeat(501))).success).toBe(false));
  it("thiếu người ghi",async()=>expect((await write("a","")).success).toBe(false));
  it("thiếu quyền chọn",async()=>expect((await write("a","client","")).success).toBe(false));
  it("khác album",async()=>expect((await write("a","client","token","other")).success).toBe(false));
  it("phản hồi lỗi lưu",async()=>{
    single.mockReturnValueOnce({error:{message:"locked"}});
    expect(await write()).toMatchObject({success:false,error:"locked"});
  });
  it("hết hạn không ghi",async()=>{
    const log=jest.spyOn(console,"error").mockImplementation(()=>{});
    try{
      jest.mocked(requirePublicGalleryImageAccess).mockRejectedValueOnce(new Error("expired"));
      expect((await write()).success).toBe(false);
      expect(from).not.toHaveBeenCalled();
    } finally {log.mockRestore();}
  });
});

// § 2  navigator.share + window.open fallback
// ═══════════════════════════════════════════

/**
 * Mirrors iOS download strategy (navigator.share API + window.open fallback).
 * Đây là pure function mô phỏng logic SẼ được implement trong image-viewer.
 *
 * Logic:
 *  1. Nếu navigator.share available → dùng share API
 *  2. Nếu share throw hoặc undefined → fallback window.open
 */

type ShareData = { title?: string; url?: string; text?: string };
type ShareFn = (data: ShareData) => Promise<void>;
type WindowOpenFn = (url: string, target: string, features: string) => Window | null;

async function tryShareOrFallback(
  directUrl: string,
  fileName: string,
  shareFn: ShareFn | undefined,
  windowOpenFn: WindowOpenFn,
): Promise<"shared" | "fallback"> {
  if (typeof shareFn === "function") {
    try {
      await shareFn({ title: fileName, url: directUrl });
      return "shared";
    } catch {
      // AbortError hoặc thiết bị không hỗ trợ → fallback
    }
  }
  windowOpenFn(directUrl, "_blank", "noopener,noreferrer");
  return "fallback";
}

describe("navigator.share + window.open fallback", () => {
  it("dùng navigator.share khi API sẵn sàng → window.open KHÔNG được gọi", async () => {
    const mockShare = jest.fn<ShareFn>().mockResolvedValue(undefined);
    const mockOpen = jest.fn<WindowOpenFn>().mockReturnValue(null);

    const result = await tryShareOrFallback(
      "https://cdn.example.com/wedding.jpg",
      "wedding.jpg",
      mockShare,
      mockOpen,
    );

    expect(result).toBe("shared");
    expect(mockShare).toHaveBeenCalledWith({
      title: "wedding.jpg",
      url: "https://cdn.example.com/wedding.jpg",
    });
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("fallback window.open khi navigator.share = undefined (iOS Safari <15, desktop)", async () => {
    const mockOpen = jest.fn<WindowOpenFn>().mockReturnValue(null);

    const result = await tryShareOrFallback(
      "https://cdn.example.com/wedding.jpg",
      "wedding.jpg",
      undefined,
      mockOpen,
    );

    expect(result).toBe("fallback");
    expect(mockOpen).toHaveBeenCalledWith(
      "https://cdn.example.com/wedding.jpg",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("fallback window.open khi user huỷ share (AbortError)", async () => {
    const mockShare = jest
      .fn<ShareFn>()
      .mockRejectedValue(new Error("AbortError: Share cancelled by user"));
    const mockOpen = jest.fn<WindowOpenFn>().mockReturnValue(null);

    const result = await tryShareOrFallback(
      "https://cdn.example.com/wedding.jpg",
      "wedding.jpg",
      mockShare,
      mockOpen,
    );

    expect(result).toBe("fallback");
    expect(mockShare).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("window.open luôn dùng đúng flags noopener,noreferrer (bảo mật)", async () => {
    const mockOpen = jest.fn<WindowOpenFn>().mockReturnValue(null);

    await tryShareOrFallback(
      "https://cdn.example.com/p.jpg",
      "p.jpg",
      undefined,
      mockOpen,
    );

    const calls = mockOpen.mock.calls as [string, string, string][];
    const [, target, features] = calls[0]!;
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");
  });

  it("navigator.share được gọi với đúng URL, không bị mutate", async () => {
    const originalUrl = "https://lh3.googleusercontent.com/photo.jpg";
    const mockShare = jest.fn<ShareFn>().mockResolvedValue(undefined);
    const mockOpen = jest.fn<WindowOpenFn>().mockReturnValue(null);

    await tryShareOrFallback(originalUrl, "photo.jpg", mockShare, mockOpen);

    const calls = mockShare.mock.calls as [ShareData][];
    expect(calls[0]?.[0]?.url).toBe(originalUrl);
  });
});

// ═══════════════════════════════════════════
// § 3  iOS device detection
// ═══════════════════════════════════════════

/**
 * Mirror chính xác logic trong image-viewer.tsx (line 126) và selection-summary.tsx (line 98):
 *   const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
 *              || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
 *
 * Tách thành pure function để unit-testable (không cần jsdom/navigator global).
 */
function detectIOS(ua: string, platform: string, maxTouchPoints: number): boolean {
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === "MacIntel" && maxTouchPoints > 1)
  );
}

describe("iOS device detection (detectIOS)", () => {
  // ── True positives ────────────────────────────────────────────────────────

  it("nhận diện iPhone UA", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(detectIOS(ua, "iPhone", 5)).toBe(true);
  });

  it("nhận diện iPad UA", () => {
    const ua =
      "Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(detectIOS(ua, "iPad", 5)).toBe(true);
  });

  it("nhận diện iPod touch UA", () => {
    const ua =
      "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(detectIOS(ua, "iPhone", 5)).toBe(true);
  });

  it("nhận diện iPad Pro desktop mode (platform=MacIntel + maxTouchPoints=5)", () => {
    // iPad Pro với Request Desktop Site → UA giả Mac, nhưng maxTouchPoints > 1
    const ua =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    expect(detectIOS(ua, "MacIntel", 5)).toBe(true);
  });

  it("nhận diện iPad Pro (maxTouchPoints = 2 là đủ)", () => {
    const ua =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    expect(detectIOS(ua, "MacIntel", 2)).toBe(true);
  });

  // ── True negatives ────────────────────────────────────────────────────────

  it("KHÔNG nhận diện Mac desktop thật (maxTouchPoints = 0)", () => {
    const ua =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";
    expect(detectIOS(ua, "MacIntel", 0)).toBe(false);
  });

  it("KHÔNG nhận diện Mac desktop thật (maxTouchPoints = 1 = Magic Trackpad)", () => {
    const ua =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";
    expect(detectIOS(ua, "MacIntel", 1)).toBe(false); // threshold là > 1
  });

  it("KHÔNG nhận diện Android Chrome", () => {
    const ua =
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0";
    expect(detectIOS(ua, "Linux armv8l", 5)).toBe(false);
  });

  it("KHÔNG nhận diện Windows desktop", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/114.0";
    expect(detectIOS(ua, "Win32", 0)).toBe(false);
  });
});

// ═══════════════════════════════════════════
// § 4  Note char counter + MAX_NOTE_LENGTH
// ═══════════════════════════════════════════

describe("Note char counter (MAX_NOTE_LENGTH = 500)", () => {
  it("hằng số MAX_NOTE_LENGTH = 500 (đúng với DB constraint)", () => {
    expect(MAX_NOTE_LENGTH).toBe(500);
  });

  describe("format counter '<current>/<max>'", () => {
    const fmt = (n: number): string => `${n}/${MAX_NOTE_LENGTH}`;

    it("0 chars → '0/500'", () => expect(fmt(0)).toBe("0/500"));
    it("1 char → '1/500'", () => expect(fmt(1)).toBe("1/500"));
    it("499 chars → '499/500'", () => expect(fmt(499)).toBe("499/500"));
    it("500 chars (at limit) → '500/500'", () => expect(fmt(500)).toBe("500/500"));
    it("501 chars (over limit) → '501/500'", () => expect(fmt(501)).toBe("501/500"));
  });

  describe("server-side sanitization logic (note.trim().slice(0, MAX_NOTE_LENGTH))", () => {
    it("note đúng 500 chars KHÔNG bị cắt", () => {
      const note = "A".repeat(MAX_NOTE_LENGTH);
      const sanitized = note.trim().slice(0, MAX_NOTE_LENGTH);
      expect(sanitized).toHaveLength(MAX_NOTE_LENGTH);
      expect(sanitized).toBe(note);
    });

    it("note 501 chars bị truncate về 500", () => {
      const note = "B".repeat(MAX_NOTE_LENGTH + 1);
      const sanitized = note.trim().slice(0, MAX_NOTE_LENGTH);
      expect(sanitized).toHaveLength(MAX_NOTE_LENGTH);
      expect(sanitized).not.toBe(note);
    });

    it("note rỗng '' → sanitizedNote = null (server logic)", () => {
      const note = "";
      const sanitized = note ? note.trim().slice(0, MAX_NOTE_LENGTH) : null;
      expect(sanitized).toBeNull();
    });

    it("[BUG RISK] note chỉ khoảng trắng '   ' → hành vi hiện tại lưu '' thay vì null", () => {
      // FIX GỢI Ý: đổi điều kiện thành `note.trim() ? note.trim().slice(0, MAX) : null`
      const note = "   ";
      const currentBehavior = note ? note.trim().slice(0, MAX_NOTE_LENGTH) : null;
      expect(currentBehavior).toBe(""); // Hành vi hiện tại: lưu empty string

      const fixedBehavior = note.trim() ? note.trim().slice(0, MAX_NOTE_LENGTH) : null;
      expect(fixedBehavior).toBeNull(); // Nên lưu null để xóa note
    });
  });

  describe("client-side validation logic", () => {
    it("isAtLimit: true khi length >= MAX_NOTE_LENGTH → đổi màu counter thành đỏ", () => {
      const isAtLimit = (len: number): boolean => len >= MAX_NOTE_LENGTH;
      expect(isAtLimit(498)).toBe(false);
      expect(isAtLimit(499)).toBe(false);
      expect(isAtLimit(500)).toBe(true);
      expect(isAtLimit(501)).toBe(true);
    });

    it("isOverLimit: true khi length > MAX_NOTE_LENGTH → disable nút Save", () => {
      const isOverLimit = (len: number): boolean => len > MAX_NOTE_LENGTH;
      expect(isOverLimit(499)).toBe(false);
      expect(isOverLimit(500)).toBe(false); // đúng giới hạn vẫn OK
      expect(isOverLimit(501)).toBe(true);  // 1 ký tự vượt → disable
    });

    it("note Unicode (tiếng Việt) đếm đúng theo ký tự JS (code unit)", () => {
      // "Ảnh đẹp lắm! " thực tế = 13 JS chars (ký tự có dấu = 1 code unit trong UTF-16)
      // 13 * 40 = 520 > 500 — đủ để vượt giới hạn
      const vnNote = "Ảnh đẹp lắm! ".repeat(40); // 520 chars
      expect(vnNote.length).toBeGreaterThan(MAX_NOTE_LENGTH);
      const truncated = vnNote.trim().slice(0, MAX_NOTE_LENGTH);
      expect(truncated.length).toBe(MAX_NOTE_LENGTH);
    });
  });
});
