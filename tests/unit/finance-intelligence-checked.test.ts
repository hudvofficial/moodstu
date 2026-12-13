import { getFinanceIntelligence } from "@/app/actions/finance-intelligence-queries";
import { requireFinanceAccess, withAuth, withAuthRead } from "@/lib/auth_utils";

jest.mock("@/lib/auth_utils", () => ({
  withAuth: jest.fn(),
  withAuthRead: jest.fn(),
  requireFinanceAccess: jest.fn(),
}));
jest.mock("@/lib/action-profiler", () => ({
  profileAction: (_label: string, run: () => unknown) => run(),
}));

describe("getFinanceIntelligence (checked single-RPC basis)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(requireFinanceAccess).mockResolvedValue(undefined);
  });

  function setupAuth(db: unknown) {
    jest.mocked(withAuthRead).mockImplementation(async (run) => {
      try {
        return { success: true, data: await run(db as never, "actor-1") };
      } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
      }
    });
  }

  test("gọi duy nhất RPC get_finance_intelligence_checked, không probe 9 bảng qua REST", async () => {
    const from = jest.fn();
    const payload = { health_score: 90, cashflow: { currentCash: 1000 } };
    const rpc = jest.fn().mockResolvedValue({ data: payload, error: null });
    setupAuth({ from, rpc });

    const res = await getFinanceIntelligence();

    expect(res).toEqual({ success: true, data: payload });
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_finance_intelligence_checked");
    expect(requireFinanceAccess).toHaveBeenCalledTimes(1);
    expect(withAuthRead).toHaveBeenCalledTimes(1);
    expect(withAuth).not.toHaveBeenCalled();
  });

  test("trả null khi DB không có dữ liệu ở cả 9 bảng cơ sở", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: null, error: null });
    setupAuth({ from: jest.fn(), rpc });

    expect(await getFinanceIntelligence()).toEqual({ success: true, data: null });
  });

  test("lỗi truy vấn DB không bị nuốt thành dữ liệu rỗng", async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: "57014", message: "statement timeout" },
    });
    setupAuth({ from: jest.fn(), rpc });

    expect(await getFinanceIntelligence()).toEqual({
      success: false,
      error: "statement timeout",
    });
  });

  test("từ chối sai quyền trước khi gọi RPC", async () => {
    const rpc = jest.fn();
    jest.mocked(requireFinanceAccess).mockRejectedValueOnce(new Error("Không có quyền truy cập tài chính"));
    setupAuth({ from: jest.fn(), rpc });

    expect(await getFinanceIntelligence()).toEqual({
      success: false,
      error: "Không có quyền truy cập tài chính",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
