import { z } from "zod";
import { LAB_STATUSES } from "@/types/printing-constants";

// Lab payment uses printing system payment methods (English, 4 options)
const labPaymentMethodSchema = z.enum(["cash", "transfer", "card", "other"]);

const optionalText = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

export const labStatusSchema = z.enum(LAB_STATUSES);

export const createLabSchema = z.object({
  lab_name: z.string().trim().min(1, "Ten lab la bat buoc"),
  contact_person: optionalText,
  phone: optionalText,
  address: optionalText,
  status: labStatusSchema.default("active"),
});

export const updateLabSchema = z.object({
  lab_name: z.string().trim().min(1, "Ten lab la bat buoc").optional(),
  contact_person: optionalText,
  phone: optionalText,
  address: optionalText,
  status: labStatusSchema.optional(),
});

export const createLabServiceSchema = z.strictObject({
  lab_id: z.string().uuid("Lab không hợp lệ"),
  item_name: z.string().trim().min(1, "Nhập tên dịch vụ").max(255),
  cost_price: z.number().min(0).max(9_999_999_999_999),
});

export const labServiceVersionSchema = z.strictObject({
  lab_id: createLabServiceSchema.shape.lab_id,
  id: z.string().uuid("Dịch vụ không hợp lệ"),
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
});

export const updateLabServiceSchema = labServiceVersionSchema.extend({
  item_name: createLabServiceSchema.shape.item_name,
  cost_price: createLabServiceSchema.shape.cost_price,
  // Chỉ gửi khi người nhập chủ động sửa/bỏ mapping; không đổi SKU khi sửa giá Lab.
  product_id: z.string().uuid("SKU không hợp lệ").nullable().optional(),
});

export const labPaymentSchema = z.object({
  lab_id: z.string().uuid("Lab khong hop le"),
  amount: z.number().positive("So tien thanh toan phai lon hon 0"),
  payment_method: labPaymentMethodSchema.default("transfer"),
  // ADR-016 luật ngày: ngày trả nhập trên phiếu. Trước đây modal gửi payment_date nhưng
  // schema không khai → zod strip → 22/26 lần trả lab bị ghi ngày nhập (25/08).
  payment_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngay thanh toan khong hop le")
    .optional(),
  note: optionalText,
  allocations: z
    .array(
      z.object({
        printing_order_id: z.string().uuid("Don in khong hop le"),
        amount: z.number().positive("So tien phan bo phai lon hon 0"),
      }),
    )
    .optional(),
});

// ─── CATALOG SKU + GIÁ BÁN LAB (T-20261112) ───

const priceVnd = z
  .number({ message: "Giá phải là số" })
  .min(0, "Giá không được âm")
  .max(9_999_999_999_999, "Giá vượt giới hạn")
  .refine((value) => Number.isFinite(value), "Giá không hợp lệ");

const requiredSkuDetail = z.string().trim().min(1, "Nhập đủ quy cách và đơn vị bán").max(128);

export const upsertPrintProductSchema = z.strictObject({
  sku: z.string().trim().min(1, "Mã SKU là bắt buộc").max(64, "Mã SKU quá dài"),
  name: z.string().trim().min(1, "Tên sản phẩm là bắt buộc").max(255),
  specification: requiredSkuDetail,
  unit: requiredSkuDetail,
  default_selling_price: priceVnd,
});

export const updatePrintProductPriceSchema = z.strictObject({
  id: z.string().uuid("SKU không hợp lệ"),
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
  default_selling_price: priceVnd,
});

export const linkLabServiceSkuSchema = z.object({
  lab_id: z.string().uuid("Lab không hợp lệ"),
  service_id: z.string().uuid("Dịch vụ không hợp lệ"),
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
  product: z.discriminatedUnion("mode", [
    z.object({
      mode: z.literal("existing"),
      id: z.string().uuid("SKU không hợp lệ"),
      updated_at: z.iso.datetime({ offset: true }).nullable(),
    }),
    upsertPrintProductSchema.pick({ sku: true, name: true, default_selling_price: true }).extend({
      mode: z.literal("new"),
      specification: requiredSkuDetail,
      unit: requiredSkuDetail,
    }),
  ]),
});

export type LabStatus = z.infer<typeof labStatusSchema>;
export type ValidatedUpsertPrintProduct = z.infer<typeof upsertPrintProductSchema>;
export type ValidatedCreateLab = z.infer<typeof createLabSchema>;
export type ValidatedUpdateLab = z.infer<typeof updateLabSchema>;
export type ValidatedCreateLabService = z.infer<typeof createLabServiceSchema>;
export type ValidatedUpdateLabService = z.infer<typeof updateLabServiceSchema>;
export type ValidatedLabPayment = z.infer<typeof labPaymentSchema>;
