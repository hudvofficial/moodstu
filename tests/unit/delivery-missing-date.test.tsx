import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

let mockCurrentEvent: { event_type: string; status?: string; event_date: string | null } | null = null;
let capturedUpdatePayload: Record<string, unknown> | null = null;

jest.mock("@/lib/auth_utils", () => ({
  requireContractDestructiveAccess: jest.fn(async () => undefined),
  requireContractWriteAccess: jest.fn(async () => undefined),
  withAuth: jest.fn(async (fn: (supabase: unknown, userId: string) => Promise<unknown>) => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: mockCurrentEvent, error: null }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          capturedUpdatePayload = payload;
          return {
            eq: () => ({
              neq: async () => ({ error: null }),
              select: () => ({
                single: async () => ({
                  data: {
                    id: "ev-1",
                    contract_id: "c-1",
                    event_type: mockCurrentEvent?.event_type ?? "giao_san_pham",
                    sort_order: 4,
                    event_date: payload.event_date ?? mockCurrentEvent?.event_date ?? null,
                    deadline: null,
                  },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    };
    try {
      const data = await fn(supabase, "user-1");
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }),
}));

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/audit", () => ({ fireAuditLog: jest.fn() }));
jest.mock("@/lib/contract-event-google-sync", () => ({
  deleteContractEventFromGoogle: jest.fn(),
  syncContractEventToGoogle: jest.fn(),
}));
jest.mock("@/lib/supabase/server", () => ({ createAdminClient: jest.fn() }));
jest.mock("@/lib/server-cache-invalidation", () => ({ invalidateContractPaths: jest.fn() }));
jest.mock("@/components/ui/tier-switch", () => ({
  TierSwitch: ({ phone }: { phone: React.ReactNode }) => <>{phone}</>,
}));

import { updateContractEvent, updateEventStatus } from "@/app/actions/contract-event-actions";
import { DebtAgingCard } from "@/components/finance/debts/debt-aging-card";

describe("Delivery event missing date guard & aging display", () => {
  beforeEach(() => {
    mockCurrentEvent = null;
    capturedUpdatePayload = null;
  });

  test("updateEventStatus auto-fills VN today when completing giao_san_pham without event_date", async () => {
    mockCurrentEvent = { event_type: "giao_san_pham", event_date: null };
    const res = await updateEventStatus("ev-1", "hoan_thanh");
    expect(res.success).toBe(true);
    expect(capturedUpdatePayload?.status).toBe("hoan_thanh");
    expect(String(capturedUpdatePayload?.event_date)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("updateEventStatus preserves existing event_date on giao_san_pham", async () => {
    mockCurrentEvent = { event_type: "giao_san_pham", event_date: "2026-10-01" };
    const res = await updateEventStatus("ev-1", "hoan_thanh");
    expect(res.success).toBe(true);
    expect(capturedUpdatePayload?.event_date).toBeUndefined();
  });

  test("updateContractEvent rejects clearing event_date on completed giao_san_pham", async () => {
    mockCurrentEvent = { event_type: "giao_san_pham", status: "hoan_thanh", event_date: "2026-10-01" };
    const res = await updateContractEvent("ev-1", { event_date: null });
    expect(res.success).toBe(false);
    expect(res.error).toContain("bắt buộc có ngày giao");
    expect(capturedUpdatePayload).toBeNull();
  });

  test("DebtAgingCard renders delivered_no_date bucket only when > 0", () => {
    const htmlWith = renderToStaticMarkup(
      <DebtAgingCard
        stats={{
          receivable: 4800000,
          payable: 0,
          overdue: 4800000,
          net_debt: 4800000,
          aging: {
            not_due: 0,
            delivered_no_date: 1500000,
            days_1_30: 0,
            days_31_60: 0,
            days_61_90: 0,
            over_90: 3300000,
          },
        }}
      />
    );
    expect(htmlWith).toContain("Đã giao, thiếu ngày (cần đối chiếu)");

    const htmlWithout = renderToStaticMarkup(
      <DebtAgingCard
        stats={{
          receivable: 3300000,
          payable: 0,
          overdue: 3300000,
          net_debt: 3300000,
          aging: { not_due: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 3300000 },
        }}
      />
    );
    expect(htmlWithout).not.toContain("Đã giao, thiếu ngày (cần đối chiếu)");
  });
});
