import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { TierSwitch } from "@/components/ui/tier-switch";
import { CustomersTable } from "@/components/crm/customers-table";
import CustomerFilters from "@/components/crm/customer-filters";
import CustomerStatsBar from "@/components/crm/customer-stats-bar";
import type { Customer, CustomerStats } from "@/types/crm";

describe("P2.2 CLS prevention — SSR responsive stability", () => {
  const sampleCustomer: Customer = {
    id: "cust-1",
    customer_code: "KH-2026-0001",
    full_name: "Nguyễn Minh Anh",
    phone: "0901234567",
    email: "minhanh@example.com",
    source: "facebook",
    tags: ["VIP"],
    created_at: "2026-12-01T00:00:00Z",
    wedding_date: "2026-12-20",
    bride_name: "Minh Anh",
    groom_name: "Quốc Bảo",
  } as Customer;

  it("CustomersTable renders semantic single-tree HTML on SSR (no TierSwitch blank frame)", () => {
    const html = renderToStaticMarkup(
      <CustomersTable customers={[sampleCustomer]} onView={jest.fn()} />,
    );
    expect(html).toContain('data-responsive-customers="single-tree"');
    expect(html).toContain("KH-2026-0001");
    expect(html).toContain("Nguyễn Minh Anh");
    expect(html).toContain("Hồ sơ Khách Hàng");
    expect(html).toContain("md:table-header-group");
  });

  it("CustomerFilters renders filter pills directly on SSR (no +40px mount shift)", () => {
    const html = renderToStaticMarkup(<CustomerFilters />);
    expect(html).toContain('aria-label="Nguồn"');
    expect(html).toContain('aria-label="Tags"');
  });

  it("CustomerStatsBar hides LTV TB below lg via CSS instead of JS hydration toggle", () => {
    const stats: CustomerStats = {
      total: 66,
      newThisMonth: 2,
      avgLifetimeValue: 5500000,
    } as CustomerStats;
    const html = renderToStaticMarkup(<CustomerStatsBar stats={stats} />);
    expect(html).toContain("Tổng KH");
    expect(html).toContain("Mới tháng");
    expect(html).toContain("LTV TB");
    expect(html).toContain("hidden lg:flex");
  });

  it("TierSwitch supports opt-in ssrPhone with md+ fallback placeholder while keeping default null", () => {
    const defaultHtml = renderToStaticMarkup(
      <TierSwitch phone={<div>PHONE</div>} desktop={<div>DESKTOP</div>} />,
    );
    expect(defaultHtml).toBe("");

    const ssrPhoneHtml = renderToStaticMarkup(
      <TierSwitch
        ssrPhone
        fallback={<div>PLACEHOLDER</div>}
        phone={<div>PHONE</div>}
        desktop={<div>DESKTOP</div>}
      />,
    );
    expect(ssrPhoneHtml).toContain('class="md:hidden"');
    expect(ssrPhoneHtml).toContain("PHONE");
    expect(ssrPhoneHtml).toContain('class="hidden md:block"');
    expect(ssrPhoneHtml).toContain("PLACEHOLDER");
    expect(ssrPhoneHtml).not.toContain("DESKTOP");
  });
});
