"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireInventoryAccess, withAuth, withAuthRead } from "@/lib/auth_utils";
import { normalizePhone } from "@/lib/phone";
import { creditEnabled, creditFilters, creditFinancePath, creditPath, type CreditView } from "@/lib/inventory-credit";

const uuid = z.uuid();
const date = z.iso.date();
const amount = z.number().int().min(0).max(1_000_000_000_000);
const positive = amount.min(1);
const quantity = z.number().int().min(0).max(2_147_483_647);
const method = z.enum(["tien_mat", "chuyen_khoan"]);
const reason = z.string().trim().min(3).max(500);
const note = z.string().trim().max(500).optional();
const command = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("sale"), item: uuid, customer: uuid, quantity: quantity.min(1), price: positive, amount, date, due: date.nullable(), method, note }),
  z.strictObject({ kind: z.literal("collect"), customer: uuid, amount: positive, date, method, note, allocations: z.array(z.strictObject({ sale: uuid, amount: positive })).min(1).max(50) }),
  z.strictObject({ kind: z.literal("reschedule"), sale: uuid, due: date.nullable(), expectedDue: date.nullable(), reason }),
  z.strictObject({ kind: z.literal("void"), receipt: uuid, date, reason }),
  z.strictObject({ kind: z.literal("adjust"), sale: uuid, amount: positive, quantity, restock: quantity, date, reason }),
  z.strictObject({ kind: z.literal("refund"), sale: uuid, amount: positive, method, date, reason }),
]);
const query = z.strictObject({
  customer: uuid.nullable().default(null), sale: uuid.nullable().default(null), receipt: uuid.nullable().default(null), search: z.string().trim().max(100).default(""),
  filter: z.enum(creditFilters).default("active"), from: date.nullable().default(null), to: date.nullable().default(null),
  page: z.number().int().min(1).max(10000).default(1),
});

export async function findInventoryCreditCustomers(raw: string) {
  return withAuthRead(async (db, actor) => {
    await requireInventoryAccess(db, actor);
    if (!creditEnabled) return [];
    const search = z.string().trim().max(100).parse(raw);
    const columns = "id,full_name,phone,customer_code";
    const base = () => db.from("customers").select(columns).is("deleted_at", null).eq("status", "active");
    const safe = search.replace(/[%_\\]/g, "");
    const phone = normalizePhone(search);
    const [names, codes, phones] = await Promise.all([
      base().ilike("full_name", `%${safe}%`).order("full_name").limit(15),
      safe ? base().ilike("customer_code", `%${safe}%`).limit(10) : null,
      phone && phone.length >= 3 ? base().ilike("phone", `%${phone}%`).limit(10) : null,
    ]);
    if (names.error || codes?.error || phones?.error) throw new Error("Không tải được đối tác");
    return Array.from(new Map([...phones?.data ?? [], ...codes?.data ?? [], ...names.data ?? []].map(row => [row.id, row])).values());
  });
}

export async function fetchInventoryCredit(raw: unknown = {}) {
  return withAuthRead(async (db, actor) => {
    const { role } = await requireInventoryAccess(db, actor);
    const input = query.parse(raw);
    if ((input.from && !input.to) || (!input.from && input.to) || (input.from && input.to && input.from > input.to)) {
      throw new Error("Chọn khoảng ngày hợp lệ");
    }
    const { data, error } = await db.rpc("inventory_credit_read", {
      p_customer: input.customer, p_search: input.search, p_filter: input.filter, p_from: input.from, p_to: input.to, p_offset: (input.page - 1) * 20, p_sale: input.sale, p_receipt: input.receipt,
    });
    if (error) throw new Error("Không tải được công nợ bán thiệp");
    return { view: data as unknown as CreditView, canAdjust: role === "admin" };
  });
}

export async function writeInventoryCredit(id: string, input: unknown) {
  return withAuth(async (db, actor) => {
    const { role } = await requireInventoryAccess(db, actor);
    const parsed = command.safeParse(input);
    if (!parsed.success || !uuid.safeParse(id).success) throw new Error("Kiểm tra dữ liệu công nợ và số tiền (VND nguyên)");
    const request = parsed.data;
    if (request.kind === "sale" && !creditEnabled) throw new Error("Đang tắt xuất ghi nợ mới");
    if ((request.kind === "void" || request.kind === "adjust" || request.kind === "refund") && role !== "admin") {
      throw new Error("Chỉ admin được hủy, điều chỉnh hoặc hoàn tiền");
    }
    const { data, error } = await db.rpc("inventory_credit_write", { p_id: id, p_actor: actor, p_request: request });
    if (error) {
      throw new Error(error.code === "P0001" ? error.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng dữ liệu hoặc đối chiếu trước khi gửi thao tác khác.");
    }
    for (const path of [creditPath, creditFinancePath, "/inventory", "/finance", "/finance/debts", "/finance/receipts", "/finance/expenses", "/finance/dashboard", "/finance/cashflow", "/finance/closes", "/reports", "/dashboard"]) revalidatePath(path);
    if (request.kind === "sale") revalidatePath(`/inventory/${request.item}`);
    return data;
  });
}
