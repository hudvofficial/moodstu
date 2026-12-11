# Plan — Bán thiệp ghi nợ và thu hồi công nợ

**Trạng thái: PO duyệt và đã áp migration production (11/12/2026). Chưa push app, chưa mở xuất ghi nợ.** ADR-026. Ticket riêng Vật tư + Tài chính; không mở rộng Labs. `admin` và `manager` lập đơn, thu, đổi hẹn; chỉ `admin` hủy thu, điều chỉnh và hoàn tiền. Cả hai không được ghi ngược kỳ khóa. Bản đầu nhắc nội bộ trong app cho nhóm có quyền Vật tư; chưa bật lịch gửi ngoài app. Dùng CRM, không tự ghép đối tác; hỗ trợ thu lúc giao và thu gộp.

## 1. Hiện trạng và rủi ro

- `components/inventory/stock-out-modal.tsx` → `app/actions/inventory-mutations.ts` → `create_sale_receipt_atomic`: bán lẻ hiện tạo phiếu thu và xuất kho cùng lượt. Ngày thu đang được dùng cho báo cáo giá vốn bán lẻ. Phiếu thu bán vật tư còn liên quan đến cơ chế hoàn tồn khi hủy. Một giá trị `ghi_no` trong phương thức thanh toán không tách được các việc này.
- Migration định nghĩa `finance_period_ledger` (`20260911160000_t1_close_timeline_ve_ledger.sql`) dùng `cash_in.retail_amt` cho cả tiền thu lẻ lẫn doanh thu lẻ. Khi giao và thu khác kỳ, phải tách ở **nguồn sổ kỳ**, không vá từng màn. `finance_cash_entries` vẫn là nguồn tiền thực nhận/thực chi.
- `/finance/debts`, `finance_debt_stats`, `get_receivable_aging`, `finance_pending_collections` hiện không có nguồn công nợ bán thiệp theo từng đơn. Luồng phải thu hợp đồng và phải trả Lab/thợ/NCC giữ nguyên. Trước khi thiết kế migration: đối chiếu định nghĩa đang chạy bằng truy vấn chỉ đọc, rà caller trực tiếp, báo cáo xuất file, Moodie, chốt sổ và thông báo.

## 2. Nghiệp vụ và nguồn số

**Đối tác đặt thiệp** là bên mua và có nghĩa vụ trả Mood; cô dâu/chú rể của đối tác không phải người đứng nợ. Chọn hồ sơ khách có ID ổn định từ CRM nếu mô hình hiện tại phù hợp; cho tạo nhanh hồ sơ khi chưa có. Tìm theo tên/SĐT chuẩn hóa, nhưng không tự gộp hồ sơ theo tên hoặc số điện thoại. Lưu thông tin liên hệ tại thời điểm bán trên chứng từ; đổi số/đổi tên không làm mất lịch sử. Không dùng danh mục NCC/phải trả để đại diện khoản phải thu. Không tự bù trừ nếu cùng đối tác vừa mua thiệp vừa cung cấp dịch vụ cho Mood.

| Nguồn | Ghi khi nào | Không dùng để |
|---|---|---|
| **Đơn bán thiệp** | Giao/xuất thiệp để bán. Lưu đối tác, ngày giao thực tế, số lượng, đơn giá, tổng bán, ngày hẹn (có thể trống), mã chứng từ | Khẳng định tiền đã vào két |
| **Phiếu xuất / nhập trả** | Hàng thật ra/vào kho. Chốt giá vốn lúc xuất; hàng trả hợp lệ dùng giá vốn gốc | Ghi tiền hoặc tự đổi công nợ |
| **Phiếu thu + phân bổ** | Nhận tiền thật. Một phiếu có thể phân bổ nhiều đơn của cùng đối tác | Xuất kho lần nữa hoặc ghi lại doanh thu |
| **Điều chỉnh / hoàn tiền** | Giảm giá, hủy, trả hàng hoặc tiền thực trả lại, có loại nghiệp vụ và lý do | Xóa lịch sử nguồn hoặc giả lập phiếu thu/chi |

