import { renderToStaticMarkup } from "react-dom/server";
import PrintingListPage from "@/components/printing/printing-list-page";
import LabListPage from "@/components/printing/labs/lab-list-page";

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
  it("hiện liên kết Lab độc lập với nhóm thao tác desktop trên trang Xưởng in", () => {
    const html = renderToStaticMarkup(<PrintingListPage />);
    expect(html).toMatch(/<a(?=[^>]*href="\/printing\/labs")(?=[^>]*class="[^"]*btn-primary)[^>]*>Lab &amp; tra giá<\/a>/);
    expect(html).not.toMatch(/<div class="hidden lg:[^"]*"><a[^>]*href="\/printing\/labs"/);
  });

  it("hiện chữ Tra giá trên nút header Lab, không chỉ biểu tượng", () => {
    const html = renderToStaticMarkup(<LabListPage initialLabs={[]} />);
    expect(html).toMatch(/<button[^>]*aria-label="Tra giá xưởng in"[^>]*>.*<\/svg>Tra giá<\/button>/);
  });
});
