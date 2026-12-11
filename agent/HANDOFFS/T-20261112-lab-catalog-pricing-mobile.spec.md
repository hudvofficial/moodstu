# TECHNICAL SPEC — T-20261112-lab-catalog-pricing-mobile

**Trạng thái:** CHỜ DUYỆT SPEC (đã bổ sung §9 ràng buộc kỹ thuật) · LABS-ONLY · 12/11/2026
**Repo:** C:\Users\Admin\Desktop\Ai\mood saas\mood-studio
**Phạm vi PO:** chỉ tối ưu Xưởng In/Lab. Đối chiếu hệ thống liên quan chỉ để bảo vệ tính tương thích, không tạo workstream sửa module khác.

## 1. Nghiệp vụ đã chốt

Mỗi SKU in ảnh có một giá bán mặc định chung trong studio. Mỗi Lab có cost riêng theo SKU và có thể có giá bán override riêng. Khi override không có (NULL), giá bán hiệu lực là default; override 0 khác với NULL. Giữ nguyên giá trị, item, cost của mọi đơn in và chứng từ lịch sử. Không tự biến giá bán thành doanh thu hoặc ghi thêm phiếu thu.

## 2. Phạm vi chức năng

- Danh mục sản phẩm chung theo SKU, tên, loại, kích thước/quy cách, đơn vị, giá bán mặc định, trạng thái hoạt động.
- Bảng giá theo Lab: nối SKU, cost_price, selling_price_override tùy chọn, nguồn giá default/override, chênh lệch dự kiến giữa bán và cost.
- UI tra giá nhanh trên /printing/labs: mobile không phải mở modal sửa Lab; tìm SKU, chọn Lab, xem giá bán, cost (đúng quyền), nguồn giá, trạng thái chưa map. Tablet và desktop tương đương.
- Quản trị map dịch vụ Lab hiện có vào SKU chung có xem trước và xác nhận; không gộp tự động chỉ vì tên giống nhau.
- Chỉ chỉnh sửa type, validations, queries, mutations và components của module Lab sau khi Spec được duyệt.

## 3. Source hiện trạng (đã đọc, chưa viết code)

- app/actions/lab-mutations.ts: Lab CRUD, service CRUD; có withPrintingAccess.
- app/actions/lab-queries.ts: đọc tên dịch vụ và cost theo Lab.
- components/printing/labs/lab-services-editor.tsx: bảng hiện chỉ có tên dịch vụ, giá cost, thêm/xóa.
- components/printing/labs/lab-form-modal.tsx: sửa Lab và giá cost.
- types/printing.ts: LabService có item_name và cost_price; PrintingItem V1 có name, quantity, unitPrice (cost).
- vault/40-module/in-an-lab.md: trạng thái đơn in và ledger semantics. printing_orders.total_amount là cam kết trả Lab, không phải selling price.

## 4. Schema đề xuất (CHƯA phải migration được phép chạy)

- print_products: id, sku unique, name, category, specification/size, unit, default_selling_price >=0, active, timestamps và audit fields.
- lab_services: giữ tất cả fields hiện có; thêm product_id nullable tham chiếu print_products và selling_price_override numeric nullable >=0.
- Một SKU có thể tồn tại tại nhiều Lab với cost khác nhau. Với item_name chưa map, giữ giá cost cũ, hiển thị chưa có giá bán catalog.
- effective selling = override khi override KHÁC NULL, ngược lại lấy default của SKU.
- Không thay printing_orders.items, printing_orders.total_amount, contract_items, expenses, expense_allocations, receipts, payment_status và sổ tài chính trong gói này.
- Không thêm snapshot selling vào đơn in ở phase này; đó là scope khác, cần PO phê duyệt riêng.
- Phải đọc schema/triggers/index/grants DB hiện hành trước khi chốt SQL, migration additive, backup/restore trên DB cô lập, có rollback không mất catalog mới.

## 5. API và phân quyền

- getPrintProducts: tìm, phân trang SKU và giá mặc định.
- getLabProductPrices: Lab + SKU, cost, default/override/effective selling, source, unmapped.
- upsertPrintProduct và upsertLabProductPrice: chỉ role quản lý Lab theo quyền server hiện hành; chống duplicate mapping, validation VND, optimistic conflict và audit thay đổi giá.
- Reset override đặt NULL. Không viết fallback dựa trên tính truthy vì giá 0 hợp lệ.
- Không sửa contract/printing/finance API nếu không được PO mở scope. Kiểm tra ảnh hưởng là read-only.

## 6. UI/UX nghiệm thu

