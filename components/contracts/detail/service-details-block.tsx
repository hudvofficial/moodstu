"use client";

import { useState } from "react";
import { List, Package, Plus, Printer, Shirt, Trash2, Wrench } from "lucide-react";
import { formatCurrency, formatVnd } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { THead, TBody, TH, TD, TR } from "@/components/ui/table";
import type { ContractItem, ItemType } from "@/types/contract";
import { getItemTypeLabel } from "@/types/contract-constants";
import { ADDON_CATEGORY_LABELS, type AddonCategory } from "@/types/addon-history";
import { deleteContractAddonItem } from "@/app/actions/contract-addon-actions";
import {
  invalidateContractAfterWrite,
  invalidateFinanceAfterWrite,
} from "@/lib/cache-invalidation";
import { toastManager as toast } from "@/lib/toast-utils";
import { getDiscountPercent } from "./payment-schedule";

interface Props {
  desktop?: boolean;
  items: ContractItem[];
  totalAmount: number;
  discountAmount: number;
  contractId?: string;
  isCancelled?: boolean;
  printOrderCodeById?: Record<string, string>;
  onAddAddon?: () => void;
  onAddonDeleted?: () => void;
}

const ITEM_TYPE_VARIANT: Record<ItemType, "info" | "warning" | "accent" | "error"> = {
  dich_vu: "info",
  san_pham: "warning",
  trang_phuc: "accent",
  phat_sinh: "error",
};

function getItemIcon(type: ItemType, addonCategory?: string | null) {
  if (addonCategory === "in_an") return <Printer size={16} />;
  switch (type) {
    case "dich_vu":
      return <Wrench size={16} />;
    case "san_pham":
      return <Package size={16} />;
    case "trang_phuc":
      return <Shirt size={16} />;
    case "phat_sinh":
      return <Wrench size={16} />;
    default:
      return <Package size={16} />;
  }
}

function getItemBadgeLabel(item: ContractItem): string {
  if (item.is_addon && item.addon_category) {
    const label = ADDON_CATEGORY_LABELS[item.addon_category as AddonCategory];
    if (label) return `PS · ${label}`;
  }
  return getItemTypeLabel(item.type);
}

