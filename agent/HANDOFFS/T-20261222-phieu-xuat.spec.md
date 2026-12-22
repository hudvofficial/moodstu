# 2026-12-22 | Codex | Chuẩn hóa mẫu phiếu xuất

Mục tiêu theo yêu cầu chủ dự án là một mẫu trình bày khi xem và in các phiếu. Rà thu, chi, lương, bán hàng/kho, hợp đồng và các đường xuất khác. Tách phần dùng chung, giữ các trường đặc thù, quyền hiện hành, mã và số tiền gốc. Không đổi schema, luồng dữ liệu hoặc thêm thư viện. Đối chiếu các đường in cũ, kích thước giấy, nhiều liên, nội dung dài và di động bằng dữ liệu giả lập cục bộ. Chạy test chọn lọc, lint và build. Tránh chạy e2e ghi vào DB chung theo AGENT_RULES §2b. Không push.


## Kiểm kê và quyết định trình bày

- Thu và chi có sáu mẫu khác nhau ở trang chi tiết, trang in và modal. Mã dự phòng thu dùng 3 hoặc 6 ký tự, A5 dọc và ngang lẫn nhau, nhãn K80 chỉ có trong nút. Phiếu cũ đóng dấu đã thu hoặc đã chi bất kể trạng thái. Kho, bán hàng, thu nợ và thanh toán hợp đồng sử dụng đường dẫn phiếu thu. Phiếu lương gọi in cả trang từ modal.
- Dùng một VoucherSheet với nhận diện studio, thông tin chứng từ, trường riêng theo nghiệp vụ, số tiền và chữ ký. A5 dọc một liên, hai liên cạnh nhau trên A4 ngang. Lương có bảng nhiều dòng dùng A4 dọc. Lấy trạng thái thực đang có, không suy ra chi tiền từ duyệt. Không thay hợp đồng, bảng kê công nợ, báo giá, nhãn QR vì là tài liệu riêng. Giữ thay đổi sẵn có trên nhánh fix/lab-mobile-header (2b25b57d).

Bổ sung đường in xuất kho cho giao dịch stock_out chưa có phiếu thu. Giữ in thu là hành động riêng, không dùng giá vốn làm giá bán.

Đã nối detail, print, modal thu/chi và phiếu lương vào VoucherSheet, tách mẫu kho kèm resolver in thu. Test resolver 12/12. TSC lần đầu phát hiện kiểu tên người thực hiện có thể null ở đợt bổ sung, đã đổi fallback sang undefined. Đang kiểm lại kiểu và PDF.

Kiểm tra trình duyệt lần đầu phát hiện CSS hidden làm trắng PDF. Đã đổi cơ chế ẩn sang style màn hình, PDF có đủ chữ. Kiểm tra lương 82 dòng phát hiện chữ ký rơi trang riêng, sẽ giữ nhóm thực lĩnh và chữ ký cùng trang.

Jest 4 suite đạt 60/60. Lần build đầu thành công. Lần TSC chạy song song khi Next xóa .next/types gặp TS6053, sẽ chạy riêng sau khi build. Nhóm số tiền và chữ ký trong cùng một khối để tránh tách phần cuối trên Chromium.

## 2026-12-22 | Codex | Kết quả chuẩn hóa phiếu
- Đã thay mẫu phân tán bằng VoucherSheet, VoucherField, VoucherPrint và VoucherPreview trong components/finance/vouchers. Thu, chi và xuất kho dùng A5 dọc một liên hoặc A4 ngang hai liên. Lương giữ bảng công và khổ A4 dọc. Trạng thái duyệt tách khỏi trả tiền. QR và bản in dùng chung mã thu, ngày theo múi giờ studio. Kho ưu tiên receipt_id hoặc payment đúng nguồn và bỏ giá vốn khỏi phiếu xuất. Không đổi dữ liệu lưu, API hay phân quyền.
- File liên quan gồm bốn page thu/chi và hai voucher-page trong app/(protected)/finance, bỏ hai print-actions trùng, các modal và client in trong components/finance/{receipts,expenses,salaries}, components/inventory/{inventory-list-client,transaction-history-table,order-details-drawer,inventory-print,inventory-print-actions,stock-out-preview} và tests/unit/{inventory-print,voucher-document}. Kế hoạch và phân tích ở agent/HANDOFFS/T-20261222-phieu-xuat.spec.md.
- Jest 4 suite 60/60 đạt, ESLint file đổi, TypeScript riêng, build Next lần đầu, kiểm PWA và git diff --check đạt. Bộ kiểm cục bộ ở ../tmp/voucher-qa-20261222. Chạy từ mood-studio theo thứ tự node ../tmp/voucher-qa-20261222/build.cjs, node ../tmp/voucher-qa-20261222/print.cjs, python -X utf8 ../tmp/voucher-qa-20261222/assert.py. Xác minh 12/12 PDF từ component thật trên Chromium 375/1280, ghi chú dài, lương 82 dòng, không in nền và kiểm riêng tổng tiền cùng chữ ký. Tập mẫu Mau-phieu-Mood.pdf 4 trang trong thư mục QA.
- Giới hạn: studio, dữ liệu nghiệp vụ, client DB được giả lập trong trình chạy cục bộ. Chưa thử tài khoản thật hay máy in vật lý. Không deploy, push hoặc ghi DB. Giữ nguyên việc khác trong cây làm việc.
- Bản cuối sau chỉnh ngắt trang đã build Next.js, verify PWA, tsc --noEmit riêng và tái kiểm 12/12 file PDF thành công. Bản mẫu tổng hợp 4 trang.