**Tiền và ngày:** VND nguyên; số dư lấy từ đơn, điều chỉnh có hiệu lực và phân bổ phiếu còn hiệu lực, không nhập tay. Trạng thái **Chưa thu / Thu một phần / Đã thu** dẫn xuất từ số dư; **Chưa hẹn / Chưa đến hạn / Đến hạn hôm nay / Quá hạn** là trục riêng, chỉ áp với đơn còn phải thu. Ngày giao, hẹn, thu và ngày hạch toán điều chỉnh lưu riêng; dùng múi giờ Việt Nam. Hẹn thu chưa có thì vẫn có nợ, không tự gắn quá hạn. Hẹn lại lưu ngày cũ/mới, lý do, người sửa; không thay ngày xuất/thu. Đối tác chưa thu được tiền khách của họ không làm thay đổi số Mood phải thu.

## 3. Luồng vận hành (bản đầu)

1. **Xuất kho → Bán lẻ.** Chọn **Thu ngay / Ghi nợ**; ghi nợ vẫn thuộc bán lẻ, không giả hợp đồng. Chọn đối tác, vật tư, số lượng, giá bán; ngày xuất mặc định hôm nay. Có thể nhập số **Thu lúc giao** (mặc định 0). Chỉ hiện phương thức tiền mặt/chuyển khoản khi có tiền thực nhận; nếu 0 thì không có phiếu 0đ. Tóm tắt trước lưu: số thiệp ra, tổng bán, thu ngay, còn nợ, ngày hẹn. Một lần lưu tạo đơn + trừ tồn + khoản thu/phân bổ (nếu có); lỗi bất kỳ thì không lưu dở. Bán lẻ thu ngay cũ và 3 loại xuất còn lại giữ nguyên ở đợt này; không tự chuyển chứng từ lịch sử sang mô hình mới.
2. **Theo dõi tại Vật tư → Công nợ bán thiệp**, cùng nguồn và lối vào ở **Tài chính → Công nợ → Bán thiệp**. Hiện tổng theo đối tác, từng đơn, lịch sử thu, số còn nợ/quá hạn; tìm tên/mã đơn và lọc **Đến hạn hôm nay / Sắp đến hạn / Quá hạn / Chưa hẹn**. Bảng kê theo đối tác có số đầu kỳ, phát sinh, điều chỉnh, đã thu, cuối kỳ, truy ngược tới chứng từ; chỉ chia sẻ theo thao tác người dùng. Chi tiết phiếu xuất dẫn tới đơn; đơn dẫn tới phiếu thu và ngược lại.
3. **Thu theo đơn hoặc theo đối tác.** Nhập số nhận, ngày nhận, phương thức, tham chiếu chuyển khoản (nếu có); tick các đơn và duyệt số cấn từng đơn. Gợi ý ưu tiên nợ đến hạn cũ nhất, đơn chưa hẹn xếp theo ngày giao; người dùng có quyền đổi trước khi lưu. Tổng phân bổ phải đúng bằng tiền nhận; không cấn quá số còn nợ, sang đối tác khác hoặc âm. Khoản khách trả thừa/ứng trước chưa có mô hình tiền ứng: không ghi nó thành thanh toán đơn đã tất toán. Chuyển ngoại lệ cho tài chính đối soát; quyết định nghiệp vụ ứng trước riêng nếu xảy ra thường xuyên.
4. **Nhắc và thu hồi.** Dashboard **Cần thu tiền** có nguồn Bán thiệp, dẫn đến đối tác/đơn và tách khỏi hợp đồng. Danh sách nhắc tính từ số dư và ngày hẹn hiện tại, kể cả khi chưa chạy lịch nền. Đề xuất nhắc nội bộ trước 3 ngày, đến hạn, khi chuyển quá hạn; một thông báo/mốc/đơn/phiên bản ngày hẹn, gom theo đối tác khi hiển thị. Dùng hạ tầng thông báo hiện có nếu có lịch chạy đáng tin; kiểm lại số dư trước gửi, không nhắc đơn đã tất toán/hủy, không gửi dồn sau gián đoạn. Chưa SMS/Zalo tự động. Nếu chưa có scheduler đã kiểm chứng, phát hành với danh sách nhắc trong app và phân công theo dõi, không hứa push đúng giờ.

## 4. Hủy, trả và sửa sai