- Phone 375/390/500px: lối vào Tra giá rõ, Lab selector, tìm SKU, card dễ đọc có selling, cost, chênh lệch, nhãn nguồn, empty/loading/error state; thao tác chạm đủ lớn, không tràn ngang.
- Tablet 768/1023px: bố cục thích nghi không vỡ; desktop >=1024px: danh sách/table có lọc và chỉnh giá.
- Lab A cost khác Lab B; khi default thay đổi, chỉ Lab chưa override nhận giá mới; xóa override trở về default.
- Không dùng chung sửa toàn hệ thống TierSwitch hay layout, không tự xây design-system mới.

## 7. Verification, migration, rollback

- Unit: NULL vs 0; Lab A/B; unmapped; duplicate SKU; role allowed/denied; danh mục inactive; update đồng thời.
- Mock/visual ở 375, 390, 500, 768, 1023, 1366px; keyboard/a11y, đúng thông tin price source, 0 overflow.
- Đọc-only đối chiếu tổng tiền và số đơn lịch sử trước/sau: invariants 100% bất biến.
- Dev/prod dùng chung DB: không E2E seed hoặc live write. Mọi migration sau approval phải backup + restore clone + revert plan riêng.
- Giữ code v1/fields cũ tương thích; rollback UI/API flag, không xóa SKU/override đã được nhập.
- Lint/TypeScript/build và diff-review sau code; PO duyệt diff trước mọi push main/deploy.

## 8. Ngoài phạm vi, khóa cứng

Không xử lý Google Calendar, AI provider, auth/callback, CRM, Finance Dashboard, lifecycle hợp đồng, global responsive/CLS/V6 hay vấn đề bảo mật toàn hệ thống. Chỉ rà soát read-only quan hệ đến Lab để không phá order, công nợ và tài chính.

**Gate:** PO duyệt SPEC Lab này trước khi code/schema; sau code PO xem diff trước push. Các tài liệu master audit toàn hệ thống trước đó đã được đánh dấu không thuộc workstream.

---

## 9. Bổ sung ràng buộc kỹ thuật (review read-only repo, 12/11/2026)

Các điểm dưới đây là kết quả đối chiếu spec với code/schema hiện hành. Phải chốt hết trước khi viết migration; không mở scope mới.

### 9.1. Tính duy nhất của SKU

- Chốt: unique index trên `lower(btrim(sku))`, partial `WHERE deleted_at IS NULL`.
- Lý do: repo soft-delete bằng `deleted_at` (xem `labs`), không dùng boolean `active` để thay thế. SKU đã xóa mềm phải giải phóng được cho SKU mới.
- `active` boolean trên `print_products` chỉ là cờ ngừng bán, KHÔNG phải unique scope.
- `print_products` hưởng cùng quy ước soft-delete `deleted_at` như `labs`.
- `lab_services.product_id` là FK `ON DELETE SET NULL` (không CASCADE) để xóa SKU không kéo mất dòng giá của Lab.

### 9.2. Audit thay đổi giá

- `lab_services` đã có sẵn trigger `audit_lab_services` gọi `log_audit_action()` (xem `docs/reference/v1_database_schema.sql`, mục 21). Không viết cơ chế audit riêng.
- `print_products` phải tự gắn trigger `audit_print_products` theo đúng mẫu `log_audit_action()`.
- `log_audit_action()` ghi `to_jsonb(OLD)`/`to_jsonb(NEW)` nguyên dòng, nên phân biệt được `selling_price_override = 0` và `= NULL` trong `old_data`/`new_data`. Không cần cột concurrency hay bảng audit phụ.
- Yêu cầu: mọi thao tác reset override phải là `UPDATE ... SET selling_price_override = NULL`, không xóa dòng `lab_services`, để vết audit còn nguyên.

### 9.3. Regenerate DB types là bước bắt buộc trong cùng PR

- Thêm cột vào `lab_services` làm `types/database.types.ts` stale ngay tại `lab_services.Row` (hiện chỉ có 6 field).
- Bắt buộc chạy `npm run db:types` trong cùng commit với migration; nếu không TypeScript build fail ở `app/actions/lab-queries.ts`.
- Không sửa tay `types/database.types.ts`.

### 9.4. Phân quyền ghi giá

- Kiểm tra DB thật ngày 12/11/2026: `labs` và `lab_services` ĐÃ bật RLS, policy write chỉ cho
  `get_current_employee_role() = ANY ('admin','manager')`. `role printing` thường bị chặn ở DB.
- Chốt: `print_products` mirror đúng 4 policy đó (`print_products_select/insert/update/delete`),
  KHÔNG dùng `USING (true)` cho write.
- App layer vẫn giữ `withPrintingAccess` (không thêm gate mới, không dùng `requireServicesAccess`).
  DB là lớp siết cuối cùng.
- Hệ quả đã đo: chỉ admin/manager ghi được catalog và override. Nếu PO muốn role khác sửa giá,
  mở ticket RBAC riêng.

### 9.5. Optimistic concurrency token

