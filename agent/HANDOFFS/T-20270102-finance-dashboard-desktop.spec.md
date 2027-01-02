# Bảng điều khiển tài chính trên desktop

Ngày 02/01/2027 · Codex · Chủ đã duyệt mockup Mood nâu kem ngày 02/01 và yêu cầu triển khai.

## Phạm vi

- Chỉ thay phần desktop của /finance/dashboard từ 1024 px. Dùng lại sidebar, toolbar và thành phần thẻ của Home. Không thêm viền thẻ. Giữ đường về /finance, tìm kiếm, thông báo, giao diện tối và luồng tạo phiếu đã có.
- Từ máy chủ, dùng lại các truy vấn tài chính đã xác thực và cache theo yêu cầu. Tiền mặt, duy trì quỹ, dự báo và tuổi nợ là hiện tại. Kỳ theo tháng áp dụng cho khoản chi, ngân sách và các báo cáo có kỳ. Giữ nhóm công nợ thực, bao gồm thiệp. Không tự chia khoản trong một nhóm. Không suy ra mức chi bình quân khi chưa có dữ liệu.
- Đủ bốn chỉ số, dự báo 7/14/30 ngày, tuổi nợ, ngân sách và phân bổ chi phí. Giữ các biểu đồ doanh thu và phân tích nâng cao ở phần sau. Giữ nguyên các thành phần cũ ở điện thoại, tablet và quy tắc C8. Không thay schema, RPC, đăng nhập, phân quyền hoặc cơ chế cập nhật số tiền.
- Không tăng phiên bản, không phát hành trong yêu cầu này.

## Kiểm chứng

- Đọc hợp đồng RPC và kiểm tra đối chiếu tổng hợp bằng kết nối chỉ đọc. Không chạy global setup e2e vì viết dữ liệu thử vào DB chung. Không tải khóa vào trình duyệt, không thử ghi phiếu.
- Dựng hai bản độc lập cho HEAD và thay đổi cùng dữ liệu. Đo và so ảnh ở điện thoại và tablet đến 1023 px. Kiểm tra desktop từ 1024 px, nhãn biểu đồ, menu, đổi kỳ, quyền và tình huống dữ liệu trống hoặc thiếu.
- Kiểm thử tính toán, lint file thay đổi, kiểm tra TypeScript, verify dashboard, build local và kiểm tra diff.

## Kết quả

Hoàn tất trong worktree `dashboard-desktop-a`, mốc trước sửa `b2868be0`. Bản desktop dùng các server action hiện hành. Hai bố cục dùng chung kết quả truy vấn theo request. Cổng quyền của layout, kiểm tra quyền trong server action và luồng nhập phiếu tiếp tục có hiệu lực. Màn hình giữ riêng thẻ tiền mặt, phải thu, chi tháng và thời gian duy trì quỹ. Khi chưa có chi bình quân, thẻ thời gian ghi “Chưa đủ dữ liệu”. Khoản chi chưa có ngân sách ghi “Chưa đặt”. Có trạng thái riêng cho lỗi tải và kỳ trống.

### File đã thay đổi

- `app/(protected)/finance/dashboard/{page,loading}.tsx` chọn giao diện, tải song song, chọn kỳ và giữ các báo cáo cũ.
- `components/layout/app-shell.tsx`, `components/dashboard/desktop/{toolbar,metrics}.tsx` dùng lại giao diện Home, tìm nhanh Ctrl+K, thông báo, chọn kỳ, điều hướng tạo phiếu và giao diện tối.
- `components/finance/dashboard/{aging-bars-chart.tsx,aging-rows.ts}` dùng chung định nghĩa nhóm công nợ. Nhóm chờ giao được tính tỷ trọng theo số tiền. Các nhóm thiếu ngày và công nợ thiệp giữ riêng theo dữ liệu trả về.
- `components/finance/dashboard/desktop/` gồm `amount.tsx`, `expenses.tsx`, `finance-panels.tsx`, `finance.css`, `forecast.tsx`, `insight.tsx`, `metrics.tsx`, `model.ts` và `skeleton.tsx`.
- `tests/unit/finance-dashboard-desktop.test.ts` thêm 9 ca. Ghi biên nhận trong tài liệu này và `../AGENT_WORKLOG.md`.

