# Danh sách và Chi tiết hợp đồng trên desktop

Ngày 2027-01-02 · Codex · Đã được chủ duyệt mockup và yêu cầu triển khai.

## Phạm vi

Áp dụng cho /contracts và /contracts/[id] từ 1024 px, theo hai ảnh Mood-Contracts-List và Mood-Contracts-Detail cùng bản tương tác đã duyệt. Giữ sidebar Home, nền nâu kem, bóng nhẹ, thông tin và thao tác theo ngữ cảnh. Tạo, sửa, in, Gallery và các màn dưới 1024 px giữ giao diện hiện hành. Không phát hành trong tác vụ này.

## Kế hoạch

1. Dùng luồng sẵn có của ContractsListClient và ContractDetailClient cùng bộ lọc, React Query, realtime, route và callback. Dùng chung ngôn ngữ thiết kế desktop của Home. Không thêm thư viện, thay hợp đồng dữ liệu, thay schema, quyền hay logic ghi.
2. Danh sách giữ mặc định đang thực hiện, phân trang 20 dòng theo RPC, tìm kiếm, trạng thái, thời gian, dịch vụ, sắp xếp, khoảng ngày, xem nhanh, chi tiết và phân tích lợi nhuận khi được quyền. Bốn chỉ số dùng contract_stats trên hợp đồng chưa hủy, ghi rõ phạm vi toàn bộ vì RPC độc lập bộ lọc. Không suy đoán số quá hạn, lịch sử thu hoặc tổng nhóm từ một trang.
3. Chi tiết giữ cập nhật trạng thái, cảnh báo, vòng đời, in, xuất, sửa, thông tin khách, tiến trình, sự kiện, nhiệm vụ, nhân sự, kế hoạch thu, biên nhận, dịch vụ và phát sinh, kho, in ấn, trang phục, ghi chú và Drive. Chỉ dẫn tới dữ liệu tài chính nội bộ nếu có quyền, giữ điều kiện máy chủ. Tách rõ khoản thiếu chi phí.
4. Kiểm lại danh sách và chi tiết trên laptop và màn lớn, thao tác chuột/phím, quyền admin, manager, sale, media và viewer, so ảnh phone và tablet cùng dữ liệu với HEAD. Chạy ESLint phần sửa, kiểm kiểu, Jest liên quan, verify:contracts, build và kiểm diff.

## Giới hạn kiểm thử và tác dụng phụ

Theo agent/AGENT_RULES.md mục 2b–c, .github/workflows/ci.yml, CLAUDE.md, vault/40-module/hop-dong.md, vault/30-du-lieu/than-ham/hop-dong.md, vault/60-bay/bay-ui-react.md, lib/auth_utils.ts và scripts/verify-contracts.mjs. Development dùng chung DB thật. Kiểm tra dữ liệu chỉ qua RPC đọc bằng GET có sẵn, khóa ở tiến trình cục bộ, không ghi hay tạo tài khoản. Mẫu kiểm layout che thông tin nhận diện và tách riêng khỏi nguồn ứng dụng. Tách máy chủ thử trước và sau trên loopback, không chạy global setup e2e. Dùng verify:contracts ở chế độ tĩnh vì kịch bản từ xa có gọi set_gallery_password. TypeScript, Jest và build dùng cấu hình cục bộ không có thông tin ghi DB. Kiểm tra điều kiện quyền bằng vai trò mô phỏng và kiểm mã trước bàn giao.

## Kết quả ngày 2027-01-02

Codex đã triển khai ở nhánh feat/dashboard-desktop-a trên 0fe987a4. Không bump, commit, push hoặc deploy. Hai trang dùng AppShell và biến giao diện Home từ 1024 px. Không đổi schema, mã kiểm quyền phía máy chủ, thao tác ghi, thư viện, phiên bản hay trình bày của các route tạo, sửa, Gallery và in.