- Token là `updated_at` của `lab_services` (đã có trigger `update_lab_services_modtime`).
- Mọi `upsertLabProductPrice` phát `UPDATE ... WHERE id = $id AND updated_at = $expectedUpdatedAt`; 0 dòng cập nhật → trả lỗi xung đột để UI báo người dùng tải lại.
- `print_products` cũng dùng `updated_at` làm token với cùng cơ chế.
- Cấm last-write-wins âm thầm: không được bỏ điều kiện `updated_at` để "cho dễ".

### 9.6. Vị trí rollback và file thực thi

- `supabase/` chỉ có `migrations/`, chưa có thư mục rollback chuẩn. Tạo `supabase/rollback/<YYYYMMDDHHMMSS>_<ten_migration>_down.sql` cùng timestamp với migration lên.
- Rollback chỉ được `DROP`/`ALTER ... DROP COLUMN` trên `product_id`, `selling_price_override` và bảng `print_products` khi và chỉ khi PO xác nhận không cần giữ catalog đã nhập; mặc định rollback là **giữ dữ liệu**, chỉ gỡ code UI/API sau flag.
- Không chạy rollback nào trên DB dùng chung dev/prod khi chưa có bản clone cô lập đã restore thử.

### 9.7. Kiểu TypeScript cho field mới

- `LabService` (`types/printing.ts`) hiện khai `cost_price: number` dù DB cho NULL. Không sửa kiểu cũ trong gói này để tránh lan sang module khác.
- Field mới phải có kiểu nullable: `selling_price_override: number | null`, `product_id: string | null`.
- Cấm dùng truthy check (`if (override)`) ở bất kỳ đâu; luôn `override !== null && override !== undefined`.
- Interface `PrintProduct` khai `default_selling_price: number`, `deleted_at: string | null`.

### 9.8. Điều kiện duyệt lại

Spec này chỉ được coi là sẵn sàng code khi PO xác nhận 4 điểm có hệ quả nghiệp vụ: 9.1 (unique scope), 9.4 (ai được sửa giá), 9.6 (rollback giữ hay xóa dữ liệu), 9.5 (chặn ghi đè khi xung đột). Ba mục còn lại là ràng buộc kỹ thuật thuần, không cần PO quyết.

### 9.9. Trạng thái triển khai (12/11/2026)

- Migration `20261112120000_lab_catalog_pricing.sql` ĐÃ áp lên DB production
  `mnoqeluywookswpcykha` trong transaction, có verify, sau khi backup
  `supabase/backups/20261112_lab_catalog/` (lab_services 22 dòng, labs 1 dòng, schema snapshot).
- Bất biến đo sau migration: `lab_services` 22/22 dòng không mất không đổi; `printing_orders`
  36 đơn / 11.217.300; `expenses` lab 26 phiếu / 7.936.400; `contracts` 75 / 309.750.000;
  `contract_items` 100. Không có bảng lịch sử nào bị ghi.
- Round-trip test trong transaction có ROLLBACK, pass 8/8: insert SKU, unique SKU bắt cả
  khác hoa/thường + khoảng trắng (23505), override 0 khác NULL, map trùng 1 SKU cho cùng Lab
  bị chặn (23505), override âm bị chặn (23514), reset override giữ nguyên dòng, trigger audit
  ghi CREATE+UPDATE, rollback sạch.
- `npm run db:types` đã chạy, `types/database.types.ts` có `print_products` + 2 cột mới;
  shim tạm `untyped()` đã gỡ.
- Rollback flag: `NEXT_PUBLIC_LAB_CATALOG=0` ẩn nút Tra giá và chặn 2 action ghi giá, dữ liệu
  catalog đã nhập vẫn còn.
- Còn chờ: visual 375/390/500/768/1023/1366 cần credential (`E2E_LAB_EMAIL`/`E2E_LAB_PASSWORD`)
  vì `playwright/global-setup.ts` chặn seed trên DB production.

### 9.10. Sửa lối vào tra giá trên header

- `/printing`: đưa **Lab & tra giá** ra ngoài nhóm `hidden lg:flex`. `/printing/labs`: luôn hiện chữ **Tra giá** khi tính năng bật. Hai nút có hàng riêng trên điện thoại/tablet.
- `tests/unit/lab-header.test.tsx`: 2 lỗi tái hiện trước bản sửa, 2/2 pass sau bản sửa; tổng 26/26 test Lab. ESLint file đổi sạch. `npm run verify:printing`: 4/4 kiểm tra toàn vẹn có 0 lỗi, chỉ đọc.
- Chrome với HTML từ component và CSS build: nút hiện, cao ≥44px, không tràn ngang tại 375/390/500/768/1023/1366px. Đây là kiểm tra layout cô lập, chưa thay thế E2E đăng nhập. Không ghi DB; chưa push/deploy.

