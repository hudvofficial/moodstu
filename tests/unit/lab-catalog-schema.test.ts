import { createLabServiceSchema, updateLabServiceSchema, updatePrintProductPriceSchema, upsertPrintProductSchema } from "@/lib/validations/lab.schema";
import { canAccess } from "@/types/roles";

const lab_id = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const service = { lab_id, item_name: "Ảnh lụa", cost_price: 2700 };
const product = { sku: " LUA-13X18 ", name: "Ảnh lụa", specification: "13 × 18 cm", unit: "tấm", default_selling_price: 10000 };

it("tạo và sửa dịch vụ Lab không nhận bất kỳ giá bán riêng nào", () => {
  expect(createLabServiceSchema.safeParse(service).success).toBe(true);
  expect(createLabServiceSchema.safeParse({ ...service, selling_price_override: 0 }).success).toBe(false);
  const patch = { ...service, id, expected_updated_at: null };
  expect(updateLabServiceSchema.parse(patch)).not.toHaveProperty("product_id");
  expect(updateLabServiceSchema.safeParse({ ...patch, selling_price_override: null }).success).toBe(false);
  expect(updateLabServiceSchema.safeParse({ ...patch, default_selling_price: 1 }).success).toBe(false);
  expect(updateLabServiceSchema.safeParse({ ...patch, expected_updated_at: undefined }).success).toBe(false);
});

it("tạo SKU bắt nhập quy cách, đơn vị, giá; 0 có chủ ý vẫn hợp lệ", () => {
  expect(upsertPrintProductSchema.parse({ ...product, default_selling_price: 0 }).sku).toBe("LUA-13X18");
  for (const patch of [{ specification: " " }, { unit: "" }, { default_selling_price: undefined }, { default_selling_price: -1 }, { default_selling_price: "" }]) {
    expect(upsertPrintProductSchema.safeParse({ ...product, ...patch }).success).toBe(false);
  }
});

it("sửa giá SKU bắt buộc phiên bản, không nhận giá Lab, tên hoặc mapping", () => {
  const edit = { id, expected_updated_at: "2026-11-12T00:00:00.123456+00:00", default_selling_price: 11000 };
  expect(updatePrintProductPriceSchema.parse(edit)).toEqual(edit);
  expect(updatePrintProductPriceSchema.safeParse({ ...edit, default_selling_price: 0 }).success).toBe(true);
  for (const patch of [{ cost_price: 999 }, { name: "Đổi tên" }, { lab_id }, { expected_updated_at: undefined }]) {
    expect(updatePrintProductPriceSchema.safeParse({ ...edit, ...patch }).success).toBe(false);
  }
});

it("app giữ quyền Xưởng in cho admin và manager", () => {
  expect(canAccess("admin", "printing")).toBe(true);
  expect(canAccess("manager", "printing")).toBe(true);
  expect(canAccess("sale", "printing")).toBe(false);
});
