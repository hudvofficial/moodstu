"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { withPrintingAccess } from "@/lib/auth_utils";
import { fireAuditLog, writeAuditLog } from "@/lib/audit";
import {
  createLabSchema,
  createLabServiceSchema,
  labPaymentSchema,
  labStatusSchema,
  linkLabServiceSkuSchema,
  updateLabSchema,
  updateLabServiceSchema,
  labServiceVersionSchema,
  updatePrintProductPriceSchema,
  upsertPrintProductSchema,
} from "@/lib/validations/lab.schema";
import type { Lab } from "@/types/printing";
import { normalizeLabStatus } from "@/types/printing-constants";


type ActionResult<T = null> =
  | { success: true; data: T }
  | { success: false; error: string };

export async function createLab(rawData: unknown): Promise<ActionResult<Lab>> {
  const parsed = createLabSchema.safeParse(rawData);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Du lieu khong hop le",
    };
  }

  return withPrintingAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("labs")
      .insert({
        ...parsed.data,
        created_at: now,
        updated_at: now,
        updated_by: userId,
      })
      .select("id, lab_name, contact_person, phone, address, status, created_at")
      .single();

    if (error || !data) {
      throw new Error(`Khong the tao lab: ${error?.message || "Unknown"}`);
    }

    fireAuditLog({
      action: "CREATE",
      tableName: "labs",
      recordId: data.id,
      description: `Tao lab ${data.lab_name}`,
      newData: parsed.data as Record<string, unknown>,
      source: "server_action",
    });

    revalidatePath("/printing/labs");
    revalidatePath("/printing");

    return {
      id: data.id,
      lab_name: data.lab_name,
      contact_person: data.contact_person,
      phone: data.phone,
      address: data.address,
      status: normalizeLabStatus(data.status),
      created_at: data.created_at,
      serviceCount: 0,
      services: [],
      outstandingDebt: 0,
      unpaidOrders: 0,
      lastPaymentAt: null,
    };
  });
}

export async function updateLab(
  id: string,
  rawData: unknown,
): Promise<ActionResult<null>> {
  const parsed = updateLabSchema.safeParse(rawData);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Du lieu khong hop le",
    };
  }

  return withPrintingAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const { error } = await supabase
      .from("labs")
      .update({
        ...parsed.data,
        updated_at: new Date().toISOString(),
        updated_by: userId,
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) {
      throw new Error(`Khong the cap nhat lab: ${error.message}`);
    }

    fireAuditLog({
      action: "UPDATE",
      tableName: "labs",
      recordId: id,
      description: `Cap nhat lab ${parsed.data.lab_name || id}`,
      source: "server_action",
    });

    revalidatePath("/printing/labs");
    revalidatePath("/printing");
    return null;
  });
}

export async function deleteLab(id: string): Promise<ActionResult<null>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const { count, error: usageError } = await supabase
      .from("printing_orders")
      .select("id", { count: "exact", head: true })
      .eq("lab_id", id)
      .is("deleted_at", null);

    if (usageError) {
      throw new Error(`Khong the kiem tra don in cua lab: ${usageError.message}`);
    }

    if ((count ?? 0) > 0) {
      throw new Error("Lab dang co don in. Hay chuyen sang tam dung thay vi xoa.");
    }

    const now = new Date().toISOString();
    const { error } = await supabase
      .from("labs")
      .update({
        deleted_at: now,
        updated_at: now,
        updated_by: userId,
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) {
      throw new Error(`Khong the xoa lab: ${error.message}`);
    }

    fireAuditLog({
      action: "DELETE",
      tableName: "labs",
      recordId: id,
      description: `Xoa mem lab ${id}`,
      source: "server_action",
    });

    revalidatePath("/printing/labs");
    revalidatePath("/printing");
    return null;
  });
}

export async function toggleLabStatus(
  id: string,
  status: "active" | "inactive",
): Promise<ActionResult<null>> {
  const parsed = labStatusSchema.safeParse(status);
  if (!parsed.success) {
    return { success: false, error: "Trang thai lab khong hop le" };
  }

  return withPrintingAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const { error } = await supabase
      .from("labs")
      .update({
        status: parsed.data,
        updated_at: new Date().toISOString(),
        updated_by: userId,
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) {
      throw new Error(`Khong the doi trang thai lab: ${error.message}`);
    }

    fireAuditLog({
      action: "UPDATE",
      tableName: "labs",
      recordId: id,
      description: `Doi trang thai lab sang ${parsed.data}`,
      source: "server_action",
    });

    revalidatePath("/printing/labs");
    revalidatePath("/printing");
    return null;
  });
}