### 9.11. Thiết kế lại tra giá mobile — PO duyệt triển khai

Bản vá header đã lên `main` (`d7e1f7a7`). Mục tiêu mới: PO đang ở trang Xưởng in có thể mở bảng giá bằng **một chạm**, tìm kích thước và đọc giá bán mà không vào màn quản lý. Bản mẫu: `plans/261112-labs-only/mobile-price-prototype.html` (dữ liệu giả, không gọi API). Phương án A là đề xuất mặc định; B/C để đối chiếu.

- **Lối vào:** `/printing` có nút **Tra giá in**, mở thẳng chế độ đọc ở `/printing/labs?view=prices`. `/printing/labs` không đổi chế độ quản lý mặc định. Màn tra giá có lối riêng về **Quản lý Lab**, giữ luồng quản trị hiện có; không đưa form hay nút sửa giá vào kết quả.
- **Ưu tiên nội dung:** ô tìm ở đầu màn hình; Lab là bộ lọc, tự chọn nếu chỉ có một Lab. Ưu tiên kích thước/quy cách + tên sản phẩm (cùng kích thước có thể khác vật liệu), sau đó là giá bán. Hiện giá vốn, chênh lệch dự kiến và nguồn giá ở cấp phụ theo quyền hiện tại; không lấy giá vốn làm giá bán. `0 VND` là giá hợp lệ; thiếu dữ liệu ghi **Chưa thiết lập**. Chọn Lab khác không được hiện giá cũ dưới tên Lab mới.
- **Tìm kiếm:** nhận `13x18`, `13 × 18`, tìm theo Quy cách, tên dịch vụ và SKU. Phân biệt trống bảng giá, không có kết quả, lỗi tải và đang tải; luôn cho xóa tìm kiếm/thử lại. Không suy diễn quy cách hoặc tự map SKU theo tên.
- **Thước nghiệm thu 10 điểm:** lối vào một chạm, có chữ, nhìn thấy ngay (3đ); tìm kích thước các dạng trên, đổi Lab đúng dữ liệu (2,5đ); phân biệt giá bán, giá vốn, giá 0, thiếu giá, vật liệu (2,5đ); 375/390/500/768/1023/1366px không tràn, nút chính ≥44px, thao tác bàn phím và trạng thái rõ (2đ). Chỉ nhận ≥9,5/10 khi luồng thật qua các ca trên và PO đọc đúng giá trên điện thoại. Mock không được tính nghiệm thu giá production.
- **Không đổi:** schema, quyền, dữ liệu giá, đơn in, công nợ, tài chính, UI dùng chung. Khi catalog chưa có SKU/giá bán, PO vẫn xem được giá vốn nhưng chưa thể báo giá cho khách. Không seed hoặc nhập giá giả vào DB dùng chung. PO duyệt triển khai A đã chỉnh; xem diff trước push.
- **Kết quả bản mẫu:** 18/18 tổ hợp phương án × viewport qua Chrome (tìm `13x18` / `13 × 18` / SKU, đổi Lab, giá 0, thiếu giá, xóa tìm kiếm, không tràn ngang). Ảnh A tại 390px: `plans/261112-labs-only/mobile-price-preview.png`. Mẫu chỉ chốt phân cấp thông tin; logo, header riêng và thanh đổi A/B/C không phải UI sẽ ship.

### 9.12. Đối chiếu bố cục với app mobile hiện tại

- `components/layout/app-shell.tsx` giữ `Header`, `BottomNav` và vùng cuộn `#main-scroll` cho cả `/printing` và `/printing/labs`. Dưới 1024px, header và nav đáy cố định; app tự chừa safe area và nav đáy. Không dựng shell mới, không lồng thêm vùng cuộn toàn màn.
- `components/layout/header.tsx` mặc định dùng chung tiêu đề **Xưởng in (Labs)** cho cả hai route (`getModuleFromPath` lấy segment đầu). Mobile có logo về Dashboard, tiêu đề căn giữa, tìm kiếm `q` và chuông. `rightSlot` sẽ thay nút tìm kiếm mobile và ẩn chuông; không nhét thêm CTA vào đó trên trang đơn in.
- **Trang `/printing`:** giữ header và tìm đơn chung, đặt **Tra giá in** (chính) và **Quản lý Lab** (phụ) trong hàng thao tác gọn ngay dưới header, trước thống kê. Hai đích riêng, không buộc PO đi qua quản lý. Giữ FAB tạo đơn.
- **Chế độ tra giá:** dùng `HeaderSlotsContext` theo mẫu trang chi tiết hợp đồng: mũi tên về `/printing`, tiêu đề mobile **Tra giá in**, ẩn tìm kiếm chung, giữ chuông. Không lặp logo/breadcrumb/hero trên phone; desktop dùng tiêu đề nội dung vì `titleOverride` chỉ đổi tiêu đề mobile. Một ô tìm theo kích thước, Lab hiện dạng nhãn nếu chỉ có một lựa chọn. Dùng token và component Mood Studio hiện có. Giữ BottomNav, không dùng drawer 85vh cho luồng tra nhanh; drawer và chỉnh giá ở luồng quản lý.
- **Nghiệm thu trong app shell thật:** 390px thấy ô tìm và ≥2 dòng giá đầy đủ trước khi cuộn (với dữ liệu có ≥2 dòng); kiểm 375/390/500/768/1023/1366px, bàn phím mobile, cuộn tới dòng cuối không bị nav che, điều hướng đi/về không lưu sót header slot, tìm đơn in không bị ảnh hưởng. Đối chiếu trên ít nhất một điện thoại thật với tài khoản PO trước khi chấm 9,5.