- Danh sách có tìm kiếm, Ctrl K, bộ lọc, chọn khoảng ngày, bốn thẻ thống kê, mở nhanh, truy cập chi tiết và phân trang. Bảng trở về đầu khi đổi kết quả, không nhận thao tác nhầm trên dữ liệu của bộ lọc cũ khi đang tải. Khi thu gọn, khoảng ngày chưa áp dụng được giữ trong lần mở trang hiện tại.
- Duy trì mặc định Đang thực hiện, RPC lấy 20 dòng mỗi trang. Tab Tất cả và số tổng tuân theo tập hợp đồng chưa hủy. Bốn thẻ không đổi theo bộ lọc bảng vì lấy từ contract_stats toàn hệ thống. Đã thu bằng doanh thu trừ còn phải thu. Dùng tỷ lệ thu thay đường xu hướng mẫu. Không dựng số hợp đồng quá hạn từ một trang hoặc giả định lợi nhuận bằng doanh thu khi chưa ghi chi phí.
- Chỉ hai nhánh dự phòng có thống kê số lượng mới thêm cờ tùy chọn countsOnly để desktop hiển thị thiếu số tiền. Không đổi giá trị cũ hoặc cấu trúc RPC. Chi tiết tách phần số dư, kế hoạch, phiếu thu và ước tính theo chi phí nhân sự cùng in ấn hiện có. Hai giao diện dùng chung cách sắp, phân bổ đợt thu, nhận biết đợt đóng/hủy, phần trăm giảm.
- Dùng điều kiện truy cập theo vai trò hiện hành khi hiển thị chức năng desktop. Admin và manager có thao tác vòng đời. Sale có quyền thu trong hợp đồng, không có liên kết tài chính nội bộ, hồ sơ CRM, bán vật tư hay tạo đơn in. Media và viewer bị chặn bởi layout. Các nút mở lại đúng biểu mẫu, sự kiện và luồng hiện có. Đã sửa WebKit đóng menu sự kiện trước click khi mất tiêu điểm, khôi phục focus khi bấm Escape.
- Hai ảnh từ bản chạy cục bộ có mã và tên đã thay thế. Mood-Contracts-List-Implemented.png và Mood-Contracts-Detail-Implemented.png nằm cùng thư mục với hai ảnh duyệt. Mood-Contracts-Desktop-QA.json ghi SHA-256, kết quả từng bài kiểm giao diện và từng cặp ảnh.

## Bằng chứng và cách kiểm lại

- Dữ liệu nguồn được đối chiếu bằng các GET chỉ đọc đã có cho contract_stats, get_contract_list_v2, get_contract_detail_v3. Đợt kiểm có 90 hợp đồng chưa hủy, trong đó 11 đang thực hiện. Tổng số dòng, doanh thu, tổng đã thu và dư khớp, 10 nhóm đối soát thanh toán trả 0 lỗi. Các con số chỉ phản ánh thời điểm kiểm.
- Kiểm tra UI tự động trên hai máy chủ thử độc lập ở loopback, với trang, truy vấn và giao diện của ứng dụng. Dữ liệu đã thay định danh, vai trò mô phỏng và RPC thử không cho ghi. Không bấm xác nhận thay đổi, hủy, xóa, thu, gửi in hay đồng bộ Drive. Không kiểm trên thiết bị vật lý hay bằng tài khoản thật đang đăng nhập. Chưa kiểm sau triển khai lên production.
- Chromium và WebKit cùng đạt 38 thao tác admin, 32 sale, 64 kiểm tra vai trò và trạng thái, 68 lượt chiều rộng/chuyển kích thước mỗi trình duyệt. Kiểm cả số lớn, tên dài, rỗng, hết nợ, hủy, phiếu thu dài, đợt thu một phần, thiếu chi phí và hộp thoại cuối màn hình. Kiểm thêm 7 trường hợp bộ lọc, tải chậm và focus, 7 trường hợp hóa đơn, vòng đời và phím, 3 trường hợp click menu mỗi trình duyệt.
- Lặp lại bằng cách dùng cùng mẫu trên bản 0fe987a4 và bản mới, so đầu, giữa và cuối của /contracts và /contracts/[id] sau khi font, dữ liệu và tiêu đề cuộn đã ổn định. Kích thước 375×812, 390×844, 430×932, 768×1024, 820×1180 và 1023×768. 36/36 mỗi trình duyệt, tổng 72/72 ảnh giống từng điểm ảnh và kích thước vùng cuộn. Kiểm riêng 1024 px đến 1920 px, cuộn hàng cuối rồi đổi trạng thái và sắp xếp, vị trí bảng về 0. Kiểm Thu khi hover có chữ trắng trên nền nâu. Kiểm thoát menu bằng Escape và mở Sửa sự kiện bằng cả chuột lẫn phím. Đã dừng cả hai máy chủ, xóa mã phiên QA, mẫu dữ liệu và liên kết node_modules tạm.
- TypeScript không lỗi. ESLint 38 file TS/TSX không lỗi và không cảnh báo. npm run build với cấu hình local giả lập thành công cả PWA, có nhắc dữ liệu Browserslist cũ. Kiểm tĩnh verify:contracts (bỏ qua remote), verify:payment-stage-key, verify:privileged-entrypoints, verify:realtime-client và verify:utf8 đều qua. git diff --check qua. Git nhắc thiết lập LF sang CRLF cho metrics.tsx.
- Jest liên quan qua 137/137 ở 14 suite. Toàn bộ unit qua 884/887, còn 3 lỗi cũng tái hiện khi tách mã gốc 0fe987a4. moodie-presentation thiếu min-h-11, moodie-response-footer thiếu nhãn Thông tin câu trả lời, moodie-language-contract báo chuỗi nghi sai mã hóa. Không sửa Moodie trong việc này.

