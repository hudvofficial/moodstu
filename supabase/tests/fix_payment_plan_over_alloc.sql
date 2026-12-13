-- SQL Test: supabase/tests/fix_payment_plan_over_alloc.sql
-- Verifies Part A (HD-2026-0074 cleanup) + Part B (process_contract_payment_v2 auto-rebalance) + ACL
BEGIN;

DO $$
DECLARE
  v_issues integer;
  v_dep_amount numeric;
  v_dep_status text;
  v_fin_amount numeric;
  v_fin_status text;
  v_actor_id uuid;
  v_customer_id uuid;
  v_contract_id uuid;
  v_res json;
  v_pay1_id uuid;
  v_anon_exec boolean;
  v_auth_exec boolean;
  v_sr_exec boolean;
BEGIN
  -- Case 1: Global health checks = 0 (including HD-2026-0074 cleaned up)
  SELECT COALESCE(SUM(issue_count), 0) INTO v_issues
  FROM public.contract_payment_health_checks();
  IF v_issues <> 0 THEN
    RAISE EXCEPTION 'Case 1 FAIL: expected 0 health check issues, got %', v_issues;
  END IF;

  SELECT amount, status INTO v_dep_amount, v_dep_status
  FROM public.payment_plans
  WHERE contract_id = (SELECT id FROM public.contracts WHERE contract_code = 'HĐ-2026-0074')
    AND stage_key = 'deposit';
  SELECT amount, status INTO v_fin_amount, v_fin_status
  FROM public.payment_plans
  WHERE contract_id = (SELECT id FROM public.contracts WHERE contract_code = 'HĐ-2026-0074')
    AND stage_key = 'final';

  IF v_dep_amount <> 5000000 OR v_dep_status <> 'paid' OR v_fin_amount <> 5000000 OR v_fin_status <> 'pending' THEN
    RAISE EXCEPTION 'Case 1 FAIL: HD-2026-0074 plans mismatch (dep=%/%, fin=%/%)', v_dep_amount, v_dep_status, v_fin_amount, v_fin_status;
  END IF;

  -- Setup actor & customer for synthetic cases
  SELECT id INTO v_actor_id FROM auth.users LIMIT 1;
  SELECT id INTO v_customer_id FROM public.customers WHERE deleted_at IS NULL LIMIT 1;

  -- Case 2: Contract signed with 0 deposit (deposit=0, final=10M), later collect 3M into 'Cọc'
  INSERT INTO public.contracts (
    contract_code, customer_id, service_type, status, payment_status,
    total_amount, paid_amount, remaining_amount, discount_amount,
    contract_date, created_by
  ) VALUES (
    'TEST-OVERALLOC-01', v_customer_id, (SELECT service_type FROM public.contracts WHERE deleted_at IS NULL LIMIT 1), 'cho_xu_ly', 'chua_thanh_toan',
    10000000, 0, 10000000, 0,
    CURRENT_DATE, v_actor_id
  ) RETURNING id INTO v_contract_id;

  INSERT INTO public.contract_items (
    contract_id, type, item_name, quantity, unit_price, original_price, discount_amount, total_amount, is_addon
  ) VALUES (
    v_contract_id, 'dich_vu', 'Goi test 10M', 1, 10000000, 10000000, 0, 10000000, false
  );

  PERFORM public.create_default_payment_schedule_v2(v_contract_id, 10000000, 0, NULL, CURRENT_DATE, CURRENT_DATE + 10);

  v_res := public.process_contract_payment_v2(
    v_contract_id, 3000000, 'chuyen_khoan', CURRENT_DATE, 'Cọc', NULL, 'Coc sau khi ky', NULL, false, v_actor_id
  );
  v_pay1_id := (v_res->>'payment_id')::uuid;

  SELECT amount, status INTO v_dep_amount, v_dep_status
  FROM public.payment_plans WHERE contract_id = v_contract_id AND stage_key = 'deposit';
  SELECT amount, status INTO v_fin_amount, v_fin_status
  FROM public.payment_plans WHERE contract_id = v_contract_id AND stage_key = 'final';

  IF v_dep_amount <> 3000000 OR v_dep_status <> 'paid' OR v_fin_amount <> 7000000 OR v_fin_status <> 'pending' THEN
    RAISE EXCEPTION 'Case 2 FAIL: expected dep=3M/paid fin=7M/pending, got dep=%/% fin=%/%', v_dep_amount, v_dep_status, v_fin_amount, v_fin_status;
  END IF;

  SELECT COALESCE(SUM(issue_count), 0) INTO v_issues FROM public.contract_payment_health_checks();
  IF v_issues <> 0 THEN
    RAISE EXCEPTION 'Case 2 FAIL: health check issues = %', v_issues;
  END IF;

  -- Case 3: Collect 2M into 'outside' stage -> keeps outside.amount=0 & final.amount=7M per ADR-020, 0 health issues
  PERFORM public.process_contract_payment_v2(
    v_contract_id, 2000000, 'tien_mat', CURRENT_DATE, 'outside', NULL, 'Thu ngoai dot', NULL, false, v_actor_id
  );

  SELECT amount, status INTO v_fin_amount, v_fin_status
  FROM public.payment_plans WHERE contract_id = v_contract_id AND stage_key = 'final';
  IF v_fin_amount <> 7000000 OR v_fin_status <> 'pending' THEN
    RAISE EXCEPTION 'Case 3 FAIL: expected final=7M/pending after outside 2M, got %/%', v_fin_amount, v_fin_status;
  END IF;

  SELECT COALESCE(SUM(issue_count), 0) INTO v_issues FROM public.contract_payment_health_checks();
  IF v_issues <> 0 THEN
    RAISE EXCEPTION 'Case 3 FAIL: health check issues = %', v_issues;
  END IF;

  -- Case 4: Pay remaining 5M into final, then void first payment -> health checks stay 0
  PERFORM public.process_contract_payment_v2(
    v_contract_id, 5000000, 'chuyen_khoan', CURRENT_DATE, 'Tất toán', NULL, 'Tat toan', NULL, false, v_actor_id
  );
  PERFORM public.void_contract_payment_v2(v_pay1_id, 'Test void after rebalance', v_actor_id);

  SELECT COALESCE(SUM(issue_count), 0) INTO v_issues FROM public.contract_payment_health_checks();
  IF v_issues <> 0 THEN
    RAISE EXCEPTION 'Case 4 FAIL: health check issues after void = %', v_issues;
  END IF;

  -- Case 5: ACL locked to {postgres, service_role}
  SELECT
    has_function_privilege('anon', p.oid, 'EXECUTE'),
    has_function_privilege('authenticated', p.oid, 'EXECUTE'),
    has_function_privilege('service_role', p.oid, 'EXECUTE')
  INTO v_anon_exec, v_auth_exec, v_sr_exec
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'process_contract_payment_v2';

  IF v_anon_exec OR v_auth_exec OR NOT v_sr_exec THEN
    RAISE EXCEPTION 'Case 5 FAIL: ACL mismatch anon=% auth=% sr=%', v_anon_exec, v_auth_exec, v_sr_exec;
  END IF;

  RAISE NOTICE 'ALL 5 SQL CASES PASSED (0 health check issues, ACL locked)';
END $$;

ROLLBACK;
