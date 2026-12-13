-- Kiểm chứng trên clone cho 20261213100000_delivery_missing_date_receivable_sync.sql
BEGIN;

DO $$
DECLARE
  v_debt record;
  v_month record;
  v_aging jsonb;
  v_debt_sum numeric;
  v_aging_sum numeric;
  v_acl_bad int;
  v_old_ev_id uuid;
  v_contract_id uuid;
  v_blocked boolean := false;
BEGIN
  SELECT * INTO v_debt FROM public.finance_debt_stats();
  SELECT * INTO v_month FROM public.finance_month_summary(4, 2026);
  v_aging := public.get_receivable_aging()::jsonb;

  -- 1. overdue == receivable_due (khớp 0đ lệch)
  IF abs(v_debt.overdue - v_month.receivable_due) > 0.01 THEN
    RAISE EXCEPTION 'MISMATCH overdue (%) vs receivable_due (%)', v_debt.overdue, v_month.receivable_due;
  END IF;

  -- 2. Tổng 6 bucket aging của finance_debt_stats == receivable
  v_debt_sum :=
    COALESCE((v_debt.aging->>'not_due')::numeric, 0) +
    COALESCE((v_debt.aging->>'delivered_no_date')::numeric, 0) +
    COALESCE((v_debt.aging->>'days_1_30')::numeric, 0) +
    COALESCE((v_debt.aging->>'days_31_60')::numeric, 0) +
    COALESCE((v_debt.aging->>'days_61_90')::numeric, 0) +
    COALESCE((v_debt.aging->>'over_90')::numeric, 0);
  IF abs(v_debt_sum - v_debt.receivable) > 0.01 THEN
    RAISE EXCEPTION 'MISMATCH debt_stats aging sum (%) vs receivable (%)', v_debt_sum, v_debt.receivable;
  END IF;

  -- 3. delivered_no_date khớp giữa finance_debt_stats và get_receivable_aging
  IF abs(COALESCE((v_debt.aging->>'delivered_no_date')::numeric, 0) - COALESCE((v_aging->'delivered_no_date'->>'total')::numeric, 0)) > 0.01 THEN
    RAISE EXCEPTION 'MISMATCH delivered_no_date between debt_stats and get_receivable_aging';
  END IF;

  -- 4. Tổng các bucket get_receivable_aging == receivable (khi bảng debts rỗng)
  v_aging_sum :=
    COALESCE((v_aging->'not_delivered'->>'total')::numeric, 0) +
    COALESCE((v_aging->'delivered_no_date'->>'total')::numeric, 0) +
    COALESCE((v_aging->'credit_no_due'->>'total')::numeric, 0) +
    COALESCE((v_aging->'credit_not_overdue'->>'total')::numeric, 0) +
    COALESCE((v_aging->'0_30'->>'total')::numeric, 0) +
    COALESCE((v_aging->'31_60'->>'total')::numeric, 0) +
    COALESCE((v_aging->'61_90'->>'total')::numeric, 0) +
    COALESCE((v_aging->'90_plus'->>'total')::numeric, 0);
  IF abs(v_aging_sum - v_debt.receivable) > 0.01 THEN
    RAISE EXCEPTION 'MISMATCH get_receivable_aging sum (%) vs receivable (%)', v_aging_sum, v_debt.receivable;
  END IF;

  -- 5. ACL chỉ service_role (không cấp anon/authenticated)
  SELECT COUNT(*) INTO v_acl_bad
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN ('finance_debt_stats','get_receivable_aging','finance_pending_collections')
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
      OR NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
    );
  IF v_acl_bad > 0 THEN
    RAISE EXCEPTION 'ACL violation on % function(s)', v_acl_bad;
  END IF;

  -- 6. Dòng lịch sử cũ thiếu event_date vẫn sửa được notes
  SELECT ce.id, ce.contract_id INTO v_old_ev_id, v_contract_id
  FROM public.contract_events ce
  WHERE ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh' AND ce.event_date IS NULL
  LIMIT 1;
  IF v_old_ev_id IS NOT NULL THEN
    UPDATE public.contract_events SET notes = COALESCE(notes, '') || ' [test]' WHERE id = v_old_ev_id;
  END IF;

  -- 7. Chặn INSERT mới giao_san_pham + hoan_thanh khi event_date IS NULL
  IF v_contract_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.contract_events (contract_id, event_type, status, event_date)
      VALUES (v_contract_id, 'giao_san_pham', 'hoan_thanh', NULL);
    EXCEPTION WHEN check_violation THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Expected trigger to block INSERT giao_san_pham hoan_thanh without event_date';
    END IF;

    -- 8. Chặn UPDATE xóa event_date khi đang giao_san_pham + hoan_thanh
    v_blocked := false;
    BEGIN
      INSERT INTO public.contract_events (contract_id, event_type, status, event_date)
      VALUES (v_contract_id, 'giao_san_pham', 'chua_lam', NULL)
      RETURNING id INTO v_old_ev_id;
      UPDATE public.contract_events SET status = 'hoan_thanh' WHERE id = v_old_ev_id;
    EXCEPTION WHEN check_violation THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Expected trigger to block UPDATE to hoan_thanh without event_date';
    END IF;
  END IF;

  RAISE NOTICE 'OK: overdue=%, receivable_due=%, delivered_no_date=%, receivable=%',
    v_debt.overdue, v_month.receivable_due, v_debt.aging->>'delivered_no_date', v_debt.receivable;
END $$;

ROLLBACK;
