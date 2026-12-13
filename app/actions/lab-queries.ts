"use server";

import { withPrintingAccess } from "@/lib/auth_utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  Lab,
  LabDetail,
  LabOption,
  LabPayment,
  LabProductPrice,
  LabService,
  LabUnpaidOrder,
  LabPaymentHistoryItem,
  LabPaymentHistoryPage,
  LabPaymentAllocation,
  PrintProduct,
} from "@/types/printing";
import { mapLabPriceRow, type LabPriceRowInput } from "@/lib/printing/lab-pricing";
import { normalizeLabStatus, normalizePrintingOrderStatus } from "@/types/printing-constants";
import { getLabDebts } from "./printing-reference-queries";

type ActionResult<T = null> =
  | { success: true; data: T }
  | { success: false; error: string };

type BaseLabRow = {
  id: string;
  lab_name: string;
  contact_person: string | null;
  phone: string | null;
  address: string | null;
  status: string;
  created_at: string | null;
};

type LabOverviewRow = {
  id: string;
  lab_name: string;
  contact_person: string | null;
  phone: string | null;
  address: string | null;
  status: string;
  created_at: string | null;
  service_count: number | null;
  service_preview: string[] | null;
  outstanding_debt: number | null;
  unpaid_orders: number | null;
  last_payment_at: string | null;
};

function mapLabRows(params: {
  labs: BaseLabRow[];
  services: LabService[];
  payments: LabPayment[];
  unpaidOrders: { lab_id: string | null; total_amount: number | null; count?: number }[];
}): Lab[] {
  const servicesByLab = new Map<string, LabService[]>();
  params.services.forEach((service) => {
    if (!service.lab_id) return;
    const current = servicesByLab.get(service.lab_id) ?? [];
    current.push(service);
    servicesByLab.set(service.lab_id, current);
  });

  const paymentsByLab = new Map<string, LabPayment[]>();
  params.payments.forEach((payment) => {
    const current = paymentsByLab.get(payment.lab_id) ?? [];
    current.push(payment);
    paymentsByLab.set(payment.lab_id, current);
  });

  return params.labs.map((lab) => {
    const services = servicesByLab.get(lab.id) ?? [];
    const payments = paymentsByLab.get(lab.id) ?? [];
    
    // Unpaid orders mapping has been changed to directly supply debt info
    const labDebtAmount = params.unpaidOrders.reduce((sum, o) => sum + Number(o.total_amount ?? 0), 0);
    const labUnpaidOrders = params.unpaidOrders.reduce((sum, o) => sum + Number(o.count ?? 0), 0);

    return {
      id: lab.id,
      lab_name: lab.lab_name,
      contact_person: lab.contact_person,
      phone: lab.phone,
      address: lab.address,
      status: normalizeLabStatus(lab.status),
      created_at: lab.created_at,
      serviceCount: services.length,
      services,
      outstandingDebt: labDebtAmount,
      unpaidOrders: labUnpaidOrders,
      lastPaymentAt: payments[0]?.created_at ?? null,
    };
  });
}

export async function fetchLabsList(): Promise<ActionResult<Lab[]>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    const { data, error } = await supabase.rpc("printing_lab_overview");

    if (error) {
      throw new Error(`Khong the tai danh sach lab: ${error.message}`);
    }

    return ((data ?? []) as LabOverviewRow[]).map((lab) => ({
      id: lab.id,
      lab_name: lab.lab_name,
      contact_person: lab.contact_person,
      phone: lab.phone,
      address: lab.address,
      status: normalizeLabStatus(lab.status),
      created_at: lab.created_at,
      serviceCount: Number(lab.service_count ?? 0),
      servicePreview: lab.service_preview ?? [],
      services: [],
      outstandingDebt: Number(lab.outstanding_debt ?? 0),
      unpaidOrders: Number(lab.unpaid_orders ?? 0),
      lastPaymentAt: lab.last_payment_at,
    }));
  });
}