### 9.13. Kết quả triển khai phương án A

- `/printing/labs?view=prices` dùng bảng giá chỉ đọc, header/BottomNav hiện có. `/printing/labs` vẫn quản lý Lab; **Danh mục & giá** mở luồng chỉnh cũ. Giá bán `0` hợp lệ; SKU ngừng bán/xóa không báo giá; chưa map hiện **Chưa thiết lập**.
- Chrome chạy component và CSS build trong app shell, mô phỏng dữ liệu/API: qua 6 viewport. 390px thấy ô tìm và ≥2 dòng đầy đủ cùng header và nav đáy; CTA ≥44px; tìm theo kích thước/SKU, đổi Lab bằng bàn phím, lỗi/thử lại, không hiện giá cũ, quay lại khôi phục tìm đơn đều qua. Đây không phải E2E đăng nhập.
- E2E không seed: `npx playwright test -c playwright.lab.config.ts`. Chưa chạy ca đăng nhập do thiếu `E2E_LAB_EMAIL`/`E2E_LAB_PASSWORD`. Truy vấn chỉ đọc: 1 Lab hoạt động, 22 dịch vụ, 0 SKU hoạt động, 0 dòng báo giá. Chưa chốt ≥9,5: cần PO xác nhận mapping/giá bán thật, kiểm trên điện thoại. Không thay dữ liệu, schema, quyền hoặc push.

### 9.14. Gắn hoặc tạo SKU ngay tại dòng dịch vụ — PO duyệt triển khai

- **Quản lý Lab → Bảng giá dịch vụ** trên thẻ Lab → tìm dòng → **Gắn SKU**. Chọn SKU theo mã/tên/quy cách, xem giá mặc định trước khi lưu; hoặc **Tạo SKU mới** nhập mã, tên, quy cách, đơn vị và giá thật. Tên điền sẵn từ dịch vụ; không suy giá, không tự gắn, không thay giá vốn. Chỉ gắn lần đầu; sửa mapping đã có vẫn theo luồng cũ.
- **Lưu một lần:** RPC `link_lab_service_sku` tạo SKU (nếu cần), gắn và ghi audit trong cùng giao dịch. Chặn trùng mã, trùng mapping trong Lab, nhầm Lab và giá/dòng đã đổi; giữ dữ liệu nhập khi lỗi. Không đổi bảng/RLS/quyền người dùng/đơn in/công nợ.
- Kiểm tra: 39/39 unit, lint, build PWA đạt. PostgreSQL 15 cô lập qua ca ACL, gắn/tạo, chống trùng, lệch phiên bản, lỗi UPDATE/audit rollback sạch và gỡ RPC giữ dữ liệu. Chrome dùng component/CSS thật với API giả ở 390/768/1023/1366px: gắn có sẵn, tạo mới, báo trùng giữ nội dung, tra đúng giá/đơn vị và giữ giá vốn. Chưa chấm 10/10 trước thao tác PC bằng dữ liệu thật.
- PO đã duyệt phát hành. Migration `supabase/migrations/20261112130000_link_lab_service_sku.sql` đã áp production trước deploy app. Backup gitignored tại `supabase/backups/20261112_lab_sku_link/`; restore bản ẩn tên trên PostgreSQL cô lập, áp/gỡ RPC giữ nguyên 22 dòng. Production so trước/sau khớp toàn bộ 1 Lab, 22 dịch vụ và 0 SKU. PostgREST: anon bị từ chối; service role có RPC, từ chối tham số không hợp lệ trước khi ghi. `verify:printing` đạt, 4/4 kiểm tra toàn vẹn có 0 lỗi. Không seed hay gắn SKU thật qua script.
- Rollback app trước, rồi `supabase/rollback/20261112130000_link_lab_service_sku_down.sql`; giữ SKU/mapping/audit đã nhập. Nghiệm thu PC với giá thật sau deploy.

## 10. Rà soát nghiệp vụ sau khi PO nhập SKU thật

