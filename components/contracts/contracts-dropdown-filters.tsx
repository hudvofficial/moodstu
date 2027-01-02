"use client";

import { SlidersHorizontal } from "lucide-react";
import { SelectPill } from "@/components/ui/select/SelectPill";
import { Button } from "@/components/ui/button";
import { SERVICE_TYPE_MAP } from "@/types/contract-constants";

export const TIME_OPTIONS = [
  { value: "all", label: "Tất cả thời gian" },
  { value: "this_month", label: "Tháng này" },
  { value: "last_month", label: "Tháng trước" },
  { value: "this_year", label: "Năm nay" },
];

const SERVICE_OPTIONS = [
  { value: "all", label: "Dịch vụ" },
  ...Object.entries(SERVICE_TYPE_MAP).map(([value, { label }]) => ({
    value,
    label,
  })),
];

const SORT_OPTIONS = [
  { value: "newest", label: "Mới nhất" },
  { value: "oldest", label: "Cũ nhất" },
  { value: "amount_desc", label: "Giá cao" },
  { value: "amount_asc", label: "Giá thấp" },
];

interface ContractsDropdownFiltersProps {
  service: string;
  sort: string;
  onServiceChange: (value: string) => void;
  onSortChange: (value: string) => void;
  onToggleAdvanced: () => void;
  isAdvancedOpen: boolean;
}

export function ContractsDropdownFilters({
  service,
  sort,
  onServiceChange,
  onSortChange,
  onToggleAdvanced,
  isAdvancedOpen,
}: ContractsDropdownFiltersProps) {
  return (
    <div className="ct-dropdowns">
      <SelectPill
        options={SERVICE_OPTIONS}
        value={service}
        onChange={onServiceChange}
        placeholder="Dịch vụ"
        defaultValue="all"
      />

      <SelectPill
        options={SORT_OPTIONS}
        value={sort}
        onChange={onSortChange}
        placeholder="Mới nhất"
        defaultValue="newest"
      />

      <Button
        unstyled
        onClick={onToggleAdvanced}
        aria-expanded={isAdvancedOpen}
        className="ct-advanced"
      >
        <SlidersHorizontal className="w-4 h-4" />
        Bộ lọc
      </Button>
    </div>
  );
}