export default function ServiceDetailsBlock({
  desktop = false,
  items,
  totalAmount,
  discountAmount,
  contractId,
  isCancelled = false,
  printOrderCodeById,
  onAddAddon,
  onAddonDeleted,
}: Props) {
  const [deletingItem, setDeletingItem] = useState<ContractItem | null>(null);
  const subtotal = items.reduce((sum, i) => sum + i.total_amount, 0);
  const addonTotal = items
    .filter((i) => i.is_addon)
    .reduce((sum, i) => sum + i.total_amount, 0);
  const canDeleteAddon = Boolean(contractId && !isCancelled);

  const handleConfirmDelete = async () => {
    if (!deletingItem || !contractId) return;
    const res = await deleteContractAddonItem(deletingItem.id, contractId);
    if (res.success) {
      toast.success("Đã xóa mục phát sinh");
      await Promise.all([
        invalidateContractAfterWrite(contractId),
        invalidateFinanceAfterWrite(),
      ]);
      onAddonDeleted?.();
      setDeletingItem(null);
      return true;
    }
    toast.error(res.error || "Không thể xóa mục phát sinh");
    return false;
  };

  const confirmDelete = deletingItem && (
    <ConfirmDialog
      isOpen={Boolean(deletingItem)}
      onClose={() => setDeletingItem(null)}
      onConfirm={handleConfirmDelete}
      title="Xóa mục phát sinh?"
      message={
        deletingItem.printing_order_id
          ? `Gỡ "${deletingItem.item_name}" (${formatCurrency(deletingItem.total_amount)}đ) khỏi Hợp đồng? Lưu ý: thao tác này không tự hủy đơn in đang gửi Lab.`
          : `Gỡ "${deletingItem.item_name}" (${formatCurrency(deletingItem.total_amount)}đ) khỏi Hợp đồng và cập nhật lại tổng công nợ?`
      }
      confirmLabel="Xóa phát sinh"
      variant="danger"
    />
  );

  if (desktop) {
    const discountPct = getDiscountPercent(discountAmount, totalAmount + (discountAmount || 0));
    return (
      <>
        {items.length ? (
          <table className="ct-products">
            <THead>
              <tr><TH>Hạng mục</TH><TH>Số lượng<span className="sr-only"> và đơn giá</span></TH><TH>Thành tiền</TH></tr>
            </THead>
            <TBody>
              {items.map(item => {
                const order = item.printing_order_id && printOrderCodeById?.[item.printing_order_id];
                return (
                  <TR key={item.id}>
                    <TD>
                      <div className="ct-product-name">
                        {getItemIcon(item.type, item.addon_category)}
                        <div>
                          <span>{item.item_name}</span>
                          <small>{[getItemBadgeLabel(item), order, item.notes].filter(Boolean).join(" · ")}</small>
                        </div>
                        {item.is_addon && canDeleteAddon && (
                          <Button unstyled onClick={() => setDeletingItem(item)} className="ct-icon"
                            aria-label={"Xóa phát sinh " + item.item_name}><Trash2 size={15} /></Button>
                        )}
                      </div>
                    </TD>
                    <TD>
                      {item.quantity}
                      <small title="Đơn giá"><span className="sr-only">Đơn giá </span>{formatVnd(item.unit_price)}</small>
                    </TD>
                    <TD>{formatVnd(item.total_amount)}</TD>
                  </TR>
                );
              })}
            </TBody>
          </table>
        ) : <div className="ct-empty">Chưa có dịch vụ nào</div>}
        <dl className="ct-invoice">
          {(discountAmount > 0 || addonTotal > 0) && <div><dt>Tạm tính</dt><dd>{formatVnd(subtotal)}</dd></div>}
          {addonTotal > 0 && <div><dt>Trong đó phát sinh</dt><dd>{formatVnd(addonTotal)}</dd></div>}
          {discountAmount > 0 && (
            <div><dt>Giảm giá{discountPct >= 1 ? " (" + discountPct + "%)" : ""}</dt><dd>−{formatVnd(discountAmount)}</dd></div>
          )}
          <div><dt>Tổng giá trị hợp đồng</dt><dd>{formatVnd(totalAmount)}</dd></div>
        </dl>
        {confirmDelete}
      </>
    );
  }

  return (
    <div className="card-base overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 lg:px-6 py-3 lg:py-4">
        <div className="flex items-center gap-2 min-w-0">
          <List size={16} className="text-primary shrink-0" />
          <h3 className="text-body-sm font-bold text-text-primary truncate">
            Chi tiết dịch vụ & sản phẩm
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="neutral">{items.length} mục</Badge>
          {!isCancelled && onAddAddon && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onAddAddon}
              className="!px-2.5 !py-1.5 text-caption font-semibold text-interactive hover:bg-interactive-light"
            >
              <Plus size={14} className="mr-1" />
              Phát sinh
            </Button>
          )}
        </div>
      </div>

      {items.length > 0 ? (
        <>
          <div className="hidden lg:block">
            <table className="w-full">
              <THead>
                <tr>
                  <TH className="px-6 text-left">Tên dịch vụ</TH>
                  <TH className="text-center">Loại</TH>
                  <TH className="text-center">SL</TH>
                  <TH className="text-right">Đơn giá</TH>
                  <TH className="px-6 text-right">Thành tiền</TH>
                  {canDeleteAddon && <TH className="w-10 pr-4 text-right" />}
                </tr>
              </THead>
              <TBody>
                {items.map((item, idx) => {
                  const variant = ITEM_TYPE_VARIANT[item.type] || "info";
                  const badgeLabel = getItemBadgeLabel(item);
                  const orderCode = item.printing_order_id
                    ? printOrderCodeById?.[item.printing_order_id]
                    : undefined;

                  return (
                    <TR
                      key={item.id}
                      className={idx < items.length - 1 ? "inset-divider" : ""}
                    >
                      <TD className="px-6">
                        <div className="flex items-center gap-2.5">
                          <div className="p-1.5 rounded-md bg-bg-hover text-text-secondary">
                            {getItemIcon(item.type, item.addon_category)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-body-sm font-semibold text-text-primary truncate">
                                {item.item_name}
                              </p>
                              {orderCode && (
                                <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-micro font-semibold text-primary">
                                  {orderCode}
                                </span>
                              )}
                            </div>
                            {item.notes && (
                              <p className="text-caption truncate">{item.notes}</p>
                            )}
                          </div>
                        </div>
                      </TD>
                      <TD className="text-center">
                        <Badge variant={variant}>{badgeLabel}</Badge>
                      </TD>
                      <TD className="text-center text-body-sm font-medium">
                        {item.quantity}
                      </TD>
                      <TD className="text-right text-body-sm text-text-secondary tabular-nums">
                        {formatCurrency(item.unit_price)}
                      </TD>
                      <TD className="px-6 text-right text-body-sm font-bold text-text-primary tabular-nums">
                        {formatCurrency(item.total_amount)}
                      </TD>
                      {canDeleteAddon && (
                        <TD className="pr-4 text-right">
                          {item.is_addon && (
                            <Button
                              type="button"
                              unstyled
                              onClick={() => setDeletingItem(item)}
                              className="btn-icon h-8 w-8 text-text-muted hover:bg-error/10 hover:text-error"
                              aria-label={`Xóa phát sinh ${item.item_name}`}
                            >
                              <Trash2 size={15} />
                            </Button>
                          )}
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </table>
          </div>

          <div className="lg:hidden px-4 pb-2 space-y-2">
            {items.map((item) => {
              const variant = ITEM_TYPE_VARIANT[item.type] || "info";
              const badgeLabel = getItemBadgeLabel(item);
              const orderCode = item.printing_order_id
                ? printOrderCodeById?.[item.printing_order_id]
                : undefined;

              return (
                <div key={item.id} className="p-3 rounded-md bg-bg-hover/40">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-semibold text-text-primary truncate">
                        {item.item_name}
                      </p>
                      {orderCode && (
                        <span className="mt-0.5 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-micro font-semibold text-primary">
                          Đơn in: {orderCode}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge variant={variant}>{badgeLabel}</Badge>
                      {canDeleteAddon && item.is_addon && (
                        <Button
                          type="button"
                          unstyled
                          onClick={() => setDeletingItem(item)}
                          className="btn-icon h-7 w-7 text-text-muted hover:bg-error/10 hover:text-error"
                          aria-label={`Xóa phát sinh ${item.item_name}`}
                        >
                          <Trash2 size={14} />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-caption">
                    <span>
                      {item.quantity} × {formatCurrency(item.unit_price)}
                    </span>
                    <span className="font-bold text-text-primary tabular-nums">
                      {formatCurrency(item.total_amount)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 lg:px-6 py-3 lg:py-4 bg-bg-hover/30 space-y-1.5">
            <div className="flex justify-between text-body-sm">
              <span className="text-text-secondary">Tạm tính</span>
              <span className="font-semibold tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            {addonTotal > 0 && (
              <div className="flex justify-between text-caption text-text-secondary">
                <span>Trong đó phát sinh</span>
                <span className="font-semibold text-primary tabular-nums">
                  +{formatCurrency(addonTotal)}
                </span>
              </div>
            )}
            {discountAmount > 0 && (
              <div className="flex justify-between text-body-sm">
                <span className="text-text-secondary">Giảm giá</span>
                <span className="font-semibold text-error tabular-nums">
                  −{formatCurrency(discountAmount)}
                </span>
              </div>
            )}
            <div className="bg-border/30 h-px my-1" />
            <div className="flex justify-between">
              <span className="text-body-sm font-bold text-text-primary">Tổng cộng</span>
              <span className="text-h3 text-primary tabular-nums">{formatCurrency(totalAmount)}</span>
            </div>
          </div>
        </>
      ) : (
        <div className="px-4 lg:px-6 py-8 text-center">
          <Package size={32} className="mx-auto text-text-muted mb-2" />
          <p className="text-body-sm text-text-muted">Chưa có dịch vụ nào</p>
        </div>
      )}

      {confirmDelete}
    </div>
  );
}