| Tình huống | Xử lý |
|---|---|
| Nhập nhầm số lượng/giá trước khi giao | Không có luồng nháp mới trong bản đầu. Nếu đã lỡ ghi xuất, dùng chứng từ đảo có lý do hoặc quy trình chỉnh sai được duyệt, không sửa/xóa dòng gốc trực tiếp. |
| Hủy đơn chưa thu / trả một phần | Giảm giá trị phải thu theo lượng trả hoặc khoản điều chỉnh. Chỉ nhập lại hàng thật nhận về **có thể tái sử dụng**, không tự cộng tồn cho thiệp đã in theo tên. Dòng không nhập lại không đảo giá vốn tồn kho. Đổi SKU qua trả + xuất mới đã liên kết. |
| Trả hàng hoặc giảm giá sau khi đã thu | Khoản giảm cấn phần còn nợ trước; vượt phần còn nợ là **khoản cần hoàn**, không hiển thị phải thu âm. Chỉ ghi tiền ra khi thực hoàn, liên kết chứng từ gốc, không biến hoàn tiền thành chi phí vận hành. Phải có quy trình/chứng từ được duyệt cho ca này trước khi bật bán ghi nợ; nếu chưa tự động hóa, dùng luồng tài chính có liên kết và đối chiếu được. |
| Phiếu thu nhập sai / chuyển khoản chưa thực nhận | Vô hiệu hóa phiếu và đảo phân bổ cùng giao dịch, mở lại nợ, **không hoàn kho**. Phiếu thu phân bổ nhiều đơn đảo đủ từng đơn; muốn tách/sửa số phải hủy và lập lại theo quyền/kỳ mở. Phiếu hợp lệ nhưng tiền thật đã trả lại dùng **hoàn tiền**, không hủy dấu vết. |
| Kỳ đã khóa | Không sửa ngược ngày gốc. Hạch toán điều chỉnh có tham chiếu ở kỳ mở theo quy trình tài chính đã duyệt, giữ snapshot kỳ cũ. Nếu chưa có cách điều chỉnh hợp lệ, chặn thao tác và báo rõ lý do, không tạo chứng từ giả. |

## 5. Báo cáo và đối chiếu liên hệ thống

- **Kho:** giao dịch xuất/nhập trả và giá vốn theo ngày giao/nhận trả; phiếu thu, cấn nợ, sửa ngày hẹn không đổi tồn. Chi tiết giao dịch mới không phụ thuộc `receipt_id` để biết giao dịch xuất.
- **Két / dòng tiền / phiếu thu:** chỉ thu thực nhận theo ngày nhận, hoàn thực trả theo ngày trả; `finance_cash_entries` đếm mỗi phiếu một lần, không cộng qua từng dòng phân bổ. Phiếu thu thu nợ nhận diện bằng liên kết nghiệp vụ, không dựa vào ghi chú. Chặn sửa/xóa qua đường phiếu thu chung làm đứt phân bổ.
- **Doanh thu / lãi lỗ:** đơn mới ghi doanh thu và giá vốn theo ngày giao, điều chỉnh theo ngày ghi sổ được duyệt; thu nợ không tạo doanh thu mới. `finance_period_ledger` cộng doanh thu đơn mới và chỉ loại phiếu **thu nợ đơn mới** khỏi phần doanh thu lịch sử tính theo phiếu, không loại khỏi két. Không đổi cách tính lịch sử hoặc nhân đôi giá vốn. Dashboard, Báo cáo, xuất file, chốt sổ và Moodie đọc cùng nguồn; số không hỗ trợ thì ghi rõ phạm vi thay vì trộn nhãn.
- **Phải thu / dự báo:** dùng một nguồn khoản phải thu bán thiệp cho list, tổng, tuổi nợ, bảng kê, nhắc hạn; đối chiếu với phải thu hợp đồng ở số tổng, có phân loại nguồn. Khoản chưa hẹn nằm ở nhóm riêng, không ghi thành tiền chắc chắn thu của tháng. Đối chiếu **dư đầu + bán chịu phát sinh − giảm trừ vào phải thu − thu cấn nợ + đảo phân bổ ± điều chỉnh = dư cuối**; khoản cần hoàn đối chiếu riêng, không bù tự động.

**Ca đối chiếu gốc:** 29/12 giao thiệp 1.200.000đ, giá vốn 700.000đ, thu lúc giao 200.000đ. Tháng 12: két +200.000đ, doanh thu +1.200.000đ, giá vốn +700.000đ, phải thu cuối kỳ 1.000.000đ. Tháng 1 thu 500.000đ: két +500.000đ, còn nợ 500.000đ, doanh thu/giá vốn lần thu = 0. Một lần chuyển tiếp 800.000đ cấn 500.000đ vào đơn này, 300.000đ vào đơn thứ hai cùng đối tác: **một phiếu** 800.000đ; hai số dư giảm đúng phần phân bổ. Hủy phiếu do nhập nhầm (kỳ mở) khôi phục hai số dư, không đổi tồn và không làm phát sinh doanh thu.

