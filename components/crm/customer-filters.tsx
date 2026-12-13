"use client";

import { SOURCE_MAP, TAG_PRESETS } from "@/types/crm";
import { Filter } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useTransition } from "react";
import { SelectPill } from "@/components/ui/select/SelectPill";
import { Button } from "@/components/ui/button";

// ═══════════════════════════════════════════
// CustomerFilters — Gold Standard (No inline search)
// Search is handled by Global Header — matching Printing pattern
// ═══════════════════════════════════════════

export default function CustomerFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const updateFilters = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
      // ⭐ Reset về page 1 khi filter thay đổi.
      // Tránh hiển thị sai toán học kiểu "41–50 của 5" khi filter mới
      // có ít kết quả hơn nhưng URL vẫn giữ ?page=5.
      // Áp dụng cho MỌI filter (search, source, tags) — search
      // được handle ở Global Header nhưng dùng cùng pattern.
      params.delete("page");
      startTransition(() => {
        router.push(`?${params.toString()}`);
      });
    },
    [router, searchParams, startTransition]
  );

  const activeSource = searchParams.get("source") || "all";
  const activeTags = searchParams.get("tags") || "all";

  const sourceOptions = useMemo(() => {
    const opts = [{ value: "all", label: "Tất cả nguồn" }];
    Object.entries(SOURCE_MAP).forEach(([key, val]) => {
      opts.push({ value: key, label: val.label });
    });
    return opts;
  }, []);

  const tagOptions = useMemo(() => {
    const opts = [{ value: "all", label: "Tất cả Tags" }];
    TAG_PRESETS.forEach((tag) => {
      opts.push({ value: tag.label, label: tag.label });
    });
    return opts;
  }, []);

  const hasActiveFilters = activeSource !== "all" || activeTags !== "all";

  const clearAllFilters = () => {
    startTransition(() => {
      router.push("?");
    });
  };

  return (
    <div className="flex flex-nowrap items-center gap-2 overflow-x-auto scrollbar-hide py-1 md:justify-end md:overflow-visible md:py-0">
      <SelectPill
        options={sourceOptions}
        value={activeSource}
        onChange={(val) => updateFilters("source", val === "all" ? null : val)}
        placeholder="Nguồn"
        defaultValue="all"
      />
      <SelectPill
        options={tagOptions}
        value={activeTags}
        onChange={(val) => updateFilters("tags", val === "all" ? null : val)}
        placeholder="Tags"
        defaultValue="all"
      />
      {hasActiveFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={clearAllFilters}
          className="h-8 px-2.5 text-xs text-destructive hover:bg-destructive/10 shrink-0 md:h-9 md:px-3 md:text-sm md:text-inherit md:hover:text-destructive gap-1.5"
        >
          <Filter className="hidden w-3.5 h-3.5 md:block" />
          <span className="md:hidden">Xóa</span>
          <span className="hidden md:inline">Xoá lọc</span>
        </Button>
      )}
    </div>
  );
}
