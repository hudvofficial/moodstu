"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database.types";
import { withContractWriteAccess } from "@/lib/auth_utils";
import { fireAuditLog } from "@/lib/audit";
import { invalidateContractPaths } from "@/lib/server-cache-invalidation";
import { addContractAddonsSchema } from "@/lib/validations/contract.schema";
import { upsertAddonHistoryItems } from "@/lib/services/addon-sync-service";

export async function addContractAddons(rawData: unknown) {
  const parsed = addContractAddonsSchema.safeParse(rawData);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Dữ liệu phát sinh không hợp lệ",
    };
  }

  return withContractWriteAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const input = parsed.data;
    const rpcItems = input.items.map((item) => ({
      item_name: item.item_name,
      addon_category: item.addon_category,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount || 0,
      notes: item.notes || null,
    }));

    const { data, error } = await supabase.rpc("add_contract_addons_atomic", {
      p_contract_id: input.contractId,
      p_items: rpcItems as unknown as Json,
      p_actor_id: userId,
      p_paid_now: input.paidNow || 0,
      p_payment_method: input.paidNow > 0 ? input.paymentMethod ?? null : null,
      p_payment_date: input.paidNow > 0 ? input.paymentDate ?? null : null,
      p_payment_notes: input.paymentNotes ?? null,
    });

    if (error) {
      throw new Error(error.message);
    }

    const result = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;

    void upsertAddonHistoryItems(
      supabase,
      input.items.map((item) => ({
        item_name: item.item_name,
        unit_price: item.unit_price,
        is_addon: true,
        addon_category: item.addon_category,
      })),
    ).catch(() => {});

    const addonTotalStr = Number(result.addon_total || 0).toLocaleString("vi-VN");
    const paidNowSuffix = input.paidNow > 0 ? ", thu ngay " + input.paidNow.toLocaleString("vi-VN") + "d" : "";
    fireAuditLog({
      action: "CREATE",
      tableName: "contract_items",
      recordId: input.contractId,
      description: "Them " + input.items.length + " muc phat sinh (" + addonTotalStr + "d)" + paidNowSuffix,
      newData: {
        contract_id: input.contractId,
        items: rpcItems,
        paid_now: input.paidNow,
        addon_total: result.addon_total,
      },
      source: "server_action",
    });

    invalidateContractPaths(input.contractId, {
      list: true,
      detail: true,
      finance: {
        receipts: input.paidNow > 0,
        cashflow: input.paidNow > 0,
      },
    });

    return result;
  });
}

export async function deleteContractAddonItem(itemId: string, contractId: string) {
  if (!itemId || !contractId) {
    return { success: false as const, error: "Thiếu thông tin mục phát sinh" };
  }

  return withContractWriteAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const { data, error } = await supabase.rpc("delete_contract_addon_item_atomic", {
      p_item_id: itemId,
      p_actor_id: userId,
    });

    if (error) {
      throw new Error(error.message);
    }

    const result = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    const removedStr = Number(result.removed_amount || 0).toLocaleString("vi-VN");

    fireAuditLog({
      action: "DELETE",
      tableName: "contract_items",
      recordId: itemId,
      description: "Xoa muc phat sinh tren hop dong (" + removedStr + "d)",
      newData: {
        contract_id: contractId,
        printing_order_id: result.printing_order_id ?? null,
      },
      source: "server_action",
    });

    invalidateContractPaths(contractId, {
      list: true,
      detail: true,
      finance: { receipts: false, cashflow: true },
    });

    return result;
  });
}