### Kết quả và cách kiểm lại

1. Chạy `npm run verify:dashboard` và `node --env-file=<đường-dẫn-env-cục-bộ> scripts/verify-dashboard.mjs` với kết nối chỉ đọc được phép. Cả kiểm tra mã nguồn lẫn truy vấn đọc từ xa đều đạt. Các RPC tổng hợp được đối chiếu qua GET. Số dư khớp giữa dự báo và tổng hợp. Tổng thực chi khớp cơ cấu theo kỳ trong sáu tháng. Không sử dụng khóa máy chủ ở trình duyệt.
2. Chạy `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath tests/unit/finance-dashboard-desktop.test.ts tests/unit/dashboard-desktop.test.ts tests/unit/finance-intelligence-checked.test.ts tests/unit/finance-intelligence-ui.test.tsx tests/unit/roles-matrix.test.ts`. Đạt 32/32 ca ở cả năm bộ. ESLint các file đổi, TypeScript noEmit, `git diff --check`, kiểm tra UTF-8, `npm run build` và kiểm tra PWA đạt.
3. Dùng hai ứng dụng Next cục bộ tách biệt cho HEAD và bản sửa, cùng một bộ số liệu tổng hợp đọc từ hệ thống thật. Giả lập vai trò ở biên xác thực. Kiểm tra admin và manager truy cập, sale, media, viewer bị chặn. Kiểm tra chuyển kỳ, giữ số dư hiện tại, tìm nhanh, cảnh báo, chi tiết bốn chỉ số và nhóm nợ, hai kiểu biểu đồ cho 7/14/30 ngày, điểm cuối, chú thích, nhóm chi, đường dẫn tạo phiếu, tối/sáng, thu gọn sidebar, 1023 ↔ 1024 px và lỗi dữ liệu. Chromium và WebKit đều đạt 44/44. Kiểm tra thêm 10 kích thước từ 1024 đến 1920 px với số dư âm, tên dài và nhiều nhóm giả lập, không thấy lỗi chồng lấn ở các phần đã đo.
4. So ảnh 375, 390, 430, 768, 820 và 1023 px ở đầu, sau cuộn 0,8 lần chiều cao và cuối trang. Đợi sự kiện cuộn và thanh tiêu đề ổn định trước khi chụp. Tất cả 36 cặp ảnh Chromium và WebKit trùng SHA-256. Phần chữ, vị trí 15 tiêu đề và liên kết trùng mốc cũ. Các ảnh bàn giao và `Mood-Finance-Desktop-QA.json` nằm trong thư mục hình của phiên, bên ngoài repo.

### Giới hạn kiểm chứng

Chưa đăng nhập bằng năm tài khoản thật, chưa thử máy vật lý hoặc ghi giao dịch. Không chạy global setup e2e vì tạo dữ liệu trên DB dùng chung. Recharts trong chế độ dev có cảnh báo kích thước lúc khởi tạo ở cả mốc cũ và mới, biểu đồ sau khi đo hiển thị được và không có lỗi JavaScript trong các lượt kiểm tra cuối. Đã đóng hai máy chủ, dọn hai thư mục ứng dụng thử cùng dữ liệu gốc tạm. Không thay đổi DB, quy tắc quyền, phiên bản hoặc production.

### Phạm vi phát hành được duyệt tiếp ngày 02/01/2027

Sau khi xem kết quả trên, chủ yêu cầu tăng phiên bản, commit, đẩy lên production và mở trình duyệt in-app để kiểm tra lại dữ liệu thật cùng giao diện mobile. Dùng patch 2.0.20 từ 2.0.19, tạo nhật ký bằng script của dự án. Phát hành qua main sau build và kiểm tra các tệp đổi. Đối chiếu phiên bản và số liệu trên tên miền thật, so với mốc mobile trước khi đẩy. Không ghi giao dịch hoặc thay đổi quyền. Kết quả sau push ghi trong sổ công việc của phiên để gắn với đúng mã commit đã phát hành.