## 2026-12-22 | Codex | Kích thước xuất trên mobile
Theo yêu cầu tiếp theo, đo preview và PDF thật khi vẫn giữ viewport điện thoại, kiểm tra khổ giấy, số liên, co giãn/cắt nội dung, màn hình hẹp và xoay ngang, rà CSS nếu sai rồi chạy lại. Dữ liệu mẫu, không deploy hay ghi DB.

- 2026-12-22 | Codex | Kiểm mobile bằng mobile.cjs và check-mobile.py, 132 lượt mô phỏng Chromium/WebKit từ 320 đến 430 px và 568/844 px ngang, đạt kiểm chiều rộng, nút in và số liên. Chromium xuất 66 PDF trong viewport mobile, số trang và nội dung khớp desktop, kích thước mm {(148.17, 209.89): 28, (297.01, 209.89): 28, (209.89, 297.01): 10}, số trang khác ảnh 32. Tập 7 mẫu Phieu-mobile-390px.pdf trong tmp/voucher-qa-20261222. Chưa thử máy thật hay hộp thoại hệ điều hành, không sửa nguồn ứng dụng.

- 2026-12-22 | Codex | Kiểm mobile bằng mobile.cjs và check-mobile.py, 132 lượt mô phỏng Chromium/WebKit từ 320 đến 430 px và 568/844 px ngang, đạt kiểm chiều rộng, nút in và số liên. Chromium xuất 66 PDF trong viewport mobile, số trang và nội dung khớp desktop, kích thước mm {(148.17, 209.89): 28, (297.01, 209.89): 28, (209.89, 297.01): 10}, số trang khác ảnh 0. Tập 7 mẫu Phieu-mobile-390px.pdf trong tmp/voucher-qa-20261222. Chưa thử máy thật hay hộp thoại hệ điều hành, không sửa nguồn ứng dụng.
- Kiểm chi tiết bằng mobile-compare.py, 90 trang so với desktop có vị trí và cỡ chữ sai lệch tối đa 0 pt. Phát hiện bộ thử cũ bỏ in nền cho A4 hai liên trên desktop, đã đồng nhất tùy chọn in nền của print.cjs và kiểm tra lại.

## 2026-12-22 | Codex | Xem trước trên điện thoại
Kiểm tra trực quan và gửi bốn ảnh chụp màn hình từ cùng cấu hình mobile 390 × 844, dữ liệu mẫu. Không sửa ứng dụng.
- Xác minh trực quan đủ 4 PNG WebKit tại 390 × 844 px. Tệp bổ sung sau cuộn: kho-bottom.png, luong-bottom.png. Chạy chụp bổ sung hết thời gian chờ, kiểm tra trực tiếp tệp đầu ra. Bản thử cục bộ dùng dữ liệu minh họa, không sửa ứng dụng.

## 2026-12-22 | Codex | Tăng phiên bản và đưa bộ phiếu lên main
Theo yêu cầu của người dùng, đối chiếu origin/main, tách đúng các thay đổi về bốn loại phiếu khỏi việc khác, tăng phiên bản theo quy ước dự án, kiểm tra bản tách, commit và push thường lên main. Đối chiếu SHA từ remote sau khi đẩy.

- Tách 30 tệp về phiếu trên origin/main 199c2112, giữ tab công nợ mới. Tăng bản vá lên 2.0.13 bằng scripts/release.mjs, cập nhật package.json, package-lock.json, CHANGELOG.md và data/changelog.ts. Đạt build Next, PWA, lint tệp đổi, 22/22 test thuộc 4 suite, 28 lượt kiểm tra chiều rộng trên Chromium và 12/12 PDF. Dữ liệu mẫu, chưa kiểm máy in và điện thoại thật. Không chạy e2e ghi DB.
