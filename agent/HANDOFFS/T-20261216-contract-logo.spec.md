# T-20261216 — Giữ tỷ lệ logo, thu gọn cụm thông tin studio trên hợp đồng

**Trạng thái:** LIVE `eb5f73bb` trên `stu.moodwedding.com`; chủ duyệt mẫu 2 mm và yêu cầu đẩy `main` · **Gốc:** `9641a012` · Không đổi DB, thư viện hay luồng xuất file.

## 1. Mục tiêu
Trên bản xem trước, JPG, PDF A5 và hai bản in A4, logo không bị kéo ngang. Logo và ba dòng thông tin studio nằm gần nhau, giữ vạch ngăn. Không sửa chữ, dấu tiếng Việt, kiểu chữ, màu, số tiền hay khổ giấy.

## 2. Nguyên nhân
`html2canvas` vẽ ảnh theo chiều rộng và chiều cao thật của phần tử, không áp dụng `object-fit: contain` như trình duyệt. Ảnh vuông bị ép thành 19 × 12 mm. Khung ngoài giữ sẵn 22 mm ngay cả khi logo chỉ rộng 12 mm, để lại khoảng trắng bên trái vạch.

## 3. Thay đổi đề xuất
Chỉ sửa phần đầu `components/contracts/print/contract-template.tsx`:
- Cụm logo, vạch, thông tin: `gap: "2mm"` thay 2,5 mm. Giữ căn giữa theo chiều dọc.
- Khung logo: `flex: "none"` thay `0 0 22mm`. Giữ chiều cao 12 mm, chiều rộng theo ảnh.
- Ảnh: `maxWidth: "19mm", maxHeight: "12mm"` thay kích thước ép cứng và `objectFit`. Giữ nguồn ảnh, màu và văn bản thay thế.

## 4. Đối chứng trước khi sửa mã
Thử CSS tạm trên mẫu thật, dữ liệu giả, `renderContractExports` chạy cục bộ; không seed. Số đo khoảng cách tính từ nét phải logo Mood tới nét trái chữ trên JPG rộng 1120 px, gồm cả vạch ngăn.

| Mẫu ở 390 px | WebKit | Chromium |
|---|---|---|
| Gốc, nét logo | 126 × 82 px | 126 × 82 px |
| Giữ tỷ lệ nhưng chừa khung cũ, khoảng cách | 96 px | 96 px |
| Đề xuất, nét logo | 80 × 82 px | 80 × 81 px |
| Đề xuất, khoảng cách | 38 px | 39 px |

Ảnh nhúng trong PDF trùng từng byte với JPG. Mẫu thử một trang A5 148 × 210 mm. So với gốc, pixel thay đổi chỉ ở cụm đầu trang bên trái. Kiểm trực quan “ĐC: Sơn Thủy - Quảng Ngãi”, “Hợp đồng dịch vụ” và thân hợp đồng. Hai bản xem trước A4 trên Chromium 768/1023/1366 px đều có khoảng cách mỗi bên vạch 7,55 px CSS (2 mm), chân trang cách mép dưới 55,7 px. Đây là kết quả thử, chưa sửa mã ứng dụng hay kiểm trên thiết bị thật.

## 5. Nghiệm thu sau duyệt
- Chạy lại không ghi đè CSS: WebKit và Chromium 390 px, Chromium 768/1023/1366 px. Logo vuông, ngang, dọc lệch tỷ lệ phần nét dưới 4% do làm tròn pixel; khoảng cách logo Mood tới chữ 35–42 px trên ảnh rộng 1120 px. Kiểm hai bản A4 và vị trí chân trang.
- Đối chiếu dấu tiếng Việt trong JPG và PDF; chạy `npm run verify:utf8`, ESLint file đổi, Jest `tests/unit/pdf-export.test.ts`, `npm run verify:contracts` phần tĩnh, `npm run build`. Không chạy bộ E2E có ghi DB dùng chung.
- Ghi số đo sau sửa, gửi diff để duyệt riêng trước khi đẩy main.

## 6. Kết quả sau sửa
- Chỉ thay ba khai báo CSS trong `components/contracts/print/contract-template.tsx`. Đối chiếu UTF-8 nghiêm ngặt với `9641a012`: ngoài ba dòng trên, toàn bộ tệp giữ nguyên. `npm run verify:utf8` đạt.
- Dùng mẫu hợp đồng, hàm xuất thật, CSS và phông từ bản build, dữ liệu giả; không ghi đè CSS logo. WebKit và Chromium 375/390 px, Chromium 768/1023/1024/1366/1920 px. Thử thêm logo ngang và dọc trên cả hai trình duyệt ở 390 px. Tổng 13/13 JPG 1120 × 1588 px, 13/13 PDF một trang 148 × 210 mm, ảnh nhúng trùng từng byte với JPG. Cả 10 ca có mẫu đối chiếu đều khớp mẫu đã duyệt.
- Ở 390 px: nét logo Mood 80 × 82 px (WebKit) và 80 × 81 px (Chromium), cách chữ lần lượt 38 và 39 px. Sai lệch tỷ lệ phần nét từ 58,78% còn 0,81% và 2,06%; lớn nhất trên mọi logo thử 2,14%. Khác biệt ảnh trước/sau chỉ trong vùng x=47–495, y=47–144. Dấu tiếng Việt trên JPG và PDF hiển thị đúng.
- Hai bản A4 trên 5 chiều rộng Chromium từ 768 đến 1920 px: logo vuông, hai khoảng cách tới vạch đều 7,55 px CSS, chân trang còn 55,7 px. Năm ảnh chụp A4 trùng nhau.
- Jest `tests/unit/pdf-export.test.ts` 14/14; ESLint 0 lỗi, 0 cảnh báo; `next typegen`, `tsc --noEmit`, `verify:contracts` phần tĩnh và `npm run build` (Webpack, kiểm PWA) đạt. Không kết nối Supabase, chưa thử điện thoại hoặc máy in thật.

## 7. Nghiệm thu live (16/12/2026)
Vercel dpl_FM3JqC97KDydjcGi6NHc6hrBBH9h `READY`, thời gian dựng 192 s, sẵn sàng sau 3 phút gồm xếp hàng; `stu.moodwedding.com` trỏ đúng bản này.
- Trình duyệt Orca, khung 390 × 844, thiết bị di động, mở `/contracts/f15fa262-5090-4954-8e44-07f5ab3ff9b1/print?isExportMode=true` bằng tài khoản thật. Logo 512 × 512 hiển thị 29,02 × 29,02 px, lệch tỷ lệ 0%; mỗi bên vạch 2 mm; lệch tâm dọc 0,01 px; không tràn ngang; đủ chữ và dấu, không lỗi mã hoá; hai nút `Lưu ảnh`, `Lưu PDF`; không báo lỗi tạo file.
- Bấm `Lưu ảnh` tải `HOP-DONG-HĐ-2026-0083.jpg` (179.127 byte): 1120 × 1588 px, nét logo 80 × 81 px, lệch tỷ lệ 2,06% do làm tròn pixel, khoảng cách nét logo tới nét chữ 39 px. Bấm `Lưu PDF` tải `HOP-DONG-HĐ-2026-0083.pdf`: một trang 148 × 210 mm, ảnh nhúng trùng từng byte với JPG vừa tải. Ảnh đầu trang từ PDF hiển thị đúng “Hợp đồng dịch vụ”, “ĐC: Sơn Thủy - Quảng Ngãi”, số và ngày.
- Chưa kiểm trên điện thoại thật và máy in thật; bản A4 chỉ đo cục bộ trên CSS của bản build.
