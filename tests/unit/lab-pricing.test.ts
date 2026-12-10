import { labSaleLabel, mapLabPriceRow, parseVndInput, type LabPriceRowInput } from "@/lib/printing/lab-pricing";

const base: LabPriceRowInput = {
  id: "service-a", lab_id: "lab-a", item_name: "Ảnh lụa", cost_price: 2700,
  product_id: "sku", selling_price_override: null, updated_at: null,
  print_products: { sku: "LUA-13X18", name: "Ảnh lụa", specification: "13 × 18 cm", unit: "tấm", default_selling_price: 10000, active: true },
};

it("cùng SKU, Lab thu 2.700 hoặc 3.100 vẫn bán 10.000; chênh lệch đổi theo Lab", () => {
  expect(mapLabPriceRow(base)).toMatchObject({ effectiveSellingPrice: 10000, costPrice: 2700, margin: 7300 });
  const labB = { ...base, lab_id: "lab-b", cost_price: 3100 };
  expect(mapLabPriceRow(labB)).toMatchObject({ effectiveSellingPrice: 10000, costPrice: 3100, margin: 6900 });
  for (const service of [base, labB]) {
    expect(mapLabPriceRow({ ...service, print_products: { ...base.print_products!, default_selling_price: 12000 } }))
      .toMatchObject({ effectiveSellingPrice: 12000, costPrice: service.cost_price });
  }
});

it.each([0, 12000])("override cũ %d không thành giá báo khách và không bị xóa", (value) => {
  const row = mapLabPriceRow({ ...base, selling_price_override: value });
  expect(row).toMatchObject({ sellingPriceOverride: value, effectiveSellingPrice: null, margin: null });
  expect(labSaleLabel(row)).toBe("Cần đối chiếu giá cũ");
});

it("không lấy giá vốn làm giá bán; thiếu cost không bị coi là 0", () => {
  expect(labSaleLabel(mapLabPriceRow({ ...base, product_id: null, print_products: null }))).toBe("Chưa có giá bán");
  expect(mapLabPriceRow({ ...base, cost_price: null })).toMatchObject({ costPrice: null, effectiveSellingPrice: 10000, margin: null });
});

it("chỉ báo giá SKU đang bán và có quy cách, đơn vị", () => {
  const product = base.print_products!;
  expect(labSaleLabel(mapLabPriceRow({ ...base, print_products: { ...product, active: false } }))).toBe("Ngừng bán");
  expect(labSaleLabel(mapLabPriceRow({ ...base, print_products: { ...product, deleted_at: "2026-11-12" } }))).toBe("Ngừng bán");
  expect(labSaleLabel(mapLabPriceRow({ ...base, print_products: { ...product, unit: null } }))).toBe("Chưa có giá bán");
  expect(labSaleLabel(mapLabPriceRow({ ...base, print_products: { ...product, specification: " " } }))).toBe("Chưa có giá bán");
  expect(labSaleLabel(mapLabPriceRow({ ...base, print_products: { ...product, default_selling_price: 0 } }))).toBe("0 VND");
});

it.each([["", undefined], ["  ", undefined], ["0", 0], ["10.000", 10000], ["12.50", undefined], ["-5", undefined], ["0x0", undefined]])("nhập giá %j", (value, expected) => {
  expect(parseVndInput(value as string)).toBe(expected);
});
