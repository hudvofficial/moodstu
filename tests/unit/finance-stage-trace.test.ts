import { headers } from "next/headers";
import { getFinanceAdvancedIntelligence, getFinanceIntelligence } from "@/app/actions/finance-intelligence-queries";
import { requireFinanceAccess, withAuth } from "@/lib/auth_utils";

jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("@/lib/auth_utils", () => ({ withAuth: jest.fn(), requireFinanceAccess: jest.fn() }));
jest.mock("@/lib/action-profiler", () => ({ profileAction: (_label: string, run: () => unknown) => run() }));

test("Finance trace preserves reads and permission, logs only requested aggregate timings", async () => {
  const select = jest.fn().mockResolvedValue({ count: 1, error: null });
  const rpc = jest.fn().mockResolvedValue({ data: { value: "fixture-private" }, error: null });
  const db = { from: () => ({ select }), rpc };
  const get = jest.fn().mockReturnValue("1");
  jest.mocked(headers).mockResolvedValue({ get } as unknown as Awaited<ReturnType<typeof headers>>);
  jest.mocked(requireFinanceAccess).mockResolvedValue(undefined);
  jest.mocked(withAuth).mockImplementation(async run => {
    try {
      return { success: true, data: await run(db as never, "fixture-actor") };
    } catch {
      return { success: false, error: "denied" };
    }
  });
  const log = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(await getFinanceIntelligence()).toEqual({ success: true, data: { value: "fixture-private" } });
    expect(select).toHaveBeenCalledTimes(9);
    expect(select).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(await getFinanceAdvancedIntelligence(12, 2026)).toHaveProperty("success", true);
    expect(rpc).toHaveBeenLastCalledWith("get_finance_advanced_intelligence", { p_month: 12, p_year: 2026 });
    expect(log.mock.calls.map(([msg]) => msg)).toEqual([
      expect.stringMatching(/^\[finance-stage\] critical \{"authSetupMs":\d+,"permissionMs":\d+,"basisMs":\d+,"rpcMs":\d+\}$/),
      expect.stringMatching(/^\[finance-stage\] advanced \{"authSetupMs":\d+,"permissionMs":\d+,"rpcMs":\d+\}$/),
    ]);
    get.mockReturnValue(null);
    await getFinanceIntelligence();
    expect(log).toHaveBeenCalledTimes(2);
    get.mockReturnValue("1");
    jest.mocked(requireFinanceAccess).mockRejectedValueOnce(new Error("denied"));
    expect(await getFinanceIntelligence()).toEqual({ success: false, error: "denied" });
    expect(select).toHaveBeenCalledTimes(18);
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});