export async function getLabDetail(id: string): Promise<ActionResult<LabDetail>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    const [labResult, servicesResult, paymentsResult] =
      await Promise.all([
        supabase
          .from("labs")
          .select("id, lab_name, contact_person, phone, address, status, created_at")
          .eq("id", id)
          .is("deleted_at", null)
          .single(),
        supabase
          .from("lab_services")
          .select("id, lab_id, item_name, cost_price, product_id, selling_price_override, created_at, updated_at")
          .eq("lab_id", id)
          .order("item_name"),
        // ADR-016 M2: phiếu chi trả lab đọc thẳng expenses (không qua view lab_payments)
        supabase
          .from("expenses")
          .select("id, payee_id, amount, payment_method, description, created_by, created_at, expense_date")
          .eq("payee_type", "lab")
          .eq("payee_id", id)
          .is("deleted_at", null)
          .order("expense_date", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);

    if (labResult.error || !labResult.data) {
      throw new Error(
        `Khong the tai chi tiet lab: ${labResult.error?.message || "Not found"}`,
      );
    }
    if (servicesResult.error) {
      throw new Error(`Khong the tai dich vu lab: ${servicesResult.error.message}`);
    }
    if (paymentsResult.error) {
      throw new Error(
        `Khong the tai lich su thanh toan: ${paymentsResult.error.message}`,
      );
    }

    const payments: LabPayment[] = (paymentsResult.data ?? []).map((p) => ({
      id: p.id,
      lab_id: p.payee_id ?? id,
      amount: Number(p.amount || 0),
      payment_method: p.payment_method === "tien_mat" ? "cash" : "transfer",
      note: p.description,
      created_at: p.expense_date ?? p.created_at ?? "",
      created_by: p.created_by,
    }));

    const [lab] = mapLabRows({
      labs: [labResult.data as BaseLabRow],
      services: (servicesResult.data ?? []) as LabService[],
      payments,
      unpaidOrders: [],
    });

    return {
      ...lab,
      payments,
    };
  });
}

export async function getLabOptions(): Promise<ActionResult<LabOption[]>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    const { data, error } = await supabase
      .from("labs")
      .select("id, lab_name")
      .eq("status", "active")
      .is("deleted_at", null)
      .order("lab_name");

    if (error) {
      throw new Error(`Khong the tai danh sach lab: ${error.message}`);
    }

    return (data ?? []) as LabOption[];
  });
}

export async function getLabServices(labId: string): Promise<ActionResult<LabService[]>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    const { data, error } = await supabase
      .from("lab_services")
      .select(
        "id, lab_id, item_name, cost_price, product_id, selling_price_override, created_at, updated_at, print_products(id, name, default_selling_price, active, deleted_at)",
      )
      .eq("lab_id", labId)
      .order("item_name");

    if (error) {
      throw new Error(`Khong the tai dich vu lab: ${error.message}`);
    }

    type RowWithProduct = LabService & {
      print_products?:
        | { id: string; name: string; default_selling_price: number | null; active: boolean | null; deleted_at: string | null }
        | Array<{ id: string; name: string; default_selling_price: number | null; active: boolean | null; deleted_at: string | null }>
        | null;
    };

    return ((data ?? []) as RowWithProduct[]).map((row) => {
      const rawProduct = Array.isArray(row.print_products)
        ? row.print_products[0] ?? null
        : row.print_products ?? null;
      const validProduct =
        rawProduct && !rawProduct.deleted_at && rawProduct.active !== false
          ? rawProduct
          : null;

      return {
        id: row.id,
        lab_id: row.lab_id,
        item_name: row.item_name,
        cost_price: Number(row.cost_price ?? 0),
        product_id: row.product_id ?? null,
        default_selling_price:
          validProduct?.default_selling_price != null
            ? Number(validProduct.default_selling_price)
            : null,
        product_name: validProduct?.name ?? null,
        selling_price_override:
          row.selling_price_override === null || row.selling_price_override === undefined
            ? null
            : Number(row.selling_price_override),
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  });
}

// ─── LAB CATALOG PRICING (T-20261112) ───

export async function getPrintProducts(params?: {
  search?: string;
  page?: number;
  pageSize?: number;
  includeInactive?: boolean;
}): Promise<
  ActionResult<{ items: PrintProduct[]; total: number; page: number; pageSize: number }>
> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, params?.pageSize ?? 50));
    const from = (page - 1) * pageSize;
    const search = params?.search?.trim();

    let query = supabase
      .from("print_products")
      .select(
        "id, sku, name, category, specification, unit, default_selling_price, active, created_at, updated_at",
        { count: "exact" },
      )
      .is("deleted_at", null)
      .order("sku")
      .range(from, from + pageSize - 1);

    if (!params?.includeInactive) query = query.eq("active", true);
    if (search) {
      // Tìm theo SKU hoặc tên; escape ký tự wildcard của PostgREST.
      const safe = search.replace(/[%,()]/g, " ").trim();
      if (safe) query = query.or(`sku.ilike.%${safe}%,name.ilike.%${safe}%`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw new Error(`Khong the tai danh muc san pham: ${error.message}`);
    }

    const items = ((data ?? []) as PrintProduct[]).map((row) => ({
      ...row,
      default_selling_price: Number(row.default_selling_price),
    }));

    return { items, total: count ?? items.length, page, pageSize };
  });
}

