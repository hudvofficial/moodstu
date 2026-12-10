import { linkLabServiceSku } from "@/app/actions/lab-mutations";
import { filterPrintProducts } from "@/lib/printing/lab-pricing";

const mockRpc = jest.fn();
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => mockRevalidate(...args) }));
jest.mock("@/lib/audit", () => ({}));
jest.mock("@/lib/auth_utils", () => ({
  withPrintingAccess: async (action: (client: { rpc: typeof mockRpc }, userId: string) => Promise<unknown>) => {
    try { return { success: true, data: await action({ rpc: mockRpc }, "verified-actor") }; }
    catch (error) { return { success: false, error: (error as Error).message }; }
  },
}));

const base = {
  lab_id: "10000000-0000-4000-8000-000000000001",
  service_id: "20000000-0000-4000-8000-000000000001",
  expected_updated_at: "2026-11-12T09:00:00.123456+00:00",
};
const draft = {
  mode: "new", sku: "LUA-13X18", name: "Ảnh lụa", specification: "13 × 18 cm", unit: "tấm", default_selling_price: 0,
};

beforeEach(() => jest.resetAllMocks());

it("tạo và gắn qua đúng một RPC, giá 0 hợp lệ, không gửi giá vốn hay actor từ client", async () => {
  mockRpc.mockResolvedValue({ data: "new-id", error: null });
  await expect(linkLabServiceSku({ ...base, actor_id: "untrusted", cost_price: 1, product: draft })).resolves.toEqual({ success: true, data: "new-id" });
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(mockRpc).toHaveBeenCalledWith("link_lab_service_sku", {
    p_lab_id: base.lab_id, p_service_id: base.service_id, p_expected_updated_at: base.expected_updated_at,
    p_actor_id: "verified-actor", p_new_product: draft,
  });
  expect(mockRevalidate).toHaveBeenCalledWith("/printing/labs");
});

it("gắn SKU có sẵn bằng đúng phiên bản giá đã chọn", async () => {
  mockRpc.mockResolvedValue({ data: "existing-id", error: null });
  const id = "20000000-0000-4000-8000-000000000002";
  await linkLabServiceSku({ ...base, product: { mode: "existing", id, updated_at: null } });
  expect(mockRpc).toHaveBeenCalledWith("link_lab_service_sku", expect.objectContaining({ p_product_id: id, p_product_updated_at: null }));
  expect(mockRpc.mock.calls[0][1]).not.toHaveProperty("p_new_product");
});

it.each([{ unit: "" }, { specification: " " }, { default_selling_price: "" }, { default_selling_price: -1 }])("chặn SKU mới không hợp lệ: %j", async (patch) => {
  await expect(linkLabServiceSku({ ...base, product: { ...draft, ...patch } })).resolves.toMatchObject({ success: false });
  expect(mockRpc).not.toHaveBeenCalled();
});

it("mã trùng không tự gắn và không báo thành công", async () => {
  mockRpc.mockResolvedValue({ data: null, error: { code: "23505" } });
  await expect(linkLabServiceSku({ ...base, product: draft })).resolves.toMatchObject({ success: false, error: expect.stringContaining("Mã SKU đã tồn tại") });
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(mockRevalidate).not.toHaveBeenCalled();
});

it("tìm theo kích thước và tên, không nhầm 3x18 với 13x18", () => {
  const product = { ...draft, id: "a", category: null, active: true };
  expect(filterPrintProducts([product], "13x18 lua")).toEqual([product]);
  expect(filterPrintProducts([product], "LUA-13X18")).toEqual([product]);
  expect(filterPrintProducts([product], "3x18")).toEqual([]);
});
