/**
 * 📦 Addon History Types (V2)
 *
 * Tracks previously used addons for autocomplete + price suggestions.
 * Table: addon_history (created in Phase 00 migration)
 */

// ─── ADDON CATEGORY (match DB addon_category_enum) ───────
export type AddonCategory =
  | "in_an"
  | "makeup"
  | "trang_phuc"
  | "phu_kien"
  | "them_gio"
  | "khac";

export const ADDON_CATEGORY_OPTIONS: { value: AddonCategory; label: string }[] = [
  { value: "in_an", label: "In ảnh / Album" },
  { value: "makeup", label: "Makeup" },
  { value: "trang_phuc", label: "Trang phục" },
  { value: "phu_kien", label: "Phụ kiện" },
  { value: "them_gio", label: "Thêm giờ" },
  { value: "khac", label: "Khác" },
];

export const ADDON_CATEGORY_LABELS: Record<AddonCategory, string> = {
  in_an: "In ảnh",
  makeup: "Makeup",
  trang_phuc: "Trang phục",
  phu_kien: "Phụ kiện",
  them_gio: "Thêm giờ",
  khac: "Phát sinh",
};

// ─── DATA MODEL ──────────────────────────────────────────

/** Addon history record from `addon_history` table */
export interface AddonHistory {
  id: string;
  addon_name: string;
  addon_category: AddonCategory | null;
  last_price: number;
  usage_count: number;
  last_used_at: string;
  created_at: string;
  updated_at: string;
}

/** Search result for addon autocomplete */
export interface AddonSuggestion {
  addon_name: string;
  addon_category: AddonCategory | null;
  last_price: number;
  usage_count: number;
}
