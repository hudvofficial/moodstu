# T-20270101 · Dùng sidebar Home trên mọi trang desktop

Ngày 2027-01-01 · Codex · Mốc đối chiếu 45b3c5a3 (v2.0.18)

## Quyết định và phạm vi

Chủ dự án đã chọn sidebar Home phương án A làm chuẩn chung. Phạm vi này mở rộng riêng phần điều hướng trong T-20261231-dashboard-desktop-a. Dùng lại Sidebar của AppShell cho tất cả trang có sidebar, gồm trang con, màn hình làm việc và biểu mẫu. Màn hình in tràn trang, trang đăng nhập và trang công khai tiếp tục theo layout riêng.

Giữ nguyên nguồn quyền, danh sách module, thứ tự, đường dẫn, logic menu theo vai trò và prefetch, đăng xuất, thu gọn, header của từng trang và nội dung dashboard. Không thay đổi drawer, thanh dưới và menu Thêm của mobile. Không sửa dữ liệu, phiên bản hay triển khai production trong phạm vi này.

## Kế hoạch và tiêu chí kiểm

1. Lưu bản gốc để đối chiếu dưới cùng cỡ khung, phông Inter và dữ liệu thử cố định. Kiểm điểm gắn AppShell, điểm chuyển 1024/1280 và các route có chế độ đặc biệt.
2. Tách giao diện sidebar trong CSS của Home sang layout dùng chung, chỉ gắn vào sidebar desktop. Tách cờ nhận diện trang Tổng quan khỏi biến thể thanh điều hướng. Giữ riêng CSS nội dung và header của Home.
3. Đối chiếu các liên kết và trạng thái đang chọn khi đi trực tiếp hoặc chuyển trang. Kiểm admin, manager, sale, media, viewer, ẩn mục dành riêng cho mobile, nhãn khi thu gọn, thu/mở và vùng bấm cuối danh sách.
4. So ảnh Home và mobile với bản gốc, kiểm màn hình hẹp/thấp, drawer, menu Thêm, biểu mẫu, trang in và trang chi tiết hợp đồng. Kiểm tra mã, test đơn vị, build rồi ghi số liệu và giới hạn kiểm chứng.

## Nhật ký triển khai

Đã dựng bản đối chứng 45b3c5a3, đối chiếu nội dung 9 file với Git và mở được Home, trang hợp đồng mẫu, lịch trên Next cục bộ. Có 56 tệp page trong khu đăng nhập, 3 trang in tràn màn hình. Năm vai trò hiện đều có quyền dashboard. AppShell giữ nguyên chế độ trang, điều kiện drawer và header. Sidebar desktop dùng lại bộ lọc getDesktopModules(role) và tách kiểu dáng khỏi [data-dashboard].

Đã tách desktop-shell.css khỏi CSS trang Home, chỉ AppShell nạp stylesheet chung. Sidebar desktop và drawer có variant riêng. Giữ giao diện Home và dùng bóng trong cho các nét phân vùng sẵn có trên desktop. Kiểm ban đầu trên 1440×900 thấy nút thu gọn chênh 1px, đã bù khoảng cách mép phải và giữ chiều cao chân sidebar. Bản so ảnh tiếp theo tắt tùy chọn ẩn con trỏ của Playwright sau khi phát hiện nó ghi style vào ô tìm kiếm lúc React hydrate. Tiếp tục đối chiếu mobile và các vai trò trong môi trường tách dữ liệu.

Bản đầu đã qua 43 test trong 5 suite Jest và ESLint cho app-shell.tsx, sidebar.tsx và desktop-sidebar.test.tsx. 49 cặp ảnh Chromium và 49 cặp WebKit ở 320, 375, 390, 430, 767, 768, 820, 934, 1023px. Bao gồm Home, menu Thêm, chi tiết hợp đồng với FinancialDashboard, drawer của Moodie và sau cuộn, cộng drawer 4 vai trò còn lại ở 390px. Không có pixel khác, khác biệt liên kết, kích thước hay lỗi JavaScript trong lần chạy hoàn chỉnh. Kiểm bằng server loopback với mã thật cho shell, trang Home, thanh toán và dữ liệu cố định, không chạm DB.

Kiểm vùng bấm thực tế phát hiện logo Home vốn có phần giao 6px với nút thu gọn. Giữ nguyên vị trí và kích thước hiển thị, chỉ trừ thêm 8px khỏi vùng link mở rộng để chừa khoảng trống cho hiệu ứng hover. Build webpack đầu qua TypeScript, 41/41 trang tĩnh và verify-pwa. Phép đo header của trang Home ban đầu tính cả header.da-bar của chính nội dung Home nên đã tách hai loại header khi kiểm lại. Đang đối chiếu lại bản sau tinh chỉnh.

