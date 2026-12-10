import { renderToStaticMarkup } from "react-dom/server";
import PrintingListPage from "@/components/printing/printing-list-page";
import LabListPage from "@/components/printing/labs/lab-list-page";
import LabQuotePage from "@/components/printing/labs/lab-quote-page";
import { filterLabPrices, mapLabPriceRow } from "@/lib/printing/lab-pricing";

jest.mock("next/dynamic", () => () => () => null);
jest.mock("@/app/actions/lab-queries", () => ({}));
jest.mock("@/app/actions/lab-mutations", () => ({}));
jest.mock("@/app/actions/printing-queries", () => ({}));
jest.mock("@/app/actions/printing-mutations", () => ({}));
jest.mock("@/lib/cache-invalidation", () => ({}));
jest.mock("@/hooks/usePrintingFilters", () => ({
  usePrintingFilters: () => ({ filters: { status: "all", labId: "all", paymentStatus: "all", page: 1 } }),
}));
jest.mock("next/navigation", () => ({ usePathname: () => "/printing" }));

describe("Lối vào tra giá Lab trên điện thoại", () => {
  it("tách tra giá một chạm khỏi quản lý Lab", () => {
    const html = renderToStaticMarkup(<PrintingListPage />);
    expect(html).toMatch(/<a[^>]*href="\/printing\/labs\?view=prices"[^>]*>Tra giá in<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/printing\/labs"[^>]*>Quản lý Lab<\/a>/);
    expect(html).not.toMatch(/<div class="hidden lg:[^"]*"><a[^>]*href="\/printing\/labs/);
  });

  it("trang quản lý còn lối tra giá và chỉnh danh mục riêng", () => {
    const html = renderToStaticMarkup(<LabListPage initialLabs={[]} />);
    expect(html).toContain('href="/printing/labs?view=prices"');
    expect(html).toContain("Danh mục SKU");
  });

  const base = {
    id: "service", lab_id: "lab", item_name: "In lụa", cost_price: 5200,
    product_id: "product", selling_price_override: null, updated_at: null,
    print_products: { sku: "LUA-1318", name: "Ảnh lụa", specification: "13 × 18 cm", unit: "tấm", default_selling_price: 0, active: true },
  };
  const rows = [
    mapLabPriceRow(base),
    mapLabPriceRow({ ...base, id: "legacy", item_name: "13x18 Mika", product_id: null, print_products: null }),
  ];

  it.each(["13x18", "13 × 18", "13 X 18"])("tìm '%s' trong cả quy cách và tên dịch vụ cũ", (term) => {
    expect(filterLabPrices(rows, term)).toEqual(rows);
    expect(filterLabPrices(rows, `${term} lua`)).toEqual([rows[0]]);
  });

  it("hiện sẵn ô tìm và giá: 0 khác chưa thiết lập, không có nút sửa", () => {
    const html = renderToStaticMarkup(<LabQuotePage labs={[{ id: "lab", lab_name: "Lab A" }]} firstPrices={{ success: true, data: rows }} />);
    expect(html).toContain("Tìm kích thước, sản phẩm hoặc SKU");
    expect(html).toContain("13 × 18 cm");
    expect(html).toContain('data-testid="lab-sale-price"');
    expect(html).toContain(">0 VND<");
    expect(html).toContain("Chưa có giá bán");
    expect(html).not.toMatch(/role="combobox"|Sửa giá/);
    expect(filterLabPrices(rows, "LUA-1318")).toEqual([rows[0]]);
    expect(filterLabPrices(rows, "999x999")).toEqual([]);
    expect(filterLabPrices(rows, "3x18")).toEqual([]);
    expect(filterLabPrices(rows, "13x1")).toEqual([]);
  });

  it("SKU đã xóa không thể hiện như giá đang bán", () => {
    const row = mapLabPriceRow({ ...base, print_products: { ...base.print_products, deleted_at: "2026-11-12" } });
    const html = renderToStaticMarkup(<LabQuotePage labs={[{ id: "lab", lab_name: "Lab A" }]} firstPrices={{ success: true, data: [row] }} />);
    expect(html).toContain("Ngừng bán");
    expect(html).not.toContain('data-testid="lab-sale-price"');
    expect(html).not.toContain(">0 VND<");
  });
});
