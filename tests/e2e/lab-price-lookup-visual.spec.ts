import { test, expect, type Page } from "@playwright/test";

/**
 * Visual smoke cho T-20261112 (lab catalog pricing).
 *
 * Không seed user, không ghi DB — spec §7 cấm E2E seed trên DB dev/prod dùng chung.
 * Cần credential thật trong env:
 *   E2E_LAB_EMAIL=...  E2E_LAB_PASSWORD=...
 *
 *   npx playwright test -c playwright.lab.config.ts
 * Trỏ PLAYWRIGHT_BASE_URL tới app đã chạy; không dùng config E2E mặc định.
 *
 * Không có env → skip toàn bộ (không fail CI).
 */

const EMAIL = process.env.E2E_LAB_EMAIL;
const PASSWORD = process.env.E2E_LAB_PASSWORD;

const VIEWPORTS = [
  { name: "phone-375", width: 375, height: 812 },
  { name: "phone-390", width: 390, height: 844 },
  { name: "phone-500", width: 500, height: 900 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "tablet-1023", width: 1023, height: 768 },
  { name: "desktop-1366", width: 1366, height: 900 },
];

async function login(page: Page) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(EMAIL as string);
  await page.locator('input[name="password"]').fill(PASSWORD as string);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard$/, { timeout: 60_000 });
}