Đã kiểm 56 đường dẫn lấy từ app/(protected). Khi test trực tiếp, 53 route có đúng sidebar, 3 route print không có. Phép đo dùng khung AppShell với nội dung thay thế ngoài Home và thẻ thanh toán. Chờ networkidle giữa các lượt để WebKit tải xong chunk navigation-progress của dev server, sau đó cả hai trình duyệt có 0 lỗi. Ở 1280×640 vị trí cuối từng bị che, đã thu gọn khoảng cách ở chiều cao <=660. Khi height quá thấp phải cuộn, kiểm mục được chọn khi vào link thẳng và khi đổi chiều cao. ResizeObserver chỉ điều khiển nav của biến thể desktop, ngắt khi unmount. Qua đủ 18 bước thao tác mỗi trình duyệt sau điều chỉnh.

## Kết quả cuối

- Mỗi trình duyệt Chromium và WebKit đã mở độc lập 56 đường dẫn ứng với 56 tệp page của khu vực đăng nhập. 53 có sidebar và 3 trang in không có. Chạy liên tục trên dev server có lúc WebKit báo hủy tải chunk navigation-progress khi đổi tài liệu. Kiểm lại mỗi đường dẫn trong context mới, đợi tải xong chunk, kết quả 0 lỗi JavaScript và 0 sai lệch ở cả hai trình duyệt.
- 5 vai trò giữ nguyên đích điều hướng. Tính cả Tổng quan, admin và manager có 14 mục, sale có 5, media có 4 và viewer có 2. Trang không có mục tương ứng không tự tô sáng Tổng quan. Không đổi bảng quyền, route guard, prefetch của module và đăng xuất.
- Trên mỗi trình duyệt đã đo 15 cỡ desktop từ 1024 đến 2560px, gồm 41 trường hợp mở, thu gọn, tự thu gọn và 3.445 điểm bấm sau khi cuộn mục vào khung. Kiểm 18 bước thao tác gồm phím Enter, tab, logo, quay lại, chuyển trang khi thu gọn, mốc 1023/1024/1280, chiều cao 540, nhãn khi thu gọn, mô phỏng thu tiền và đăng xuất. Các bước đều đạt. Ở 1440×900 sidebar Home và Hợp đồng rộng 222px, thu gọn còn 76px. Vị trí các mục trùng nhau, màu đang chọn tùy từng trang.
- So với Home cũ, ở độ cao thông thường ảnh sidebar khác ở phần khử răng cưa của viền avatar đã đổi sang shadow. Ở chiều cao tối đa 660px giảm khoảng cách nhóm, ưu tiên để lộ mục cuối. Giữ cuộn riêng cho danh sách dài. Mobile và tablet dưới 1024px đã chạy lại sau sửa cuối. 98/98 cặp ảnh và vùng tương tác so với v2.0.18 khớp, không có pixel khác.
- Jest 43/43 trong 5 suite, ESLint tệp đổi, verify:utf8, verify:dashboard, verify:contracts, git diff --check và npm run build qua. TypeScript, 41/41 trang tĩnh và PWA đều qua. Kiểm manifest sau build xác nhận CSS sidebar ở layout chung của 56 đường dẫn, CSS nội dung Home chỉ ở dashboard.

## Cách kiểm lại và giới hạn

Chạy lệnh sau tại gốc worktree để kiểm tra quyền, nhãn, đường dẫn và chế độ hiển thị.

```powershell
npm test -- --runInBand --runTestsByPath tests/unit/desktop-sidebar.test.tsx tests/unit/dashboard-desktop.test.ts tests/unit/app-shell-route-mode.test.ts tests/unit/roles-matrix.test.ts tests/unit/drive-gallery-block.test.tsx
```

Để kiểm giao diện, mở trực tiếp trang con hợp đồng, lịch, khách hàng CRM, cài đặt và Home. Ở 1440×900 so vị trí logo, nút, 14 mục và footer của admin. Thu gọn, đổi trang rồi mở lại. Đổi chiều rộng 1280 → 1024 → 1023 để kiểm tự thu gọn rồi chuyển sang menu mobile. Đổi chiều cao từ 900 xuống 540 ở Moodie để kiểm mục đang chọn trong vùng cuộn. So mobile với mốc Git bằng cùng dữ liệu và font.

Phạm vi chạy thử là Next cục bộ, chưa phát hành. Đã dùng AppShell, Sidebar, Header, BottomNav, trang Home và FinancialDashboard thật với dữ liệu mẫu. Các đường dẫn khác dùng nội dung tối giản để kiểm khung điều hướng. Thử drawer bằng ngữ cảnh mở menu của Moodie. Không chạy API hoặc giao dịch production, kiểm Supabase từ xa đã bỏ qua, chưa thử thiết bị vật lý. Đã dừng hai máy chủ cục bộ và dọn hai bản sao ứng dụng kiểm thử.

## Tệp thay đổi

- `components/layout/app-shell.tsx`, `components/layout/sidebar.tsx`, `components/layout/desktop-shell.css`
- `components/dashboard/desktop/desktop.css`
- `tests/unit/desktop-sidebar.test.tsx` và bản ghi này.
