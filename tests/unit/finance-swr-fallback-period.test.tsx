import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig, default as realUseSWR } from "swr";
import { cacheKeys } from "@/lib/swr";

describe("Finance SWR fallbackData period isolation", () => {
  test("real SWR isolates fallbackData when restricted to initial key vs leaks when unconditional", () => {
    const novData = { period: "2026-11", total: 10_200_000 };
    const initialKey = cacheKeys.financeReceipts(1, 11, 2026);
    const octKey = cacheKeys.financeReceipts(1, 10, 2026);
    const page2Key = cacheKeys.financeReceipts(2, 11, 2026);
    const filteredKey = `${initialKey}&type=contract_payment`;

    function Probe({ swrKey, guarded }: { swrKey: string; guarded: boolean }) {
      const isInitial = swrKey === initialKey;
      const { data } = realUseSWR(
        swrKey,
        null,
        (!guarded || isInitial) ? { fallbackData: novData } : undefined,
      );
      return <div>{data ? `${data.period}:${data.total}` : "LOADING"}</div>;
    }

    const renderKey = (swrKey: string, guarded: boolean) =>
      renderToStaticMarkup(
        <SWRConfig value={{ provider: () => new Map() }}>
          <Probe swrKey={swrKey} guarded={guarded} />
        </SWRConfig>,
      );

    // Unconditional leaks November data into October
    expect(renderKey(octKey, false)).toContain("2026-11:10200000");

    // Guarded keeps SSR data on initial key and isolates month/page/type changes
    expect(renderKey(initialKey, true)).toContain("2026-11:10200000");
    expect(renderKey(octKey, true)).toContain("LOADING");
    expect(renderKey(page2Key, true)).toContain("LOADING");
    expect(renderKey(filteredKey, true)).toContain("LOADING");
  });

  test("source guards in receipts/ledger/budget/salaries never pass unconditional initialData fallback", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

    const receipts = read("components/finance/receipts/receipts-client.tsx");
    expect(receipts).toContain("isInitialListKey && initialData ? { fallbackData: initialData } : undefined");
    expect(receipts).toContain("isInitialStatsKey && initialStats ? { fallbackData: initialStats } : undefined");
    expect(receipts).not.toContain("data || initialData");

    const ledger = read("components/finance/cashflow/ledger-client.tsx");
    expect(ledger).toContain("isInitialKey ? { fallbackData: initialLedger } : undefined");
    expect(ledger).not.toContain("data || initialLedger");

    const budget = read("components/finance/budget/budget-client.tsx");
    expect(budget).toContain("isInitialKey ? { fallbackData: initialData } : undefined");
    expect(budget).not.toContain("data || initialData");

    const salaries = read("components/finance/salaries/salaries-client.tsx");
    expect(salaries).toContain("isInitialKey ? { fallbackData: initialData } : undefined");
    expect(salaries).not.toContain("data || initialData");
  });
});
