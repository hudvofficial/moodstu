"use client";

/**
 * 🔍 ReceiptFilters — Status tabs for receipt filtering
 * Clone pattern: inventory/inventory-filters.tsx
 */

import { TabsFilter } from "@/components/ui/tabs-filter";
import { TierSwitch } from "@/components/ui/tier-switch";
import type { ReceiptStats } from "@/app/actions/finance-operations-queries";

// ─── CONSTANTS ──────────────────────────────────────

const RECEIPT_TYPE_TABS = [
  { label: "Tất cả", value: "all" },
  { label: "Thu hợp đồng", value: "contract_payment" },
  { label: "Cọc hợp đồng", value: "contract_deposit" },
  { label: "Phát sinh", value: "contract_adjustment" },
  { label: "Bán vật tư", value: "sale_receipt" },
  { label: "Thu nợ bán thiệp", value: "inventory_credit_collection" },
  { label: "Thu khác", value: "other_income" },
];

// ─── COMPONENT ──────────────────────────────────────

interface ReceiptFiltersProps {
  activeType: string;
  onTypeChange: (type: string) => void;
  stats: ReceiptStats | null;
}

export function ReceiptFilters({ activeType, onTypeChange, stats }: ReceiptFiltersProps) {
  // Chỉ thêm count cho "Tất cả" tab
  const tabsWithCounts = RECEIPT_TYPE_TABS.map((tab) => {
    if (tab.value === "all") return { ...tab, count: stats?.totalReceipts };
    return tab;
  });

  return (
    <TierSwitch
      phone={
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto scrollbar-hide">
          <TabsFilter tabs={RECEIPT_TYPE_TABS} activeTab={activeType} onChange={onTypeChange} variant="pills" />
        </div>
      }
      desktop={<TabsFilter tabs={tabsWithCounts} activeTab={activeType} onChange={onTypeChange} />}
    />
  );
}
