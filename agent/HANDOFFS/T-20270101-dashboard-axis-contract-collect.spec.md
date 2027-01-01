# Hiển thị nhãn trục tiền thu và nút Thu

Ngày 2027-01-01 · Codex · Bản gốc `81ad02a0`

## Phạm vi đã được yêu cầu

- Trên `/dashboard` dưới 1024 px, nhãn số triệu như `100tr` phải nằm trọn trong vùng biểu đồ Tiền thu theo tháng (két). Giữ nguyên bố cục thẻ, cách tính, dữ liệu, định dạng và giao diện desktop.
- Trên `/contracts/[id]` trong Kế hoạch thanh toán, chữ Thu của đợt tiếp theo phải đọc được ở trạng thái thường, hover và bấm. Giữ kích thước, vị trí, điều kiện hiển thị, mã đợt truyền cho thao tác thu và hành vi bàn phím. Không thay đổi màu dùng chung của toàn ứng dụng.
- Chỉ sửa hai thành phần hiển thị. Không ghi giao dịch, đổi quyền hay thay đổi dữ liệu. Lệnh phát hành v2.0.17 đã thực hiện ở lượt trước.

## Cách kiểm tra

Dùng trang dashboard có mốc tiền thu 88 triệu để sinh vạch 100tr và hợp đồng giả lập còn nợ với hai đợt chưa thu. Dựng bằng thành phần thật, CSS và phông chữ của ứng dụng. So hình trước và sau, đo mép nhãn SVG, khung thẻ, cột, kích thước nút, màu chữ và nền. Rê chuột vào rồi ra, thử chuột, bàn phím và chạm. Kiểm tra sát hai mốc responsive 768 và 1024 px. Chạy lint, kiểm tra hai module và build.

## Kết quả kiểm tra cục bộ

- `components/dashboard/revenue-chart.tsx` bỏ lề -15 px, để Recharts đo nhãn đã định dạng bằng `width="auto"`. Bỏ phần chiếm chỗ của vạch ẩn và giữ khoảng hở 6 px. Không chỉnh dữ liệu, nội dung nhãn hay thẻ bao.
- `components/contracts/detail/financial-dashboard.tsx` dùng màu cam đậm sẵn có của hệ thống cho nút Thu. Lớp `.text-interactive` ngoài tầng tiện ích từng ghi đè màu trắng khi hover. Cặp màu của nút hiện đổi cùng lúc, không còn khung hình chữ và nền cùng màu khi chuyển trạng thái. Giữ nguyên sự kiện, điều kiện và kích thước.
- Đã đối chiếu với chính mã gốc bằng Chromium và WebKit tại 320, 360, 375, 390, 430, 767, 768, 820, 934, 1023, 1024, 1280, 1440, 1600 và 1900 px. Ở 10 cỡ dưới 1024 px trên mỗi trình duyệt, chữ 100tr từ tràn trái 5,27 px chuyển thành nằm trong SVG 2,73 px trên Chromium và 1,73 px trên WebKit. Khung biểu đồ giữ kích thước. Với bộ dữ liệu này, điểm bắt đầu lưới cột giữ nguyên ở Chromium và xê dịch 1 px trên WebKit. Cả 5 cỡ desktop vẫn dùng biểu đồ desktop riêng.
- Trên mỗi trình duyệt, thêm 36 ca thay đổi dữ liệu ở bốn kích thước, gồm giá trị âm, số 0, không có quyền, nhãn đến 100000tr. Nhãn không bị cắt. Thử tooltip hiển thị 88.000.000 VND với CSS đã build.
- Đo 30 tổ hợp trình duyệt và chiều rộng. Khi hover, tương phản chữ Thu tăng từ 1:1 lên 4,66:1. Trạng thái thường, hover, giữ chuột, rời chuột đều thấy chữ. Nút và hàng thanh toán giữ kích thước, 9 điểm trong nút đều nhận tương tác. Thử thêm thao tác chạm, bấm, Enter, Space, trường hợp đã thu đủ, không có quyền thu, hủy hoặc thu một phần. Mã đợt trả về như mong đợi, không tạo phiếu.
- ESLint hai tệp, `npm run verify:contracts`, `npm run verify:dashboard`, `npm run verify:utf8`, 65/65 Jest trong bốn bộ drive-gallery-block, dashboard-desktop, contract-logic và payment-plans-collectable, `npm run build` gồm TypeScript, 41 trang và kiểm tra PWA đều đạt. Kiểm tra thêm CSS của bản build ở 390, 768, 1023, 1024, 1600 px trên cả hai trình duyệt.
- Môi trường kiểm là ứng dụng cục bộ có dữ liệu mẫu và màn hình mô phỏng. Không có biến môi trường Supabase nên hai script kiểm tra module bỏ qua truy vấn từ xa. Không thay đổi production. Vẫn có cảnh báo Recharts về kích thước khi khởi tạo ở chế độ phát triển như trước. Ở 320 px, tên đợt bên trái vẫn rút gọn theo bố cục cũ.

## Bổ sung theo yêu cầu ngày 2027-01-01

Chủ yêu cầu bỏ hai viền ở hàng đợt thanh toán tiếp theo và nút Thu. Dùng bóng nhẹ của hệ thống theo Lesson 64. Phạm vi chỉ gồm hai chuỗi lớp trong `components/contracts/detail/financial-dashboard.tsx`. So với bản đã sửa hover trước khi gỡ viền, giữ vị trí của các nhãn, vùng nhấn, kích thước hàng và trạng thái focus bàn phím. Kiểm trực quan và đo hộp, tọa độ nội dung, màu, CSS viền và bóng trong trình duyệt.

### Kết quả bỏ viền

Đã thay đúng hai khai báo lớp ở dòng 228 và 257. Hàng dùng `shadow-xs` (nâu 5%), nút dùng `shadow-sm` (nâu 6%). Bù 1 px ở mỗi cạnh hàng và mỗi bên nút bằng thang khoảng đệm Tailwind. Chiều cao nút giữ 32 px. Không thay API, điều kiện hiển thị, hành vi, màu hover hay quy tắc chung.

Kiểm lại bằng dữ liệu mẫu trong thẻ Tài chính thật ở 15 kích thước nêu trên bằng Chromium và WebKit. Trong từng trường hợp, dùng `getComputedStyle` đo bốn cạnh hàng và nút bằng 0 px, có bóng ngoài. Đối chiếu `getBoundingClientRect` của thẻ, hàng, các phần tử con và chữ nút với bản đã sửa hover. Cả 120 lượt đo (thường, hover, nhấn, rời chuột) khớp kích thước và vị trí bên trong thẻ. Chín điểm trong nút bấm được, thử kích hoạt bằng chạm, chuột và bàn phím. Lặp lại kiểm tra với CSS bản build ở 390, 768, 1023, 1024 và 1600 px trên cả hai trình duyệt, gồm cả focus bàn phím. Lint hai tệp, verify:contracts và verify:dashboard tĩnh, 65/65 Jest, build 41/41 trang và PWA đều đạt. Không sửa mã biểu đồ trong lần bỏ viền.