export async function createLabService(rawData: unknown): Promise<ActionResult<null>> {
  const parsed = createLabServiceSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { data, error } = await supabase.from("lab_services").insert(parsed.data).select("id").single();
    if (error) throw new Error("Không thể thêm dịch vụ Lab.");
    await writeAuditLog({ action: "CREATE", tableName: "lab_services", recordId: data.id, newData: parsed.data, performedBy: userId });
    revalidatePath("/printing/labs");
    return null;
  });
}

export async function updateLabService(rawData: unknown): Promise<ActionResult<null>> {
  const parsed = updateLabServiceSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { id, lab_id, expected_updated_at, ...patch } = parsed.data;
    if (patch.product_id !== undefined && isLabCatalogDisabled()) throw new Error("Tính năng gắn SKU đang tắt.");
    if (patch.product_id) {
      const { data, error } = await supabase.from("print_products").select("unit, specification").eq("id", patch.product_id).eq("active", true).is("deleted_at", null).maybeSingle();
      if (error || !data?.unit?.trim() || !data.specification?.trim()) throw new Error("SKU không còn bán hoặc thiếu quy cách, đơn vị. Hãy chọn lại.");
    }
    const query = supabase.from("lab_services").update(patch).eq("id", id).eq("lab_id", lab_id);
    if (patch.product_id !== undefined) query.is("selling_price_override", null);
    const { data, error } = await (expected_updated_at === null ? query.is("updated_at", null) : query.eq("updated_at", expected_updated_at)).select("id").maybeSingle();
    if (error?.code === "23505") throw new Error("SKU đã gắn với dịch vụ khác trong Lab.");
    if (error) throw new Error("Không thể lưu dịch vụ Lab.");
    if (!data) throw new Error("Dịch vụ đã thay đổi. Hãy tải lại bảng giá.");
    // ponytail: audit app không nguyên tử; chuyển sang trigger khi migration được duyệt.
    await writeAuditLog({ action: "UPDATE", tableName: "lab_services", recordId: id, newData: patch, performedBy: userId });
    revalidatePath("/printing/labs");
    return null;
  });
}

export async function deleteLabService(rawData: unknown): Promise<ActionResult<null>> {
  const parsed = labServiceVersionSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: "Dòng dịch vụ không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { id, lab_id, expected_updated_at } = parsed.data;
    const query = supabase.from("lab_services").delete().eq("id", id).eq("lab_id", lab_id).is("selling_price_override", null);
    const { data, error } = await (expected_updated_at === null ? query.is("updated_at", null) : query.eq("updated_at", expected_updated_at)).select("id").maybeSingle();
    if (error) throw new Error("Không thể xóa dịch vụ Lab.");
    if (!data) throw new Error("Dịch vụ đã thay đổi. Hãy tải lại bảng giá.");
    await writeAuditLog({ action: "DELETE", tableName: "lab_services", recordId: id, performedBy: userId });
    revalidatePath("/printing/labs");
    return null;
  });
}

export async function recordLabPayment(
  rawData: unknown,
): Promise<ActionResult<null>> {
  const parsed = labPaymentSchema.safeParse(rawData);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Du lieu khong hop le",
    };
  }

  return withPrintingAccess(async (supabase: SupabaseClient<Database>, userId) => {
    const { error } = await supabase.rpc("record_lab_payment_atomic", {
      p_actor_id: userId,
      p_allocations: parsed.data.allocations ?? [],
      p_amount: parsed.data.amount,
      p_lab_id: parsed.data.lab_id,
      // p_note là text KHÔNG có DEFAULT → generator khai thành `string` bắt buộc,
      // nhưng Postgres vẫn nhận NULL. Ép kiểu để giữ nguyên hành vi cũ.
      p_note: parsed.data.note as string,
      p_payment_method: parsed.data.payment_method,
      // ADR-016: ngày trả do người dùng nhập; RPC giờ là wrapper của record_payee_payment_atomic
      // → tạo phiếu chi thật (expenses payee_type='lab') + expense_allocations.
      p_payment_date: parsed.data.payment_date ?? undefined,
    });

    if (error) {
      throw new Error(`Khong the ghi nhan thanh toan lab: ${error.message}`);
    }

    fireAuditLog({
      action: "CREATE",
      tableName: "expenses",
      description: `Phieu chi tra lab ${parsed.data.amount}`,
      newData: parsed.data as Record<string, unknown>,
      source: "server_action",
    });

    // CRITICAL FIX: Comprehensive cache invalidation for lab payments
    // Revalidate ALL pages that display lab debt data
    revalidatePath("/printing/labs"); // Lab management page
    revalidatePath("/printing"); // Printing orders list
    revalidatePath("/finance/payables"); // Công nợ phải trả hợp nhất (ADR-016 M2) - CRITICAL!
    revalidatePath("/finance"); // Finance root
    revalidatePath("/"); // Dashboard root

    // Note: SWR client-side cache is invalidated via modal onSuccess callback
    // See lab-payment-modal.tsx line 263-269 for client-side invalidation

    return null;
  });
}

