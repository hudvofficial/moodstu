# T-20261213 — Tối ưu nghiệp vụ Phát sinh & In thêm trên /contracts/[id]

## 1. Mục tiêu
Khép kín vòng đời phát sinh trên trang chi tiết hợp đồng (`/contracts/[id]`) cho vận hành 1 Admin:
- Một chạm chốt **Khách in thêm (Phát sinh)** ngay trong modal `Đặt in`: tạo đơn gửi Lab (giá vốn `cost_price`) + cộng hạng mục phát sinh (giá bán khách `default_selling_price` hoặc nhập tay, `addon_category = 'in_an'`) + cập nhật công nợ/kế hoạch + tùy chọn thu tiền ngay trong 1 transaction nguyên tử.
- Một chạm **+ Phát sinh** ngay tại khối `Chi tiết dịch vụ & sản phẩm` (và lối tắt từ modal `Thu tiền`) cho mọi loại phát sinh (`in_an`, `makeup`, `trang_phuc`, `phu_kien`, `them_gio`, `khac`), hoạt động ở mọi trạng thái HĐ chưa hủy (cả khi còn nợ lẫn đã tất toán), hỗ trợ ghi nợ hoặc thu ngay.
- Liên thông hai chiều giữa `printing_orders` và `contract_items` qua `contract_items.printing_order_id`: hiển thị badge `In thêm`, mã đơn in liên kết, xóa nhanh dòng phát sinh an toàn (chống `overpaid_contracts` & `plan_allocation_exceeds_amount`), và hộp xác nhận khi hủy đơn in gắn phát sinh (giữ khoản thu khách để đổi Lab hay gỡ khỏi HĐ).
- Vá lỗi `release_dress_reservation_atomic` xóa nhầm `contract_items (is_addon = true)` khi khách mặc xong trả váy (`returned`).

## 2. Nguyên tắc bất biến (ADR-014, ADR-016, ADR-020)
- **Không đụng** công thức sổ tài chính (`finance_period_ledger`, `finance_contract_profit_report`, `finance_debt_stats`, `finance_payable_summary`) — dữ liệu đi qua đúng 3 bảng gốc `contract_items`, `printing_orders`, `payments`.
- **Giữ 10/10 check = 0** của `contract_payment_health_checks()`:
  - Mọi phát sinh đi qua `contract_items (is_addon = true)` + `recalc_contract_totals(contract_id)` (trigger ADR-020 tự cân đợt `final`).
  - Thu ngay gọi `process_contract_payment_v2(..., p_update_total => false)` trong cùng transaction (kiểm kỳ khóa, phân bổ `payment_plan_allocations`, hủy phiếu thu không xóa oan đơn in đã gửi Lab).
- ACL tất cả RPC mới: `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;`.

## 3. Kế hoạch triển khai
- Migration: `supabase/migrations/20261213120000_contract_addon_printing_flow.sql`
- Rollback: `supabase/rollback/20261213120000_contract_addon_printing_flow_down.sql`
- SQL test: `supabase/tests/contract_addon_printing_flow.sql`
- Diễn tập trên PG17 clone `mood_restore` (backup prod mới nhất → restore → apply → test → rollback → re-apply ×2) trước khi xin duyệt áp production.
- App/UI: `PrintingOrderForm`, `ContractAddonModal`, `ServiceDetailsBlock`, `PrintOrdersBlock`, `PaymentReceiptForm`, `contract-detail-client.tsx`, `detail-layout-sections.tsx`, actions & Zod schemas + unit tests.
