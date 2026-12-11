-- Chỉ chạy trên clone có schema và dữ liệu mẫu; toàn bộ fixture rollback.
BEGIN;
DO $$
DECLARE
  a uuid; m uuid := gen_random_uuid(); other uuid := gen_random_uuid(); c uuid; c2 uuid; i uuid;
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); k uuid := gen_random_uuid(); rec uuid;
  d date := public.vn_date(now()); sold date := (date_trunc('month', d) - interval '1 day')::date;
  stock int; avg_cost numeric; before_sale record; before_paid record; after_row record; view_data jsonb; audit_count bigint;
  input jsonb; res jsonb; blocked bool; totals record;
BEGIN
  SELECT auth_user_id INTO STRICT a FROM public.employees WHERE role='admin' AND status='active' AND deleted_at IS NULL AND auth_user_id IS NOT NULL LIMIT 1;
  SELECT id INTO STRICT c FROM public.customers WHERE deleted_at IS NULL AND status='active' ORDER BY id LIMIT 1;
  SELECT id INTO STRICT c2 FROM public.customers WHERE deleted_at IS NULL AND status='active' AND id<>c ORDER BY id LIMIT 1;
  SELECT id,current_stock,average_unit_price INTO STRICT i,stock,avg_cost FROM public.inventory_items WHERE current_stock>=12 AND status='active' LIMIT 1;
  INSERT INTO auth.users(id) VALUES(m),(other);
  INSERT INTO public.employees(employee_code,full_name,auth_user_id,role,status) VALUES
    ('CREDIT-TEST-M','Fixture manager',m,'manager','active'),('CREDIT-TEST-S','Fixture sale',other,'sale','active');
  SELECT * INTO STRICT before_sale FROM public.finance_period_ledger(sold,sold);
  SELECT * INTO STRICT before_paid FROM public.finance_period_ledger(d,d);
  SELECT * INTO STRICT totals FROM public.finance_debt_stats();
  input := jsonb_build_object('kind','sale','item',i,'customer',c,'date',sold,'due',d-1,'quantity',12,'price',100000,'amount',200000,'method','tien_mat');
  res := public.inventory_credit_write(s1,m,input);
  ASSERT res = public.inventory_credit_write(s1,m,input), 'retry không tạo thêm';
  ASSERT (SELECT current_stock FROM public.inventory_items WHERE id=i)=stock-12, 'tồn chỉ trừ một lần';
  ASSERT (SELECT remaining FROM public.inventory_credit_balances(d) WHERE sale_id=s1)=1000000, 'dư sau thu lúc giao';
  ASSERT (SELECT b.receivable FROM public.finance_debt_stats() b)=totals.receivable+1000000, 'tổng phải thu';
  ASSERT (SELECT b.overdue FROM public.finance_debt_stats() b)=totals.overdue+1000000, 'tổng quá hạn';
  SELECT * INTO STRICT after_row FROM public.finance_period_ledger(sold,sold);
  ASSERT after_row.cash_in_retail-before_sale.cash_in_retail=200000 AND after_row.revenue_retail-before_sale.revenue_retail=1200000
    AND after_row.cost_cogs_retail-before_sale.cost_cogs_retail=12*avg_cost, 'két/doanh thu/giá vốn ngày giao';
  PERFORM public.inventory_credit_write(k,m,jsonb_build_object('kind','collect','customer',c,'date',d,'amount',500000,'method','chuyen_khoan',
    'allocations',jsonb_build_array(jsonb_build_object('sale',s1,'amount',500000))));
  SELECT * INTO STRICT after_row FROM public.finance_period_ledger(d,d);
  ASSERT after_row.cash_in_retail-before_paid.cash_in_retail=500000 AND after_row.revenue_retail=before_paid.revenue_retail
    AND after_row.cost_cogs_retail=before_paid.cost_cogs_retail, 'thu kỳ sau không ghi lại doanh thu/giá vốn';
  ASSERT (SELECT remaining FROM public.inventory_credit_balances(sold) WHERE sale_id=s1)=1000000, 'bảng kê quá khứ';

  UPDATE public.inventory_items SET current_stock=stock+100 WHERE id=i; -- tạo tồn cho các ca tiếp theo
  PERFORM public.inventory_credit_write(s2,m,input||jsonb_build_object('date',d,'due',NULL,'quantity',3,'amount',0));
  ASSERT NOT EXISTS (SELECT 1 FROM public.inventory_credit_allocations WHERE sale_id=s2), 'ghi nợ không tạo phiếu 0đ';
  PERFORM public.inventory_credit_write(s3,m,input||jsonb_build_object('customer',c2,'date',d,'due',NULL,'quantity',3,'amount',0));
  input := jsonb_build_object('kind','collect','customer',c,'date',d,'amount',800000,'method','chuyen_khoan',
    'allocations',jsonb_build_array(jsonb_build_object('sale',s1,'amount',500000),jsonb_build_object('sale',s2,'amount',300000)));
  blocked := false;
  BEGIN PERFORM public.inventory_credit_write(gen_random_uuid(),m,input||jsonb_build_object('allocations',
    jsonb_build_array(jsonb_build_object('sale',s1,'amount',500000),jsonb_build_object('sale',s3,'amount',300000))));
  EXCEPTION WHEN raise_exception THEN blocked := true; END;
  ASSERT blocked, 'chặn cấn khác đối tác';
  res := public.inventory_credit_write(gen_random_uuid(),m,input);
  rec := (res->>'receipt')::uuid;
  ASSERT (SELECT count(*) FROM public.inventory_credit_allocations WHERE receipt_id=rec)=2, 'một phiếu hai phân bổ';
  ASSERT (SELECT receipt_amount FROM public.receipts WHERE id=rec)=800000, 'phiếu thu đúng thực nhận';
  ASSERT (SELECT remaining FROM public.inventory_credit_balances(d) WHERE sale_id=s1)=0;
  view_data := public.inventory_credit_read(NULL,'','all',NULL,NULL,0,NULL,rec);
  ASSERT jsonb_array_length(view_data->'sales')=2, 'phiếu dẫn ngược đúng hai đơn';
  ASSERT (SELECT (public.inventory_credit_read(c,'','all',sold,d,0,NULL,NULL)->'period'->>'closing')::numeric)=0, 'bảng kê cuối kỳ';
  blocked := false;
  BEGIN PERFORM public.inventory_credit_write(gen_random_uuid(),m,input); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked, 'chặn thu vượt cả khi gửi mã khác';
  input := jsonb_build_object('kind','void','receipt',rec,'date',d,'reason','Phiếu nhập sai');
  blocked := false;
  BEGIN PERFORM public.inventory_credit_write(gen_random_uuid(),m,input); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked, 'manager không được hủy';
  blocked := false;
  BEGIN UPDATE public.receipts SET deleted_at=now() WHERE id=rec; EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked, 'khóa đường xóa phiếu cũ';
  PERFORM public.inventory_credit_write(gen_random_uuid(),a,input);
  ASSERT (SELECT remaining FROM public.inventory_credit_balances(d) WHERE sale_id=s1)=500000;
  ASSERT (SELECT remaining FROM public.inventory_credit_balances(d) WHERE sale_id=s2)=300000;
  ASSERT (SELECT current_stock FROM public.inventory_items WHERE id=i)=stock+94, 'hủy thu không hoàn kho';
  blocked := false;
  BEGIN PERFORM public.inventory_credit_write(gen_random_uuid(),other,jsonb_build_object('kind','reschedule','sale',s1,'due',d,'reason','Hẹn lại')); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked, 'sale không có quyền';
  PERFORM public.inventory_credit_write(gen_random_uuid(),m,jsonb_build_object('kind','reschedule','sale',s1,'expectedDue',d-1,'due',d+2,'reason','Hẹn lại'));
  view_data := public.inventory_credit_read(c,'','all',sold,d,0,s1,NULL);
  ASSERT view_data#>>'{sales,0,due_status}'='soon';
  ASSERT (view_data#>>'{period,closing}')::numeric=800000;
  ASSERT jsonb_array_length(public.get_cashflow_forecast(7)::jsonb->'forecast30Days')=7;
  PERFORM public.inventory_credit_write(gen_random_uuid(),a,jsonb_build_object('kind','adjust','sale',s1,'date',d,'amount',600000,
    'quantity',6,'restock',2,'reason','Trả sáu thiệp, hai tái sử dụng'));
  ASSERT (SELECT current_stock FROM public.inventory_items WHERE id=i)=stock+96, 'chỉ nhập lại hai thiệp đạt';
  ASSERT (SELECT to_refund FROM public.inventory_credit_balances(d) WHERE sale_id=s1)=100000, 'giảm trừ vượt nợ sinh khoản cần hoàn';
  SELECT * INTO STRICT before_paid FROM public.finance_period_ledger(d,d);
  PERFORM public.inventory_credit_write(gen_random_uuid(),a,jsonb_build_object('kind','refund','sale',s1,'date',d,'amount',100000,'method','tien_mat','reason','Đã hoàn cho đối tác'));
  SELECT * INTO STRICT after_row FROM public.finance_period_ledger(d,d);
  ASSERT after_row.cash_out-before_paid.cash_out=100000 AND after_row.cost_overhead=before_paid.cost_overhead
    AND after_row.revenue_retail=before_paid.revenue_retail, 'hoàn là tiền ra, không chi phí mới, không giảm doanh thu lần nữa';
  ASSERT (SELECT to_refund+remaining FROM public.inventory_credit_balances(d) WHERE sale_id=s1)=0;
  INSERT INTO public.finance_monthly_closes(period,status) VALUES (to_char(d,'YYYY-MM'),'locked')
    ON CONFLICT (period) DO UPDATE SET status='locked';
  SELECT count(*) INTO audit_count FROM public.inventory_credit_commands;
  blocked := false;
  BEGIN PERFORM public.inventory_credit_write(gen_random_uuid(),a,jsonb_build_object('kind','adjust','sale',s2,'date',d,'amount',1000,
    'quantity',0,'restock',0,'reason','Điều chỉnh kỳ khóa')); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked AND (SELECT count(*) FROM public.inventory_credit_commands)=audit_count, 'kỳ khóa không ghi dở';
  ASSERT (SELECT count(*) FROM public.audit_logs WHERE table_name='inventory_credit_commands')=audit_count, 'audit nguyên tử';
  ASSERT NOT has_function_privilege('anon','public.inventory_credit_write(uuid,uuid,jsonb)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.inventory_credit_read(uuid,text,text,date,date,integer,uuid,uuid)','EXECUTE');
  RAISE NOTICE 'PASS: tồn, ghi nợ, thu gộp, khóa kỳ, đảo/hoàn, ACL, audit, két và sổ kỳ';
END $$;
ROLLBACK;
