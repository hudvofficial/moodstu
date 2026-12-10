import type { LabProductPrice, PrintProduct } from "@/types/printing";
import { formatVnd } from "@/lib/utils";

export function parseVndInput(value: string): number | undefined {
  // Giá VND: chấp nhận số hoặc dấu chấm nhóm hàng nghìn khi dán từ bảng giá.
  const text = value.trim();
  if (!/^\d{1,13}$/.test(text) && !/^\d{1,3}(?:\.\d{3}){1,4}$/.test(text)) return undefined;
  const amount = Number(text.replaceAll(".", ""));
  return amount <= 9_999_999_999_999 ? amount : undefined;
}

export function labSaleLabel(row: LabProductPrice) {
  if (row.productActive === false) return "Ngừng bán";
  if (row.sellingPriceOverride != null) return "Cần đối chiếu giá cũ";
  return row.effectiveSellingPrice === null ? "Chưa có giá bán" : formatVnd(row.effectiveSellingPrice);
}

/** Dữ liệu thô từ PostgREST: lab_services + embed print_products */
export type LabPriceRowInput = {
  id: string;
  lab_id: string;
  item_name: string;
  cost_price: number | null;
  product_id: string | null;
  selling_price_override: number | null;
  updated_at: string | null;
  print_products: {
    sku: string | null;
    name: string | null;
    specification?: string | null;
    unit?: string | null;
    default_selling_price: number | null;
    active: boolean | null;
    deleted_at?: string | null;
  } | null;
};

export function mapLabPriceRow(row: LabPriceRowInput): LabProductPrice {
  const product = row.print_products;
  const costPrice = row.cost_price == null ? null : Number(row.cost_price);
  const productActive = product?.deleted_at ? false : product?.active ?? null;
  const sellingPriceOverride = row.selling_price_override == null ? null : Number(row.selling_price_override);
  // Dữ liệu cũ bất ngờ xuất hiện: không báo giá sai, không xóa hay dùng lại override.
  const effectiveSellingPrice = productActive && sellingPriceOverride === null && product?.unit?.trim() && product.specification?.trim() && product.default_selling_price != null
    ? Number(product.default_selling_price) : null;

  return {
    labServiceId: row.id,
    labId: row.lab_id,
    itemName: row.item_name,
    productId: row.product_id,
    sku: product?.sku ?? null,
    productName: product?.name ?? null,
    specification: product?.specification ?? null,
    unit: product?.unit ?? null,
    costPrice,
    sellingPriceOverride,
    effectiveSellingPrice,
    margin: effectiveSellingPrice !== null && costPrice !== null ? effectiveSellingPrice - costPrice : null,
    productActive,
    updatedAt: row.updated_at,
  };
}

// Giữ nguyên tên dịch vụ; chuẩn hóa chỉ để tìm kiếm, không suy ra hay gán SKU.
function normalizePriceSearch(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/đ/g, "d").replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1x").trim();
}

function filterPriceItems<T>(items: T[], search: string, label: (item: T) => string) {
  const query = normalizePriceSearch(search);
  if (!query) return items;
  const terms = query.split(/\s+/).map((term) =>
    /^\d+x\d+$/.test(term) ? new RegExp(`(?:^|[^\\d.,])${term}(?!\\d|[.,]\\d)`) : term,
  );
  return items.filter((item) => {
    const text = normalizePriceSearch(label(item));
    return terms.every((term) => typeof term === "string" ? text.includes(term) : term.test(text));
  });
}

export function filterLabPrices(rows: LabProductPrice[], search: string) {
  return filterPriceItems(rows, search, (row) => [row.specification, row.productName, row.itemName, row.sku].join(" "));
}

export function filterPrintProducts(products: PrintProduct[], search: string) {
  return filterPriceItems(products, search, (product) => [product.sku, product.name, product.specification, product.unit].join(" "));
}

export type { LabProductPrice };
