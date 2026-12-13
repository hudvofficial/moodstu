-- Migration: 20261213140000_fix_payment_plan_over_alloc.sql
-- Purpose:
--   Part B: Patch process_contract_payment_v2 so allocating a payment into a stage whose
--           planned amount is smaller than the new allocated sum (e.g. deposit = 0 when
--           signed without deposit, or 'outside') automatically shifts the overflow from
--           remaining open stages (prioritizing 'final', then sort_order DESC), keeping
--           ADR-020 invariants intact (sum(plan.amount) = total, allocated <= amount).
--   Part A: Rebalance existing HD-2026-0074 (deposit 0 -> 5,000,000; final 10,000,000 -> 5,000,000)
--           and resync statuses (idempotent, touches payment_plans only).

CREATE OR REPLACE FUNCTION public.process_contract_payment_v2(
  p_contract_id uuid,
  p_amount numeric,
  p_payment_method payment_method_enum,
  p_payment_date date,
  p_payment_stage text DEFAULT NULL::text,
  p_category_id uuid DEFAULT NULL::uuid,
  p_notes text DEFAULT NULL::text,
  p_payment_plan_id uuid DEFAULT NULL::uuid,
  p_update_total boolean DEFAULT false,
  p_created_by uuid DEFAULT NULL::uuid
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_target_plan public.payment_plans%ROWTYPE;
  v_payment_id uuid;
  v_receipt_code text;
  v_adjustment_item_id uuid;
  v_current_remaining numeric;
  v_total numeric;
  v_paid numeric;
  v_remaining numeric;
  v_payment_status text;
  v_stage_key text := public.payment_stage_key_v2(p_payment_stage);
  v_active_plan_count integer := 0;
  v_payment_stage_label text;
  v_target_allocated numeric := 0;
  v_overflow numeric := 0;
  v_shift numeric := 0;
  v_shifted_total numeric := 0;
  v_donor record;
BEGIN
  IF p_created_by IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: actor_id is required';
  END IF;

  IF p_contract_id IS NULL THEN
    RAISE EXCEPTION 'Contract id is required';
  END IF;

  IF p_payment_date IS NULL THEN
    RAISE EXCEPTION 'Payment date is required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.finance_monthly_closes
    WHERE period = to_char(p_payment_date, 'YYYY-MM')
      AND status = 'locked'
  ) THEN
    RAISE EXCEPTION 'Ky nay da chot so, khong the thay doi du lieu.';
  END IF;

  SELECT *
  INTO v_contract
  FROM public.contracts
  WHERE id = p_contract_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay hop dong';
  END IF;

  IF v_contract.status = 'da_huy' THEN
    RAISE EXCEPTION 'Hop dong da huy, khong the thu tien';
  END IF;

  v_current_remaining := GREATEST(
    0,
    COALESCE(v_contract.remaining_amount, COALESCE(v_contract.total_amount, 0) - COALESCE(v_contract.paid_amount, 0))
  );

  IF COALESCE(p_update_total, false) THEN
    IF v_current_remaining > 0 THEN
      RAISE EXCEPTION 'Chi tao phat sinh tang hop dong khi cong no hien tai da tat toan.';
    END IF;

    IF p_notes IS NULL OR length(btrim(p_notes)) < 5 THEN
      RAISE EXCEPTION 'Ly do phat sinh phai co it nhat 5 ky tu.';
    END IF;
  ELSE
    IF p_amount > v_current_remaining + 0.01 THEN
      RAISE EXCEPTION 'So tien thu vuot qua so tien con lai cua hop dong.';
    END IF;

    SELECT COUNT(*)
    INTO v_active_plan_count
    FROM public.payment_plans
    WHERE contract_id = p_contract_id
      AND COALESCE(status, 'pending') NOT IN ('cancelled', 'paid', 'closed');

    IF v_active_plan_count = 0 THEN
      PERFORM public.create_default_payment_schedule_v2(
        p_contract_id,
        COALESCE(v_contract.total_amount, 0),
        0,
        NULL,
        COALESCE(v_contract.contract_date, CURRENT_DATE),
        v_contract.work_date
      );
    END IF;

    IF p_payment_plan_id IS NOT NULL THEN
      SELECT *
      INTO v_target_plan
      FROM public.payment_plans
      WHERE id = p_payment_plan_id
        AND contract_id = p_contract_id
        AND COALESCE(status, 'pending') NOT IN ('cancelled', 'paid', 'closed')
      ORDER BY sort_order, created_at
      LIMIT 1;
    ELSIF v_stage_key = 'outside' THEN
      SELECT *
      INTO v_target_plan
      FROM public.payment_plans
      WHERE contract_id = p_contract_id
        AND stage_key = 'outside'
        AND COALESCE(status, 'pending') <> 'cancelled'
      ORDER BY sort_order, created_at
      LIMIT 1;

      IF NOT FOUND THEN
        INSERT INTO public.payment_plans (
          contract_id, stage_name, stage_key, amount, due_date, status, sort_order
        )
        VALUES (
          p_contract_id,
          'Thu ngoài đợt',
          'outside',
          0,
          p_payment_date,
          'pending',
          90
        )
        RETURNING * INTO v_target_plan;
      END IF;
    ELSIF v_stage_key IS NOT NULL THEN
      SELECT *
      INTO v_target_plan
      FROM public.payment_plans
      WHERE contract_id = p_contract_id
        AND stage_key = v_stage_key
        AND COALESCE(status, 'pending') NOT IN ('cancelled', 'paid', 'closed')
      ORDER BY sort_order, created_at
      LIMIT 1;
    END IF;

    IF v_target_plan.id IS NULL THEN
      SELECT pp.*
      INTO v_target_plan
      FROM public.payment_plans pp
      LEFT JOIN (
        SELECT ppa.payment_plan_id, SUM(ppa.amount) AS paid_amount
        FROM public.payment_plan_allocations ppa
        JOIN public.payments p ON p.id = ppa.payment_id AND p.deleted_at IS NULL
        WHERE ppa.contract_id = p_contract_id
        GROUP BY ppa.payment_plan_id
      ) s ON s.payment_plan_id = pp.id
      WHERE pp.contract_id = p_contract_id
        AND COALESCE(pp.status, 'pending') NOT IN ('cancelled', 'paid', 'closed')
      ORDER BY
        CASE WHEN COALESCE(s.paid_amount, 0) <= 0 THEN 0 ELSE 1 END,
        pp.sort_order,
        pp.created_at
      LIMIT 1;
    END IF;

    IF v_target_plan.id IS NULL THEN
      RAISE EXCEPTION 'Hop dong chua co stage thanh toan dang mo. Hay repair payment_plans truoc khi thu.';
    END IF;
  END IF;

  v_payment_id := gen_random_uuid();
  v_receipt_code := public.contract_payment_receipt_code(v_payment_id, p_payment_date);

  IF COALESCE(p_update_total, false) THEN
    INSERT INTO public.contract_items (
      contract_id,
      type,
      item_name,
      quantity,
      unit_price,
      original_price,
      discount_amount,
      total_amount,
      is_addon,
      addon_category,
      notes,
      added_by
    )
    VALUES (
      p_contract_id,
      'phat_sinh'::public.item_type_enum,
      left('Phat sinh: ' || btrim(p_notes), 120),
      1,
      p_amount,
      p_amount,
      0,
      p_amount,
      true,
      'khac'::public.addon_category_enum,
      p_notes,
      p_created_by
    )
    RETURNING id INTO v_adjustment_item_id;
  END IF;

  v_payment_stage_label := CASE
    WHEN COALESCE(p_update_total, false)
      THEN public.payment_stage_display_label_v2(COALESCE(NULLIF(p_payment_stage, ''), 'phat_sinh'), 'Phát sinh hợp đồng')
    ELSE public.payment_stage_display_label_v2(
      COALESCE(NULLIF(p_payment_stage, ''), v_target_plan.stage_key, v_target_plan.stage_name),
      v_target_plan.stage_name
    )
  END;

  INSERT INTO public.payments (
    id,
    contract_id,
    customer_id,
    amount,
    payment_method,
    payment_date,
    payment_stage,
    category_id,
    notes,
    receipt_code,
    created_by,
    approved_by,
    is_contract_adjustment,
    contract_adjustment_item_id
  )
  VALUES (
    v_payment_id,
    p_contract_id,
    v_contract.customer_id,
    p_amount,
    p_payment_method,
    p_payment_date,
    v_payment_stage_label,
    p_category_id,
    p_notes,
    v_receipt_code,
    p_created_by,
    p_created_by,
    COALESCE(p_update_total, false),
    v_adjustment_item_id
  );

  IF NOT COALESCE(p_update_total, false) THEN
    INSERT INTO public.payment_plan_allocations (
      contract_id,
      payment_plan_id,
      payment_id,
      amount,
      created_by
    )
    VALUES (
      p_contract_id,
      v_target_plan.id,
      v_payment_id,
      p_amount,
      p_created_by
    );

    -- Rebalance scheduled plan amounts if this allocation exceeds target plan's planned amount
    -- (e.g. deposit = 0 when signed without deposit). Exclude 'outside' per ADR-020 (amount = 0 by design).
    IF COALESCE(v_target_plan.stage_key, '') <> 'outside' THEN
      SELECT COALESCE(SUM(ppa.amount), 0)
      INTO v_target_allocated
      FROM public.payment_plan_allocations ppa
      JOIN public.payments p ON p.id = ppa.payment_id AND p.deleted_at IS NULL
      WHERE ppa.payment_plan_id = v_target_plan.id;

      v_overflow := GREATEST(0, v_target_allocated - COALESCE(v_target_plan.amount, 0));

      IF v_overflow > 0 THEN
        v_shifted_total := 0;

        FOR v_donor IN
          SELECT
            pp.id,
            COALESCE(pp.amount, 0) AS plan_amount,
            COALESCE(SUM(ppa.amount) FILTER (WHERE p.deleted_at IS NULL), 0) AS allocated_amount
          FROM public.payment_plans pp
          LEFT JOIN public.payment_plan_allocations ppa ON ppa.payment_plan_id = pp.id
          LEFT JOIN public.payments p ON p.id = ppa.payment_id
          WHERE pp.contract_id = p_contract_id
            AND pp.id <> v_target_plan.id
            AND COALESCE(pp.stage_key, '') <> 'outside'
            AND COALESCE(pp.status, 'pending') <> 'cancelled'
        GROUP BY pp.id, pp.amount, pp.stage_key, pp.sort_order, pp.created_at
        HAVING COALESCE(pp.amount, 0) > COALESCE(SUM(ppa.amount) FILTER (WHERE p.deleted_at IS NULL), 0)
        ORDER BY
          CASE WHEN pp.stage_key = 'final' THEN 0 ELSE 1 END,
          pp.sort_order DESC,
          pp.created_at DESC
      LOOP
        EXIT WHEN v_overflow <= 0;

        v_shift := LEAST(v_overflow, v_donor.plan_amount - v_donor.allocated_amount);
        IF v_shift > 0 THEN
          UPDATE public.payment_plans
          SET amount = COALESCE(amount, 0) - v_shift
          WHERE id = v_donor.id;

          v_shifted_total := v_shifted_total + v_shift;
          v_overflow := v_overflow - v_shift;
        END IF;
      END LOOP;

        IF v_shifted_total > 0 THEN
          UPDATE public.payment_plans
          SET amount = COALESCE(amount, 0) + v_shifted_total
          WHERE id = v_target_plan.id;
        END IF;
      END IF;
    END IF;

    PERFORM public.sync_payment_plan_statuses_v2(p_contract_id);
  END IF;

  v_total := COALESCE(v_contract.total_amount, 0)
    + CASE WHEN COALESCE(p_update_total, false) THEN p_amount ELSE 0 END;
  v_paid := COALESCE(v_contract.paid_amount, 0) + p_amount;
  v_remaining := GREATEST(0, v_total - v_paid);
  v_payment_status := public.contract_payment_status_v2(v_paid, v_remaining);

  UPDATE public.contracts
  SET total_amount = v_total,
      paid_amount = v_paid,
      remaining_amount = v_remaining,
      payment_status = v_payment_status,
      updated_by = p_created_by,
      updated_at = now()
  WHERE id = p_contract_id;

  RETURN json_build_object(
    'payment_id', v_payment_id,
    'receipt_code', v_receipt_code,
    'adjustment_item_id', v_adjustment_item_id,
    'new_total', v_total,
    'new_paid', v_paid,
    'new_remaining', v_remaining,
    'payment_status', v_payment_status,
    'payment_plan_id', CASE WHEN COALESCE(p_update_total, false) THEN NULL ELSE v_target_plan.id END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.process_contract_payment_v2(uuid, numeric, payment_method_enum, date, text, uuid, text, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_contract_payment_v2(uuid, numeric, payment_method_enum, date, text, uuid, text, uuid, boolean, uuid) TO service_role;

-- Part A: Idempotent cleanup for HD-2026-0074 (deposit 0 -> 5,000,000; final 10,000,000 -> 5,000,000)
DO $$
DECLARE
  v_contract_id uuid;
  v_deposit_id uuid;
  v_final_id uuid;
  v_deposit_allocated numeric;
  v_final_allocated numeric;
BEGIN
  SELECT id INTO v_contract_id
  FROM public.contracts
  WHERE contract_code = 'HĐ-2026-0074'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_contract_id IS NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_deposit_id
  FROM public.payment_plans
  WHERE contract_id = v_contract_id
    AND stage_key = 'deposit'
    AND COALESCE(amount, 0) = 0
  LIMIT 1;

  SELECT id INTO v_final_id
  FROM public.payment_plans
  WHERE contract_id = v_contract_id
    AND stage_key = 'final'
    AND COALESCE(amount, 0) = 10000000
  LIMIT 1;

  IF v_deposit_id IS NULL OR v_final_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(ppa.amount), 0)
  INTO v_deposit_allocated
  FROM public.payment_plan_allocations ppa
  JOIN public.payments p ON p.id = ppa.payment_id AND p.deleted_at IS NULL
  WHERE ppa.payment_plan_id = v_deposit_id;

  SELECT COALESCE(SUM(ppa.amount), 0)
  INTO v_final_allocated
  FROM public.payment_plan_allocations ppa
  JOIN public.payments p ON p.id = ppa.payment_id AND p.deleted_at IS NULL
  WHERE ppa.payment_plan_id = v_final_id;

  IF v_deposit_allocated = 5000000 AND v_final_allocated = 0 THEN
    UPDATE public.payment_plans SET amount = 5000000 WHERE id = v_deposit_id;
    UPDATE public.payment_plans SET amount = 5000000 WHERE id = v_final_id;
    PERFORM public.sync_payment_plan_statuses_v2(v_contract_id);
  END IF;
END $$;
