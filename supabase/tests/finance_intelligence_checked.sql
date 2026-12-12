-- Kiểm chứng A/B trên DB clone (chạy trong transaction ROLLBACK, không đổi dữ liệu).
\set ON_ERROR_STOP on

BEGIN;

-- 1. Kiểm ACL chặt chẽ: chỉ postgres & service_role, cấm PUBLIC/anon/authenticated
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.get_finance_intelligence_checked()', 'EXECUTE') THEN
    RAISE EXCEPTION 'ACL fail: anon can execute get_finance_intelligence_checked';
  END IF;
  IF has_function_privilege('authenticated', 'public.get_finance_intelligence_checked()', 'EXECUTE') THEN
    RAISE EXCEPTION 'ACL fail: authenticated can execute get_finance_intelligence_checked';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.get_finance_intelligence_checked()', 'EXECUTE') THEN
    RAISE EXCEPTION 'ACL fail: service_role cannot execute get_finance_intelligence_checked';
  END IF;
  -- Hàm cũ vẫn tồn tại và không bị sửa
  IF to_regprocedure('public.get_finance_intelligence()') IS NULL THEN
    RAISE EXCEPTION 'Missing legacy RPC get_finance_intelligence()';
  END IF;
END $$;

-- 2. Đối chiếu A/B trực tiếp trên dữ liệu thật của bản sao production
DO $$
DECLARE
  v_old text;
  v_new text;
BEGIN
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL THEN
    RAISE EXCEPTION 'Clone non-empty DB returned NULL from get_finance_intelligence_checked';
  END IF;
  IF v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'A/B mismatch on clone data: old <> new';
  END IF;
END $$;

-- 3. Lưu 1 customer_id và 1 service_type thật để tạo fixture, rồi xóa sạch cả 9 bảng
CREATE TEMP TABLE _test_ctx AS
SELECT
  (SELECT id FROM public.customers LIMIT 1) AS customer_id,
  (SELECT service_type FROM public.contracts LIMIT 1) AS service_type;

TRUNCATE TABLE
  public.payment_plans,
  public.payments,
  public.receipts,
  public.expenses,
  public.debts,
  public.budgets,
  public.fixed_costs,
  public.financial_goals,
  public.contracts
CASCADE;

-- 4. Cả 9 bảng đều rỗng -> phải trả NULL
DO $$
BEGIN
  IF public.get_finance_intelligence_checked() IS NOT NULL THEN
    RAISE EXCEPTION 'Expected NULL when all 9 basis tables are empty';
  END IF;
END $$;

-- 5. Kiểm từng bảng trong 9 bảng là nguồn duy nhất (kể cả payment_plans)
DO $$
DECLARE
  v_cust uuid;
  v_svc text;
  v_old text;
  v_new text;
BEGIN
  SELECT customer_id, service_type::text INTO v_cust, v_svc FROM _test_ctx;

  -- (1) contracts
  EXECUTE format(
    'INSERT INTO public.contracts (contract_code, customer_id, service_type) VALUES (%L, %L, %L)',
    'TEST-BASIS-1', v_cust, v_svc
  );
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: contracts';
  END IF;
  DELETE FROM public.contracts;

  -- (2) payments
  INSERT INTO public.payments (amount) VALUES (100000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: payments';
  END IF;
  DELETE FROM public.payments;

  -- (3) receipts
  INSERT INTO public.receipts (receipt_date, receipt_type, receipt_amount) VALUES (current_date, 'retail', 50000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: receipts';
  END IF;
  DELETE FROM public.receipts;

  -- (4) expenses
  INSERT INTO public.expenses (amount) VALUES (20000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: expenses';
  END IF;
  DELETE FROM public.expenses;

  -- (5) debts
  INSERT INTO public.debts (type, entity_type, entity_name, amount) VALUES ('receivable', 'customer', 'Test', 30000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: debts';
  END IF;
  DELETE FROM public.debts;

  -- (6) budgets
  INSERT INTO public.budgets (category_name, period_month, period_year) VALUES ('Test', 12, 2026);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: budgets';
  END IF;
  DELETE FROM public.budgets;

  -- (7) fixed_costs
  INSERT INTO public.fixed_costs (cost_code, cost_name) VALUES ('FC-TEST-1', 'Test Fixed');
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: fixed_costs';
  END IF;
  DELETE FROM public.fixed_costs;

  -- (8) financial_goals
  INSERT INTO public.financial_goals (name) VALUES ('Test Goal');
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: financial_goals';
  END IF;
  DELETE FROM public.financial_goals;

  -- (9) payment_plans (tạm gỡ FK trong transaction rollback để cô lập duy nhất bảng payment_plans)
  ALTER TABLE public.payment_plans DROP CONSTRAINT payment_plans_contract_id_fkey;
  INSERT INTO public.payment_plans (contract_id, stage_name, amount) VALUES (gen_random_uuid(), 'deposit', 100000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for table: payment_plans';
  END IF;

  -- (10) Hỗn hợp nhiều bảng
  INSERT INTO public.payments (amount) VALUES (250000);
  INSERT INTO public.expenses (amount) VALUES (50000);
  v_old := public.get_finance_intelligence()::text;
  v_new := public.get_finance_intelligence_checked()::text;
  IF v_new IS NULL OR v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Basis check failed for mixed tables';
  END IF;
END $$;

ROLLBACK;
SELECT 'finance_intelligence_checked SQL suite PASSED (ACL + clone A/B + empty + 9/9 solo + mixed)' AS verdict;