**Quyết định:** §10 thay các quy tắc giá bán riêng tại §1/§4. Lab bán dịch vụ in cho Studio; Studio bán sản phẩm cho khách. PO nói “tiến hành” cho phạm vi tách hai nơi sửa giá; chưa duyệt push, migration hay thay quyền.

### 10.1. Nguồn dữ liệu và thao tác đích

| Nghiệp vụ | Nguồn chuẩn | Nhập ở đâu / không làm gì |
| --- | --- | --- |
| Sản phẩm khách mua | `print_products`: SKU + vật liệu, quy cách, hoàn thiện, đơn vị bán | Danh mục SKU. Một quy cách bán dùng cùng mã ở mọi Lab đủ điều kiện. Không coi tên giống là đủ để gắn; không ép đổi mã đã dùng trong đợt này. |
| Giá Studio bán khách | Một giá theo SKU (`default_selling_price` hiện có); đây là giá danh mục, không phải giá đã chốt trên hợp đồng | Danh mục SKU: thêm **Sửa giá bán**, xác nhận rõ số tiền và đơn vị. Tạo SKU tại dòng vẫn được, nhưng giá lưu vào danh mục dùng chung. Không tự tính từ giá Lab. |
| Giá Lab thu | `lab_services.cost_price` trên dịch vụ Lab; gắn bằng `product_id` sau khi kiểm tra tương đương | Bảng giá dịch vụ của Lab. Sửa giá Lab không sửa giá bán, và ngược lại. Form Sửa Lab quản thông tin; không dựng hai nơi sửa cùng giá. |
| Tra giá | Giá khách từ SKU; Lab chỉ xác định nơi làm được và giá Lab thu | Chọn Lab khác có thể đổi chi phí hoặc báo **Lab này chưa cung cấp**; không đổi giá khách. Dòng có cost nhưng chưa gắn có nhãn **Chưa có giá bán**. SKU ngừng bán không hiện giá để báo khách. |
| Đơn gửi Lab | Đơn giá chi phí đã lưu trên từng dòng đơn × số lượng; `printing_orders.total_amount` là cam kết trả Lab | Không ghi lại đơn cũ khi đổi catalog/cost. Không đưa giá bán khách vào đơn Lab. Nếu đổi Lab trước khi lưu, phải xác nhận lại giá Lab; vấn đề này chạm đơn in nên mở riêng. |
| Công nợ và thu/chi | Phải trả Lab = cam kết còn hiệu lực trừ phân bổ phiếu chi hợp lệ; hợp đồng/thu khách là luồng riêng | Cập nhật danh mục/bảng Lab không tạo hay sửa phiếu thu, phiếu chi, công nợ, hợp đồng. `Giá bán − giá Lab thu` chỉ là chênh lệch cùng đơn vị, không phải lợi nhuận. |

**Đơn vị:** ví dụ `10.000đ/tấm` và `2.700đ/tấm`. Nếu Lab báo theo bộ nhưng Studio bán theo tấm, xác minh số tấm và quy đổi về đúng đơn vị trước khi gắn hoặc so chênh lệch; chưa biết thì không giả định. Giá bỏ trống không được thành `0`; chỉ lưu `0đ` khi người dùng nhập và xác nhận rõ. Dịch vụ chưa có giá khách hợp lệ vẫn được giữ ở bảng Lab.

### 10.2. Phát hiện đã xác minh