// ─── CATALOG SKU + GIÁ BÁN LAB (T-20261112) ───
// Audit giá do trigger DB (audit_print_products / audit_lab_services) ghi
// old_data/new_data đầy đủ, phân biệt được override 0 và NULL (spec §9.2).

type UpsertResult = ActionResult<{ id: string; updated_at: string | null }>;

// Rollback flag (spec §7): đặt NEXT_PUBLIC_LAB_CATALOG=0 để tắt UI + API ghi giá
// mà KHÔNG xóa SKU/override đã nhập.
function isLabCatalogDisabled() {
  return process.env.NEXT_PUBLIC_LAB_CATALOG === "0";
}

const LAB_CATALOG_DISABLED: UpsertResult = {
  success: false,
  error: "Tinh nang tra gia dang tat",
};

export async function upsertPrintProduct(rawData: unknown): Promise<UpsertResult> {
  if (isLabCatalogDisabled()) return LAB_CATALOG_DISABLED;
  const parsed = upsertPrintProductSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { data, error } = await supabase.from("print_products")
      .insert({ ...parsed.data, created_by: userId, updated_by: userId }).select("id, updated_at").single();
    if (error?.code === "23505") throw new Error("Mã SKU đã tồn tại.");
    if (error) throw new Error("Không thể tạo SKU.");
    revalidatePath("/printing/labs");
    return data;
  });
}

export async function updatePrintProductPrice(rawData: unknown): Promise<UpsertResult> {
  if (isLabCatalogDisabled()) return LAB_CATALOG_DISABLED;
  const parsed = updatePrintProductPriceSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { id, expected_updated_at, default_selling_price } = parsed.data;
    const query = supabase.from("print_products").update({ default_selling_price, updated_by: userId })
      .eq("id", id).eq("active", true).is("deleted_at", null);
    const { data, error } = await (expected_updated_at === null ? query.is("updated_at", null) : query.eq("updated_at", expected_updated_at)).select("id, updated_at").maybeSingle();
    if (error) throw new Error("Không thể lưu giá bán.");
    if (!data) throw new Error("SKU đã thay đổi. Hãy tải lại danh mục.");
    revalidatePath("/printing/labs");
    return data;
  });
}

export async function linkLabServiceSku(rawData: unknown): Promise<ActionResult<string>> {
  if (isLabCatalogDisabled()) return { success: false, error: "Tính năng tra giá đang tắt" };
  const parsed = linkLabServiceSkuSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };

  return withPrintingAccess(async (supabase, userId) => {
    const { lab_id, service_id, expected_updated_at, product } = parsed.data;
    const { data: service, error: serviceError } = await supabase.from("lab_services").select("id").eq("id", service_id).eq("lab_id", lab_id).is("selling_price_override", null).maybeSingle();
    if (serviceError || !service) throw new Error("Dịch vụ không tồn tại hoặc có giá cũ cần đối chiếu trước khi gắn SKU.");
    if (product.mode === "existing") {
      const { data, error } = await supabase.from("print_products").select("unit, specification").eq("id", product.id).maybeSingle();
      if (error || !data?.unit?.trim() || !data.specification?.trim()) throw new Error("SKU chưa có quy cách hoặc đơn vị bán.");
    }
    const { data, error } = await supabase.rpc("link_lab_service_sku", {
      p_lab_id: lab_id,
      p_service_id: service_id,
      p_expected_updated_at: expected_updated_at,
      p_actor_id: userId,
      ...(product.mode === "existing"
        ? { p_product_id: product.id, p_product_updated_at: product.updated_at }
        : { p_new_product: product }),
    });
    if (error) {
      if (error.code === "23505") throw new Error(product.mode === "new" ? "Mã SKU đã tồn tại. Hãy chọn SKU có sẵn." : "SKU này đã gắn với dịch vụ khác trong Lab.");
      if (error.code === "P0001") throw new Error(error.message);
      console.error("[linkLabServiceSku]", error.code, error.message);
      throw new Error("Không thể lưu SKU. Hãy tải lại bảng giá trước khi thử lại.");
    }
    revalidatePath("/printing/labs");
    return data;
  });
}