/**
 * Bảng giá một Lab: giá Lab thu và giá Studio bán theo SKU chung (spec §10).
 * Override cũ chỉ được đọc để chặn báo nhầm giá.
 */
export async function getLabProductPrices(params: {
  labId: string;
  search?: string;
}): Promise<ActionResult<LabProductPrice[]>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    if (!params.labId?.trim()) {
      throw new Error("Lab ID is required");
    }

    const search = params.search?.trim();

    // PostgREST không lọc được cột của bảng join ngoài trong `or()` → tra SKU trước
    // rồi lọc lab_services theo item_name HOẶC product_id thuộc danh sách khớp.
    let matchedProductIds: string[] = [];
    if (search) {
      const safe = search.replace(/[%,()]/g, " ").trim();
      if (safe) {
        const { data: productMatches, error: productError } = await supabase
          .from("print_products")
          .select("id")
          .is("deleted_at", null)
          .or(`sku.ilike.%${safe}%,name.ilike.%${safe}%`)
          .limit(200);

        if (productError) {
          throw new Error(`Khong the tim san pham: ${productError.message}`);
        }

        matchedProductIds = (productMatches ?? []).map((row) => row.id);
      }
    }

    let query = supabase
      .from("lab_services")
      .select(
        "id, lab_id, item_name, cost_price, product_id, selling_price_override, updated_at, print_products!lab_services_product_id_fkey(sku, name, specification, unit, default_selling_price, active, deleted_at)",
      )
      .eq("lab_id", params.labId)
      .order("item_name");

    if (search) {
      const safe = search.replace(/[%,()]/g, " ").trim();
      if (safe) {
        const filters = [`item_name.ilike.%${safe}%`];
        if (matchedProductIds.length > 0) {
          filters.push(`product_id.in.(${matchedProductIds.join(",")})`);
        }
        query = query.or(filters.join(","));
      }
    }

    const { data, error } = await query;

    if (error) {
      throw new Error(`Khong the tai bang gia lab: ${error.message}`);
    }

    return ((data ?? []) as LabPriceRowInput[]).map(mapLabPriceRow);
  });
}

// ─── LAB PAYMENT FLOW QUERIES ───

type RelationRecord = Record<string, unknown>;

function getFirstRelation<T extends RelationRecord>(
  data: RelationRecord | RelationRecord[] | null | undefined
): T | null {
  if (!data) return null;
  if (Array.isArray(data)) return (data[0] as T) ?? null;
  return data as T;
}

/**
 * Fetch unpaid orders for a specific lab with allocation tracking
 * Orders sorted by date (FIFO) for payment allocation
 */
export async function fetchLabUnpaidOrders(
  labId: string
): Promise<ActionResult<LabUnpaidOrder[]>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    if (!labId?.trim()) {
      throw new Error("Lab ID is required");
    }

    // 1. Fetch unpaid orders for this lab
    const { data: orders, error: ordersError } = await supabase
      .from("printing_orders")
      .select(`
        id,
        order_code,
        total_amount,
        order_date,
        status,
        created_at,
        contracts!inner(
          contract_code,
          customers!inner(full_name)
        )
      `)
      .eq("lab_id", labId)
      .is("deleted_at", null)
      .neq("status", "da_huy")
      .neq("status", "huy_don")
      .order("order_date", { ascending: true })
      .order("created_at", { ascending: true });

    if (ordersError) {
      throw new Error(`Cannot fetch unpaid orders: ${ordersError.message}`);
    }

    if (!orders || orders.length === 0) {
      return [];
    }

    // 2. Fetch allocations for these orders
    const orderIds = orders.map(o => o.id);
    // ADR-016 M2: đọc thẳng expense_allocations, chỉ tính phiếu chi chưa huỷ
    const { data: allocations, error: allocError } = await supabase
      .from("expense_allocations")
      .select("target_id, amount, expenses!inner(deleted_at)")
      .eq("target_type", "printing_order")
      .in("target_id", orderIds)
      .is("expenses.deleted_at", null);

    if (allocError) {
      throw new Error(`Cannot fetch allocations: ${allocError.message}`);
    }

    // 3. Build allocation map (order_id → total_allocated)
    const allocationMap = new Map<string, number>();
    (allocations || []).forEach(a => {
      const current = allocationMap.get(a.target_id) || 0;
      allocationMap.set(a.target_id, current + Number(a.amount || 0));
    });

    // 4. Map to result with remaining amounts
    const result = orders.map(order => {
      const contract = getFirstRelation(order.contracts) as any;
      const customer = getFirstRelation(contract?.customers) as any;
      const allocated = allocationMap.get(order.id) || 0;
      const total = Number(order.total_amount || 0);

      return {
        id: order.id,
        orderCode: (order.order_code as string) || "-",
        contractCode: (contract?.contract_code as string) || "-",
        customerName: (customer?.full_name as string) || "-",
        totalAmount: total,
        allocatedAmount: allocated,
        remainingAmount: Math.max(0, total - allocated),
        orderDate: (order.order_date as string) || order.created_at,
        status: normalizePrintingOrderStatus(order.status),
      };
    });

    // 5. Filter out fully paid orders
    return result.filter(o => o.remainingAmount > 0);
  });
}

