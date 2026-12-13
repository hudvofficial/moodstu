import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ setQueryData: jest.fn() }),
}));
jest.mock("@/lib/context/modal-context", () => ({
  useModal: () => ({ openModal: jest.fn() }),
}));

let mockGalleries: Array<Record<string, unknown>> = [];
let mockDeliveryDate: string | null = null;
let mockProgress = { selectedCount: 0, editedCount: 0, progress: 0 };

jest.mock("@/hooks/use-gallery-queries", () => ({
  useGalleriesQuery: () => ({ data: mockGalleries, isLoading: false }),
  useRetouchProgressQuery: () => ({ data: mockProgress }),
  useDeliveryDateQuery: () => ({ data: mockDeliveryDate }),
  useDeleteGalleryMutation: () => ({ mutate: jest.fn(), isPending: false }),
  useSyncGalleryMutation: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateDriveFolderUrlMutation: () => ({ mutate: jest.fn(), isPending: false }),
  galleryKeys: { list: (id: string) => ["galleries", id] },
}));

import DriveGalleryBlock from "@/components/contracts/detail/drive-gallery-block";
import FinancialDashboard from "@/components/contracts/detail/financial-dashboard";

describe("DriveGalleryBlock & FinancialDashboard UI polish", () => {
  it("renders centered CTA without redundant empty-state copy when no Drive link is linked", () => {
    mockGalleries = [];
    mockDeliveryDate = null;
    mockProgress = { selectedCount: 0, editedCount: 0, progress: 0 };

    const html = renderToStaticMarkup(<DriveGalleryBlock contractId="c-1" />);
    expect(html).toContain("File ảnh &amp; Drive");
    expect(html).toContain("Gắn link Google Drive");
    expect(html).not.toContain("Chưa có link Google Drive");
    expect(html).not.toContain("Tổng ảnh");
  });

  it("renders compact header summary, single-row desktop actions & mobile CTAs when linked", () => {
    mockGalleries = [
      {
        id: "g-1",
        title: "Thị Kem",
        access_url: null,
        folder_type: null,
        drive_folder_url: "https://drive.google.com/drive/folders/abc",
        status: "draft",
        shared_at: null,
        imageCount: 83,
        selectedCount: 0,
        hasPassword: false,
      },
      {
        id: "g-2",
        title: "Ảnh đã sửa",
        access_url: "/g/abc",
        folder_type: "da_sua",
        drive_folder_url: "https://drive.google.com/drive/folders/def",
        status: "shared",
        shared_at: "2026-11-27T00:00:00Z",
        imageCount: 18,
        selectedCount: 12,
        hasPassword: false,
      },
    ];
    mockDeliveryDate = "2026-11-27";
    mockProgress = { selectedCount: 12, editedCount: 9, progress: 75 };

    const html = renderToStaticMarkup(<DriveGalleryBlock contractId="c-1" />);
    expect(html).toContain("2 thư mục · 101 ảnh");
    expect(html).toContain("Thị Kem");
    expect(html).toContain("Gửi khách");
    expect(html).toContain("Đã gửi");
    expect(html).toContain("Xem gallery");
    expect(html).toContain("Tiến độ sửa ảnh");
    expect(html).not.toContain("Tổng ảnh");
  });

  it("shows 100% progress instead of 0% for 0 VND fully-discounted contracts", () => {
    const html = renderToStaticMarkup(
      <FinancialDashboard
        totalAmount={0}
        paidAmount={0}
        remainingAmount={0}
        discountAmount={750000}
        subtotal={750000}
      />,
    );
    expect(html).toContain("Đã thanh toán đầy đủ");
    expect(html).toContain("100%");
  });
});