## 6. Thiết kế ghi và quyền (đề xuất, chưa khóa schema)

- Mô hình đơn bán độc lập chứng từ tiền; dòng giao dịch kho tham chiếu đơn, phân bổ tham chiếu phiếu thu và đơn. Rà các ràng buộc `source_type`, trigger hoàn kho, entrypoint chỉnh giao dịch kho, API phiếu thu và tất cả đường đọc trước khi chọn schema/RPC. Không tái dụng `debts` như bảng nhập tay số dư, không dùng hợp đồng giả. Dùng `receipts` cho tiền thật; tham khảo mô hình phân bổ phiếu chi hiện có nhưng không dùng chung sổ phải trả.
- Tạo đơn, thu, đảo thu, trả hàng/hoàn tiền mỗi nghiệp vụ là một giao dịch DB nhất quán, gồm audit. Khóa dòng tồn/đơn theo thứ tự ổn định; tính lại số dư phía server, trả xung đột nếu dữ liệu đã thay đổi. Khóa chống gửi lại theo thao tác: timeout/retry cùng yêu cầu trả cùng chứng từ, không trừ tồn/thu hai lần. Sai tham chiếu, khác đối tác, thiếu tồn, vượt nợ hoặc kỳ khóa đều không để lại ghi dở. Kiểm quyền trong server action, kiểm ACL/RPC và toàn bộ đường ghi cũ.
- Mặc định tiếp tục chỉ `admin`/`manager` có quyền module. PO chốt vai trò được ghi nợ, thu, gia hạn, hủy/hoàn và điều chỉnh; đề xuất hủy/hoàn/điều chỉnh chỉ người có quyền tài chính được duyệt, phải có lý do. Audit ghi actor, thời điểm, dữ liệu trước/sau, các mã liên quan. Không đưa thông tin tài chính vào realtime payload; chỉ báo làm mới theo cơ chế hiện có, revalidate đúng màn sau commit.

## 7. Thứ tự triển khai, nghiệm thu và rollback

1. **Duyệt spec.** Xác nhận quy tắc bên dưới. Kiểm kê SQL/RPC/caller và quyền đang chạy bằng truy vấn chỉ đọc, đối chiếu một số phiếu thiệp thật với tồn, két và báo cáo; ghi baseline theo kỳ. Thống kê nợ cũ nếu PO cung cấp danh sách; không suy nợ từ ghi chú hay tự phát lại giao dịch cũ. Nếu cần nhập dư đầu, lập nghiệp vụ riêng có đối chiếu chứng từ, không trừ tồn/ghi doanh thu hoặc tiền lần nữa.
2. **Làm trên clone.** Migration cộng thêm, tương thích phiên bản cũ khi chưa có giao dịch mới. Hoàn thiện nguồn ghi/đọc, đối chiếu và UI xuyên suốt trước khi mở ghi. Kiểm giao tháng này/thu tháng sau; thu tại lúc giao, nhiều đợt, một phiếu nhiều đơn; ngày hẹn trống/đổi hẹn; thiếu tồn, thu đồng thời, double-submit/retry; hủy/đảo, trả loại nhập lại và không nhập lại, khoản cần hoàn, kỳ khóa; truy cập sai quyền; nhắc đúng và không lặp. Các màn tổng lệch **0đ**, tồn lệch **0 đơn vị**. Chạy verify kho/tài chính/báo cáo/két và hồi quy bán lẻ thu ngay, xuất HĐ, bán thêm HĐ, nội bộ, công nợ HĐ, Labs và NCC. Nghiệm thu mobile/desktop trên clone theo kịch bản kế toán; không seed production.
3. **Phát hành có cổng duyệt.** Backup và diễn tập restore trên clone; duyệt migration, diff và push riêng. Áp schema trước, deploy với cổng **tắt ghi mới**; kiểm report/baseline và phiên bản đang chạy; thử Vật tư + Tài chính với đối tác thật được PO chọn trong vận hành thật, không tạo đơn giả trên prod. Mở rộng sau đối chiếu xuyên kỳ và hết ngoại lệ pilot. Theo dõi lỗi ghi/nhắc, phiếu lệch phân bổ, lệch số dư/tồn, giao dịch thiếu audit; có người nhận xử lý.
4. **Rollback.** Trước giao dịch thật đầu tiên có thể tắt luồng mới và quay bản cũ đã kiểm tương thích. Sau khi đã ghi: tắt **tạo đơn ghi nợ mới**, giữ xem/đối chiếu/thu các đơn đang mở nếu các luồng này an toàn. Không rollback về báo cáo không hiểu dữ liệu mới, không drop bảng hay restore đè production. Nếu lỗi ở thu/đảo, khóa đúng đường ghi lỗi và sửa tiến tới; giữ số dư, lịch sử, chứng từ và audit.