- **P0 – Sai giá khi chỉ sửa vốn.** `lab-price-lookup.tsx` khởi tạo ô giá riêng từ `NULL` thành `0`; nút **Lưu** gửi `override=0` cả khi chỉ chỉnh cost. `lab-services-editor.tsx` cũng hiện `0` cho `NULL`, trong khi thẻ ghi đang lấy giá mặc định. Không bấm **Sửa giá → Lưu** để đổi vốn tại màn này trước bản sửa. DB thực tế chưa có override nào; ảnh đúng giá Studio `10.000đ/tấm`, vốn `2.700đ`, dòng đang dùng giá SKU.
- **P0 – Quyền đọc trực tiếp rộng hơn app.** `withPrintingAccess` chỉ admin/manager; DB `labs`, `lab_services`, `print_products` có `SELECT USING (true)` và authenticated có quyền SELECT (anon không có). Tài khoản đăng nhập ngoài nhóm có khả năng đọc trực tiếp dữ liệu Lab/giá. Kiểm tra phụ thuộc rồi trình duyệt siết quyền trong ticket riêng; không tự đổi RLS khi đang rà.
- **P1 – Danh mục chưa quản được hết vòng đời giá.** `CatalogTab` chỉ gọi `upsertPrintProduct` với `id:null`; chưa có UI sửa giá SKU dù server action hỗ trợ. Đường tạo SKU cũ khởi tạo `0`, không bắt đơn vị và quy cách; luồng tạo ngay tại dòng đã bắt nhập cả ba. Gộp quy tắc để không còn đường tạo giá 0 do bỏ trống.
- **P1 – Quá nhiều nơi ghi.** `LabFormModal.syncServices` ghi thông tin Lab rồi ghi nhiều dịch vụ bằng các action độc lập, modal đóng trước kết quả; một lỗi không rollback các dòng đã thành công. RPC gắn SKU mới xử lý nguyên tử cho đúng một dòng. Tách sửa thông tin khỏi lưu giá từng dòng; gắn SKU vẫn dùng RPC. Cũ: `upsertLabProductPrice` cập nhật chỉ lọc `id`, không ràng `lab_id`/`product_id` đã gửi, thiếu audit cho nhánh đó. Production `lab_services` không có trigger audit; audit gắn SKU đã có, các đường cũ không đồng nhất.
- **P1 – Trạng thái báo giá lệch.** Tra giá nhanh chặn SKU ngừng bán; drawer quản lý vẫn hiển thị số dưới nhãn **Giá bán** cho SKU ngừng bán. Cùng trạng thái/nhãn trên cả hai màn. Chi tiết Lab nhận `services: []` từ `fetchLabsList`, nên bảng xem trước bị ẩn dù đếm có dịch vụ; dùng nút **Bảng giá dịch vụ** làm lối vào duy nhất thay vì nhân đôi dữ liệu.
- **Theo dõi riêng – Đơn in/công nợ.** Form tạo đơn từ hợp đồng tự điền `cost_price` khi tên khớp, không lấy giá bán, nhưng đổi Lab hoặc gõ tên không khớp có thể giữ đơn giá trước đó; request tải dịch vụ cũ cũng có thể về sau. `fetchLabUnpaidOrders` dùng INNER JOIN hợp đồng/khách nên không liệt kê đơn không hợp đồng nếu có. Hôm rà không có đơn rời; `total_amount` khớp tổng dòng ở mọi đơn chưa xóa, `verify:printing` 4/4 kiểm tra lỗi đều 0. Không sửa đơn/công nợ trong ticket giá.

### 10.3. Thứ tự sửa và nghiệm thu

1. **Chặn sai giá trước:** thống nhất một giá bán/SKU; bỏ điều khiển giá riêng và ngừng ghi từ mọi đường Lab. Trước khi ngừng đọc giá riêng, đo lại production: nếu có bất kỳ override nào phát sinh, dừng và đối chiếu từng dòng; không xóa/reset tự động. Giữ cột cũ, không migration xóa dữ liệu. Hiện 1 Lab hoạt động, 22 dịch vụ, 1 SKU hoạt động gắn 1 dòng, 21 chưa gắn, 0 override, 0 dòng thiếu cost.
2. **Chốt nơi sửa:** một chỗ sửa giá bán SKU, một chỗ sửa giá Lab; lưu đúng dòng, lỗi giữ nội dung nhập, audit cả hai loại giá. Dùng nhãn **Giá Lab thu** và **Giá Studio bán khách** xuyên suốt. Không mở Excel/giá bậc thang/chiết khấu nếu chưa có nhu cầu thật.
3. **Kiểm tra trước push:** cùng SKU ở hai Lab, ví dụ cost 2.700/3.100 nhưng đều bán 10.000; đổi cost chỉ đổi chênh lệch; chỉnh giá SKU cập nhật cả hai chỗ tra; trống khác 0; sai quy cách và khác đơn vị không tự gắn; giá đã thay đổi khi đang sửa phải báo tải lại; Lab tạm dừng/SKU ngừng bán/thiếu mapping có trạng thái đúng; giá và đơn vị khớp trên PC/mobile; quyền và audit đúng, đơn/hợp đồng/công nợ giữ nguyên. 39/39 unit cũ xanh chỉ chứng minh hành vi hiện tại, **không** chứng minh thiết kế nghiệp vụ đúng.
4. **Cổng riêng:** PO xem diff trước push; siết quyền DB hoặc sửa luồng đơn in cần duyệt phạm vi riêng.

### 10.4. Kết quả triển khai local