test.describe("Lab tra giá — responsive", () => {
  test.skip(!EMAIL || !PASSWORD, "Thiếu E2E_LAB_EMAIL / E2E_LAB_PASSWORD");
  test.setTimeout(120_000);

  for (const vp of VIEWPORTS) {
    test(`${vp.name}: tra giá một chạm trong app shell`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await login(page);
      await page.goto("/printing");

      const entry = page.getByRole("link", { name: "Tra giá in", exact: true });
      await expect(entry).toBeInViewport();
      expect((await entry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await entry.click();
      await expect(page).toHaveURL(/\/printing\/labs\?view=prices$/);

      const lookup = page.getByRole("region", { name: "Tra giá in" });
      const search = lookup.getByRole("searchbox");
      await expect(search).toBeInViewport();
      await expect(lookup.getByRole("link", { name: "Quản lý Lab" })).toHaveAttribute("href", "/printing/labs");
      const rows = lookup.getByRole("list", { name: "Bảng giá in" }).getByRole("listitem");
      await expect(rows.first()).toBeVisible();
      if (vp.width === 390) {
        // Dòng chỉ có giá vốn không chứng minh được luồng báo giá thực tế.
        await expect(lookup.getByTestId("lab-sale-price").first(), "Cần ít nhất một giá bán thật đã xác nhận SKU").toBeAttached();
        const header = page.getByRole("banner");
        await expect(header.getByRole("heading", { name: "Tra giá in", exact: true })).toBeVisible();
        await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
        const row = await rows.nth(1).boundingBox();
        const nav = await page.getByRole("navigation").filter({ visible: true }).last().boundingBox();
        expect(row!.y + row!.height).toBeLessThanOrEqual(nav!.y);
      }
      const overflow = await page.evaluate(() => {
        const main = document.getElementById("main-scroll");
        return Math.max(document.documentElement.scrollWidth - innerWidth, main ? main.scrollWidth - main.clientWidth : 0);
      });
      expect(overflow).toBeLessThanOrEqual(1);

      await search.fill("khong-co-ket-qua-83319");
      await expect(lookup.getByText("Không tìm thấy kích thước hoặc sản phẩm phù hợp.")).toBeVisible();
      const clear = lookup.getByRole("button", { name: "Xóa tìm kiếm", exact: true }).first();
      expect((await clear.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await clear.press("Enter");
      await expect(search).toBeFocused();
      await expect(rows.first()).toBeVisible();
      if (vp.width < 1024) {
        await search.blur();
        const bottomNav = page.getByRole("navigation").filter({ visible: true }).last();
        await expect(bottomNav).toBeVisible();
        await page.locator("#main-scroll").evaluate((main) => main.scrollTo({ top: main.scrollHeight, behavior: "instant" }));
        const last = await rows.last().boundingBox();
        const nav = await bottomNav.boundingBox();
        expect(last!.y + last!.height).toBeLessThanOrEqual(nav!.y);
        await page.getByRole("link", { name: "Quay lại Xưởng in" }).click();
        await expect(page.getByRole("banner").getByRole("button", { name: "Tìm kiếm", exact: true })).toBeVisible();
      }
    });
  }

  test("PC: modal giá căn giữa, thấy tám dòng và giữ thanh tìm khi cuộn", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await login(page);
    await page.goto("/printing/labs");
    const opener = page.getByRole("button", { name: "Bảng giá dịch vụ", exact: true }).first();
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Bảng giá dịch vụ" });
    await expect(dialog.getByRole("columnheader", { name: "Giá Studio bán khách" })).toBeVisible();
    const panel = await dialog.boundingBox();
    expect(panel!.width).toBeGreaterThanOrEqual(1000);
    expect(Math.abs(panel!.x + panel!.width / 2 - 683)).toBeLessThanOrEqual(4);
    const rows = dialog.getByTestId("lab-service-row");
    await expect(rows.nth(7)).toBeVisible();
    const viewport = dialog.locator("table").locator("..");
    const eighth = await rows.nth(7).boundingBox();
    const clip = await viewport.boundingBox();
    expect(eighth!.y + eighth!.height).toBeLessThanOrEqual(clip!.y + clip!.height);
    const search = dialog.getByRole("searchbox");
    const beforeScroll = await search.boundingBox();
    await viewport.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect(dialog.getByRole("columnheader", { name: "Giá Lab thu" })).toBeInViewport({ ratio: 1 });
    expect((await search.boundingBox())?.y).toBeCloseTo(beforeScroll!.y, 0);
    const serviceName = await rows.first().getByRole("heading").innerText();
    await search.fill(serviceName);
    const edit = rows.first().getByRole("button", { name: "Sửa giá Lab" });
    await edit.click();
    const form = dialog.getByRole("form", { name: /Sửa dịch vụ/ });
    await expect(form.getByLabel("Giá Lab thu (VND)")).toBeFocused();
    await expect(form.getByLabel("Giá Lab thu (VND)")).toHaveValue(/^\d[\d.]*$/);
    await form.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(edit).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("PC: phân biệt giá SKU hiện tại và giá mới, không ghi dữ liệu", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await login(page);
    await page.goto("/printing/labs");
    await page.getByRole("button", { name: "Danh mục SKU", exact: true }).click();
    const catalog = page.getByRole("dialog", { name: "Danh mục SKU" });
    const row = catalog.getByRole("article").filter({ has: page.getByRole("button", { name: "Sửa giá bán", exact: true }) }).first();
    await expect(row.getByText(/^Giá hiện tại: .+ VND \/ .+$/)).toBeVisible();
    await row.getByRole("button", { name: "Sửa giá bán", exact: true }).click();
    const form = row.getByRole("form", { name: "Sửa giá bán SKU" });
    const price = form.getByLabel("Giá mới (VND)");
    const current = await row.getByText(/^Giá hiện tại:/).innerText();
    await expect(price).toHaveValue(current.split(" VND")[0].replace("Giá hiện tại: ", ""));
    await price.fill("");
    await expect(form.getByRole("button", { name: "Lưu giá bán" })).toBeDisabled();
    await price.pressSequentially("1000000");
    await expect(price).toHaveValue("1.000.000");
    await price.press("Backspace");
    await expect(price).toHaveValue("100.000");
    await price.fill("0");
    await expect(form.getByRole("checkbox", { name: /Xác nhận lưu.+0 đồng/ })).not.toBeChecked();
    await form.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(form).toHaveCount(0);
  });
});
