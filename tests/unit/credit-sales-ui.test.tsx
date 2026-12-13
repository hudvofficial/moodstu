import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CreditSalesDetail } from "@/components/inventory/credit-sales-detail";
import { CreditFilterBar, CreditGroupsTable, CreditStatsBar } from "@/components/inventory/credit-sales-controls";
import type { CreditSale, CreditView } from "@/lib/inventory-credit";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }),
}));

jest.mock("next/link", () => {
  return function MockLink({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
    return <a href={href} {...props}>{children}</a>;
  };
});

jest.mock("@/app/actions/inventory-credit-actions", () => ({
  writeInventoryCredit: jest.fn(),
}));

jest.mock("@/lib/cache-invalidation", () => ({
  invalidateFinanceAfterWrite: jest.fn(),
  invalidateInventoryAfterWrite: jest.fn(),
}));

const sampleSales: CreditSale[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    code: 101,
    item_name: "Thiệp Cưới HC308",
    quantity: 500,
    price: 1200,
    sold_on: "2026-12-01",
    due_on: "2026-12-10",
    due_status: "overdue",
    note: "Giao đợt 1",
    net_sale: 600000,
    collected: 200000,
    refunded: 0,
    remaining: 400000,
    to_refund: 0,
    collections: [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", date: "2026-12-05", amount: 200000, voided: false }],
    adjustments: [],
    refunds: [],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    code: 102,
    item_name: "Thiệp Cưới HD513",
    quantity: 200,
    price: 1000,
    sold_on: "2026-12-02",
    due_on: "2026-12-20",
    due_status: "closed",
    note: null,
    net_sale: 100000,
    collected: 150000,
    refunded: 0,
    remaining: 0,
    to_refund: 50000,
    collections: [],
    adjustments: [{ date: "2026-12-06", amount: 100000, returned: 100, restocked: 80, reason: "Trả hàng dư" }],
    refunds: [],
  },
];

const samplePeriod: NonNullable<CreditView["period"]> = {
  opening: 0,
  sold: 800000,
  reduction: 100000,
  collected: 350000,
  refund: 0,
  opening_refund: 0,
  closing_refund: 50000,
  closing: 400000,
};

describe("CreditSalesDetail & CreditSalesControls UI", () => {
  test("renders statement, overdue/refund actions for admin, and 44px touch receipt link", () => {
    const html = renderToStaticMarkup(
      <CreditSalesDetail
        customer="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        name="DV Hiền Lưu"
        phone="0909123456"
        today="2026-12-13"
        canAdjust={true}
        sales={sampleSales}
        period={samplePeriod}
        from="2026-12-01"
        to="2026-12-13"
      />,
    );

    expect(html).toContain("Bảng kê 01/12/2026 – 13/12/2026");
    expect(html).toContain("BT-101 · Thiệp Cưới HC308");
    expect(html).toContain("BT-102 · Thiệp Cưới HD513");
    expect(html).toContain("Thu theo đối tác");
    expect(html).toContain("Ghi hoàn tiền");
    expect(html).toContain("Giảm trừ / trả hàng");
    expect(html).toContain("Hủy phiếu nhập sai");
    expect(html).toContain("Xem phiếu");
    expect(html).toContain("min-h-11");
  });

  test("hides admin-only adjust/refund/void actions when canAdjust is false", () => {
    const html = renderToStaticMarkup(
      <CreditSalesDetail
        customer="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        name="DV Hiền Lưu"
        phone={null}
        today="2026-12-13"
        canAdjust={false}
        sales={sampleSales}
        period={null}
        from={null}
        to={null}
      />,
    );

    expect(html).not.toContain("Giảm trừ / trả hàng");
    expect(html).not.toContain("Ghi hoàn tiền");
    expect(html).not.toContain("Hủy phiếu nhập sai");
    expect(html).toContain("Thu nợ");
    expect(html).toContain("Đổi hẹn");
  });

  test("renders StatsBar metrics & polished empty state for partner list", () => {
    const statsHtml = renderToStaticMarkup(
      <CreditStatsBar
        totals={{ remaining: 0, overdue: 0, to_refund: 0, alerts: 0 }}
        activeFilter="active"
        path="/inventory/credit-sales"
        customer={null}
        search=""
      />,
    );
    expect(statsHtml).toContain("Phải thu");
    expect(statsHtml).toContain("Quá hạn");
    expect(statsHtml).toContain("Cần hoàn");
    expect(statsHtml).toContain("Cần nhắc");

    const filterHtml = renderToStaticMarkup(
      <CreditFilterBar
        path="/inventory/credit-sales"
        customer={null}
        filter="active"
        search=""
        from={null}
        to={null}
        today="2026-12-13"
        receipt={null}
      />,
    );
    expect(filterHtml).toContain("Còn nợ / cần hoàn");
    expect(filterHtml).toContain("Đã xong");
    expect(filterHtml).not.toContain("<input");

    const emptyHtml = renderToStaticMarkup(
      <CreditGroupsTable
        groups={[]}
        path="/inventory/credit-sales"
        hasActiveFilter={false}
        backHref="/inventory"
      />,
    );
    expect(emptyHtml).toContain("Chưa có công nợ bán thiệp");
    expect(emptyHtml).toContain("Về Kho vật tư");
  });
});