### Lệnh kiểm cục bộ

Chạy trong worktree thử không có .env.local hoặc biến môi trường Supabase thật. Chỉ cấp URL và anon giả cho bước build. Không dùng global setup E2E hay verify:contracts có thông tin DB thật.

```powershell
node node_modules/typescript/bin/tsc --noEmit
$source = @(git ls-files -mo --exclude-standard | Where-Object { $_ -match '\.(ts|tsx)$' })
node node_modules/eslint/bin/eslint.js @source
node node_modules/jest/bin/jest.js --runInBand 'tests/unit/(contracts-desktop|contract-|drive-gallery-block|app-shell-route-mode|roles-matrix|update-contract-status-ui|payment-plans-collectable|dashboard-desktop|finance-dashboard-desktop)'
node node_modules/jest/bin/jest.js --runInBand 'tests/unit'
$env:NEXT_PUBLIC_SUPABASE_URL = ''
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = ''
$env:SUPABASE_SERVICE_ROLE_KEY = ''
npm.cmd run verify:contracts
npm.cmd run verify:payment-stage-key
npm.cmd run verify:realtime-client
npm.cmd run verify:privileged-entrypoints
npm.cmd run verify:utf8
$env:NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = 'dummy-anon-key-for-build-only'
npm.cmd run build
git diff --check
```

## Tệp thay đổi trong worktree

- `agent/HANDOFFS/T-20270102-contracts-desktop.spec.md`
- `app/(protected)/contracts/[id]/page.tsx`
- `app/(protected)/contracts/page.tsx`
- `app/actions/contract-queries.ts`
- `components/contracts/contract-drawer.tsx`
- `components/contracts/contract-milestones.tsx`
- `components/contracts/contracts-dropdown-filters.tsx`
- `components/contracts/contracts-list-client.tsx`
- `components/contracts/contracts-table.tsx`
- `components/contracts/desktop/contracts.css`
- `components/contracts/desktop/detail.css`
- `components/contracts/desktop/detail.tsx`
- `components/contracts/desktop/list.css`
- `components/contracts/desktop/list.tsx`
- `components/contracts/desktop/payment.tsx`
- `components/contracts/desktop/schedule.tsx`
- `components/contracts/desktop/section-tabs.tsx`
- `components/contracts/desktop/summary.tsx`
- `components/contracts/desktop/workspace.tsx`
- `components/contracts/detail/cancel-banner.tsx`
- `components/contracts/detail/contract-actions-menu.tsx`
- `components/contracts/detail/contract-detail-client.tsx`
- `components/contracts/detail/customer-info-block.tsx`
- `components/contracts/detail/detail-layout-sections.tsx`
- `components/contracts/detail/event-timeline.tsx`
- `components/contracts/detail/financial-dashboard.tsx`
- `components/contracts/detail/payment-receipts-card.tsx`
- `components/contracts/detail/payment-schedule.ts`
- `components/contracts/detail/print-orders-block.tsx`
- `components/contracts/detail/service-details-block.tsx`
- `components/contracts/detail/top-action-bar.tsx`
- `components/contracts/progress-badge.tsx`
- `components/dashboard/desktop/metrics.tsx`
- `components/dashboard/desktop/thread.tsx`
- `components/finance/dashboard/profit-detail-drawer.tsx`
- `components/layout/app-shell.tsx`
- `hooks/useContractFilters.ts`
- `lib/app-shell-route-mode.ts`
- `lib/contracts/workspace-access.ts`
- `lib/hooks/use-contract-queries.ts`
- `tests/unit/contracts-desktop.test.tsx`
- `types/contract.ts`

## Phạm vi phát hành được duyệt tiếp ngày 2027-01-02

Sau khi xem kết quả triển khai, chủ dự án đã yêu cầu bump phiên bản, commit, đẩy production rồi mở hai trang trong trình duyệt in-app để kiểm lại số liệu thật và giao diện mobile. Dùng bản vá 2.0.21 từ 2.0.20, sinh bốn ghi chú bằng quy trình của dự án. Bốn tệp phát hành là `package.json`, `package-lock.json`, `CHANGELOG.md` và `data/changelog.ts`. Cùng 42 tệp nêu trên, phạm vi commit dự kiến là 46 tệp. Không đổi thư viện.

Build với cấu hình giả như CI. Kiểm cục bộ không ghi DB, không chạy global setup E2E hoặc phần remote của verify:contracts. Đẩy tới main qua hook chuẩn sau khi kiểm tra đúng cây nguồn. Xác minh CI, Vercel, tên miền, dữ liệu chỉ đọc và giao diện theo phạm vi trình duyệt hỗ trợ. Kết quả sau push được ghi ở sổ công việc ngoài worktree để đối chiếu đúng commit.
