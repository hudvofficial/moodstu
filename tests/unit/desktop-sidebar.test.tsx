import { renderToStaticMarkup } from "react-dom/server";
import { Sidebar } from "@/components/layout/sidebar";
import { MODULES } from "@/lib/navigation";
import { canAccess, ROLES, type Role } from "@/types/roles";

let mockPathname = "/dashboard";
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
jest.mock("@/app/actions/auth", () => ({ logout: jest.fn() }));
jest.mock("@/lib/hooks/use-prefetch-on-hover", () => ({ usePrefetchOnHover: () => jest.fn() }));
jest.mock("@/lib/swr-persist", () => ({ clearSWRPersistCache: jest.fn() }));

function renderMenu(path: string, role: Role, variant: "desktop" | "drawer", collapsed = false) {
  mockPathname = path;
  const html = renderToStaticMarkup(
    <Sidebar variant={variant} role={role} userName="Admin" forcedCollapsed={collapsed} />,
  );
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  const links = nav.match(/<a\b[^>]*>/g) ?? [];
  const href = (link: string) => link.match(/href="([^"]+)"/)?.[1];
  return {
    html, nav,
    hrefs: links.map(href),
    current: links.filter(link => link.includes('aria-current="page"')).map(href),
  };
}

describe("Sidebar dùng chung của AppShell", () => {
  it.each(ROLES)("giữ menu theo quyền của %s trên Home, trang con và drawer", role => {
    const allowed = MODULES.filter(item => !item.mobileOnly && canAccess(role, item.id))
      .map(item => item.href);
    const home = renderMenu("/dashboard", role, "desktop");
    const chat = renderMenu("/moodie", role, "desktop");
    expect(home.hrefs).toEqual(["/dashboard", ...allowed]);
    expect(chat.hrefs).toEqual(home.hrefs);
    expect(home.current).toEqual(["/dashboard"]);
    expect(chat.current).toEqual(["/moodie"]);
    expect(renderMenu("/moodie", role, "drawer").hrefs).toEqual(allowed);
  });

  it.each([
    ["/contracts/abc", "/contracts"],
    ["/contracts/abc/gallery", "/contracts"],
    ["/crm/customers/abc", "/crm/leads"],
    ["/finance/salaries", "/finance"],
    ["/settings/studio", "/settings"],
  ])("chỉ đánh dấu đúng mục của %s", (path, href) => {
    expect(renderMenu(path, "admin", "desktop").current).toEqual([href]);
    expect(renderMenu(path, "admin", "desktop", true).current).toEqual([href]);
  });

  it("không chọn nhầm Tổng quan khi trang không có mục tương ứng", () => {
    expect(renderMenu("/admin/vendors", "admin", "desktop").current).toEqual([]);
  });

  it("giữ nhãn đầy đủ và tên truy cập khi thu gọn trên desktop", () => {
    const expanded = renderMenu("/calendar", "admin", "desktop");
    const compact = renderMenu("/calendar", "admin", "desktop", true);
    expect(expanded.html).toContain("desktop-sidebar");
    expect(expanded.nav).toContain(">Lịch làm việc</span>");
    expect(compact.hrefs).toEqual(expanded.hrefs);
    expect(compact.nav).toContain('aria-label="Tổng quan"');
    expect(compact.nav).toContain('aria-label="Lịch làm việc"');
    expect(compact.nav).toContain('title="Lịch làm việc"');
    expect(compact.html).toContain('aria-label="Mở rộng menu"');
  });

  it("drawer tiếp tục dùng tên ngắn và logo dẫn về Home", () => {
    const drawer = renderMenu("/calendar", "admin", "drawer");
    expect(drawer.html).not.toContain("desktop-sidebar");
    expect(drawer.html).not.toContain("data-collapsed");
    expect(drawer.html).toContain('href="/dashboard"');
    expect(drawer.nav).not.toContain("Tổng quan");
    expect(drawer.nav).toContain(">Lịch</span>");
    expect(drawer.current).toEqual(["/calendar"]);
  });
});