/**
 * Fetch payment history for a specific lab with allocation details
 * Paginated result with allocation breakdown per payment
 */
export async function fetchLabPaymentHistory(
  labId: string,
  params?: { page?: number; pageSize?: number }
): Promise<ActionResult<LabPaymentHistoryPage>> {
  return withPrintingAccess(async (supabase: SupabaseClient<Database>) => {
    if (!labId?.trim()) {
      throw new Error("Lab ID is required");
    }

    const page = params?.page || 1;
    const pageSize = params?.pageSize || 20;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // 1. Fetch payments for this lab with pagination
    // ADR-016 M2: phiếu chi trả lab = expenses (payee_type='lab'), đọc thẳng — không qua view.
    // Sắp theo expense_date = ngày trả thật (trước đây created_at = ngày nhập).
    const { data: rawPayments, error: paymentsError, count } = await supabase
      .from("expenses")
      .select("id, amount, payment_method, description, created_by, created_at, expense_date", { count: "exact" })
      .eq("payee_type", "lab")
      .eq("payee_id", labId)
      .is("deleted_at", null)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (paymentsError) {
      throw new Error(`Cannot fetch payment history: ${paymentsError.message}`);
    }

    const payments = (rawPayments || []).map((p) => ({
      id: p.id,
      amount: p.amount,
      payment_method: p.payment_method,
      note: p.description,
      created_by: p.created_by,
      created_at: p.created_at ?? "",
      expense_date: p.expense_date,
    }));

    if (!payments || payments.length === 0) {
      return {
        items: [],
        total: 0,
        page,
        pageSize,
      };
    }

    // 2. Fetch allocations for these payments
    const paymentIds = payments.map(p => p.id);
    // expense_allocations.target_id đa hình (không FK) → không embed printing_orders được; tra mã đơn bằng query thứ 2.
    const { data: allocations, error: allocError } = await supabase
      .from("expense_allocations")
      .select("expense_id, target_id, amount")
      .eq("target_type", "printing_order")
      .in("expense_id", paymentIds);

    if (allocError) {
      throw new Error(`Cannot fetch allocations: ${allocError.message}`);
    }

    const orderIds = Array.from(new Set((allocations || []).map((a) => a.target_id)));
    const orderCodeById = new Map<string, string>();
    if (orderIds.length > 0) {
      const { data: orderRows, error: orderError } = await supabase
        .from("printing_orders")
        .select("id, order_code")
        .in("id", orderIds);
      if (orderError) {
        throw new Error(`Cannot fetch order codes: ${orderError.message}`);
      }
      (orderRows || []).forEach((o) => orderCodeById.set(o.id, o.order_code || "-"));
    }

    // 3. Group allocations by payment_id
    const allocationsByPayment = new Map<string, LabPaymentAllocation[]>();
    (allocations || []).forEach(a => {
      const allocation: LabPaymentAllocation = {
        orderId: a.target_id,
        orderCode: orderCodeById.get(a.target_id) || "-",
        amount: Number(a.amount || 0),
      };

      const existing = allocationsByPayment.get(a.expense_id) || [];
      existing.push(allocation);
      allocationsByPayment.set(a.expense_id, existing);
    });

    // 4. Map to result items
    const items: LabPaymentHistoryItem[] = payments.map(payment => ({
      id: payment.id,
      paymentDate: payment.expense_date || payment.created_at,
      amount: Number(payment.amount || 0),
      paymentMethod: payment.payment_method === "tien_mat" ? "cash" : "transfer",
      note: payment.note || null,
      allocations: allocationsByPayment.get(payment.id) || [],
      createdBy: payment.created_by,
      createdAt: payment.created_at,
    }));

    return {
      items,
      total: count || 0,
      page,
      pageSize,
    };
  });
}