- **Bảng giá dịch vụ** thêm/sửa/xóa từng dòng, sửa giá Lab hoặc mapping; **Danh mục SKU** sửa giá bán ngay tại dòng SKU. Form Sửa Lab chỉ lưu thông tin. Tạo/gắn SKU tại dịch vụ vẫn một RPC, không sửa giá Lab. Nhập `0` phải xác nhận; ô trống không thể lưu. Gắn SKU yêu cầu xác nhận khớp quy cách và đơn vị; không tự map theo tên.
- Kiểm tra production chỉ đọc: `0` override, `1` dịch vụ gắn SKU, `0` giá Lab có phần lẻ. Nếu override phát sinh trước phát hành, dừng đối chiếu. App chặn báo giá dòng có override cũ; cột và dữ liệu giữ nguyên. Không migration, không ghi production, không đổi đơn/công nợ/RLS.
- Audit: giá SKU dùng trigger sẵn; gắn SKU giữ audit nguyên tử trong RPC; sửa dịch vụ chờ audit app có người thực hiện, chưa nguyên tử. Muốn audit Lab bắt buộc cùng giao dịch cần duyệt migration riêng.
- Kiểm thử: 34/34 unit Labs, ESLint, TypeScript, UTF-8, build + PWA đạt. Chrome fixture 6/6 (375/390/500/768/1023/1366px): đổi giữa hai Lab thấy 2.700/3.100 và cùng giá bán 10.000; ô trống và 0 chưa xác nhận không ghi. PC tạo/gắn một lần lưu thành công; lỗi trùng mã giữ nội dung để sửa. `verify:printing` 4/4 sạch. Full unit 786/799; đúng 13 ca Gallery/Moodie đã tái hiện cùng tên trên HEAD `d5545de1`, ngoài scope Lab.

### 10.5. Cổng phát hành

- Đã phân biệt **Giá hiện tại / Giá mới** khi sửa SKU, tăng độ tương phản số phụ trên màn tra giá. Fixture 25 dòng kiểm focus/blur ô tìm, 390px thấy ít nhất hai dòng, cuộn hết `#main-scroll` không che dòng cuối dưới BottomNav. Đây chưa phải kiểm bàn phím điện thoại thật.
- Production đọc lại: 22 dịch vụ, 1 gắn SKU, 0 override, 0 thiếu chi phí. SKU `13x18 In lụa`: Lab thu **2.700đ/tấm**, Studio bán **10.000đ/tấm**. 21 dòng chưa gắn không được suy giá bán.
- Cần tài khoản admin/manager cho 7 ca E2E chỉ đọc (`E2E_LAB_EMAIL`/`E2E_LAB_PASSWORD` chưa có; đều skip). Trên điện thoại thật: mở Tra giá in một chạm, tìm `13x18`, đối chiếu giá/đơn vị, mở/tắt bàn phím, xóa từ khóa rồi cuộn hết. Trên PC: mở đúng SKU, đối chiếu giá hiện tại/giá mới rồi hủy, không đổi giá thật chỉ để test.
- Bản tách giá `4e53bfa8` đã `READY` trên Vercel production sau PO duyệt. Không migration, không seed, không đổi quyền/đơn/công nợ.

### 10.6. Sửa hiển thị tiền khi nhập

- PO thấy ô Giá mới hiển thị `10000` thay vì `10.000`. `LabMoneyField` trước đây dùng `Input`; chuyển sang `CurrencyInput` theo `components/ui/REGISTRY.md` cho giá Lab và giá SKU. Chế độ chuỗi bổ sung giữ nguyên kiểm tra nhập, không đổi hành vi các ô tiền hiện có. Ô trống không thành 0; nhập 0 vẫn phải xác nhận.
- Chrome fixture 6/6: tự nhóm khi gõ/xóa, giữ con trỏ khi chèn số, từ chối số âm, dấu nhóm sai, vượt giới hạn. 35/35 unit Labs, ESLint, build PWA và `verify:printing` đạt. Bản sửa `b2f85794` đã `READY` trên production.

### 10.7. Bảng giá gọn trên desktop

- PO duyệt triển khai modal giữa từ 1024px, tối đa 1120px. Bảng bốn cột **Dịch vụ / SKU**, **Giá Lab thu**, **Giá Studio bán khách**, **Thao tác**; hai giá căn phải, thanh tìm và tiêu đề cột giữ nguyên khi cuộn. Sửa giá Lab và gắn/tạo SKU vẫn tại dòng, lưu một lần. Dưới 1024px giữ thẻ và drawer/sheet. Không đổi màn tra giá nhanh, mutation, quyền, DB hay luồng đơn in.
- Chrome fixture 25 dòng: 7 dòng đủ ở 1024×768, 9 ở 1366×900 (đích ≥8), 10 ở 1920×1080. Qua 8 kích thước, kiểm cột không tràn, giữ vị trí khi lưu, gắn SKU báo trùng vẫn giữ dữ liệu nhập, Escape chỉ đóng xác nhận xóa. 35/35 unit Labs, lint, TypeScript, build/PWA, `verify:printing` đạt. PO duyệt push sau kiểm thử; còn nghiệm thu ≥9,5 với dữ liệu thật.
- DB chỉ đọc: 22 dịch vụ, 3 dòng gắn SKU, 0 override. Xác nhận dịch vụ `15x21 Mika` đang gắn `MIKA-15x21` có quy cách `15x12 cm`. PO đối chiếu trước khi báo giá dòng này; không tự chỉnh.