### PO cần chốt trước khi viết migration

1. Dùng hồ sơ CRM cho đối tác đặt thiệp; có cần phân công người phụ trách, hạn mức nợ hoặc ngày hẹn mặc định không? Đề xuất: dùng CRM nếu phù hợp, chưa chặn hạn mức, không tự đoán ngày hẹn.
2. Cho thu một phần lúc giao và gộp nhiều đơn cùng đối tác ngay bản đầu? Đề xuất: có cả hai; không bù trừ phải trả, không tự cấn khác đối tác.
3. Ai được ghi nợ, gia hạn, thu, hủy và duyệt hoàn/điều chỉnh kỳ khóa? Nhắc nội bộ cho ai? Chốt người xử lý ngoại lệ trả thừa, khoản cần hoàn và nợ cũ.


## 8. Kết quả triển khai trên clone (11/12/2026)

- Schema: 4 bảng mới, RPC ghi nguyên tử + đọc, trigger chặn đường sửa/xóa chứng từ đã liên kết. Bật ghi bằng `NEXT_PUBLIC_INVENTORY_CREDIT=1`, chỉ đọc bằng `NEXT_PUBLIC_INVENTORY_CREDIT_READ=1`; toàn bộ xương sống UI nằm sau cờ này để deploy an toàn trước khi mở.
- Sổ kỳ: doanh thu bán thiệp tính theo ngày giao đơn, không theo phiếu thu; giá vốn trừ phần nhập lại. Phiếu thu nợ bị loại khỏi doanh thu ngoài hợp đồng nhưng vẫn vào két; hoàn tiền vào tiền ra và không thành chi phí. Báo cáo, dashboard, công nợ, tuổi nợ và dự báo dòng tiền đọc cùng nguồn mới. Chốt sổ, kỳ khóa và số quá khứ không đổi cách tính.
- Kiểm chứng: PostgreSQL 17 dựng từ dump production 11/12, chạy `supabase/tests/inventory_credit_sales.sql` PASS (kể cả hai ca gửi mã khác vẫn chặn vượt nợ, hủy thu không hoàn kho, kỳ khóa không ghi dở, ACL anon/authenticated bị từ chối). 3/3 unit, TypeScript, ESLint, build PWA, `verify:inventory`, `verify:utf8` đạt. Hai route trả 307 về đăng nhập khi chưa có phiên.
- **Chưa nghiệm thu:** chưa có tài khoản admin/manager trên UI thật nên chưa kiểm bàn phím/390px/1366px, chưa thử giao dịch ghi trên production, chưa chốt UI thật với kỳ khóa. Chưa nhập nợ cũ, chưa bật gửi nhắc ngoài app.
- **Sau PO duyệt:** backup production mới `H:/backups/mood-studio/inventory-credit-20261211/pre-credit.dump` (94 bảng); restore PostgreSQL 17, áp và rollback đạt. Production COMMIT cả ba migration cùng transaction; 6/6 fingerprint kho, chứng từ và sổ khớp, ACL chỉ service role, 0 đơn/0 thao tác. Vercel Production đã đặt `NEXT_PUBLIC_INVENTORY_CREDIT_READ=1`, `NEXT_PUBLIC_INVENTORY_CREDIT=0`; bản phát hành `2.0.12` mở lối vào nghiệm thu, giữ tắt xuất ghi nợ mới. Không bật xuất ghi nợ trước nghiệm thu. Build `READ=1`/ghi `0` đạt. `verify:cashflow-ledger` khớp 12/12 tháng. `verify:reports` vẫn đỏ ở công nợ hợp đồng (`overdue` 3,3 triệu vs `receivable_due` 3,6 triệu); tái hiện đúng số trên clone đã rollback, không do migration.
