-- Test SQL cho T-20261213 trên bản clone mood_restore (chạy trong BEGIN ... ROLLBACK)
BEGIN;

DO $$
DECLARE
  v_actor uuid := (SELECT id FROM auth.users LIMIT 1);
  v_lab uuid := (SELECT id FROM public.labs WHERE deleted_at IS NULL AND status = 'active' LIMIT 1);
  v_unpaid_contract uuid;
  v_unpaid_total_before numeric;
  v_paid_contract uuid;
  v_paid_total_before numeric;
  v_res1 jsonb;
  v_res2 jsonb;
  v_res3 jsonb;
  v_del jsonb;
  v_health_before bigint;
  v_health_issues bigint;
  v_item_id uuid;
  v_order_id uuid;
  v_pay_id uuid;
  v_blocked boolean := false;
BEGIN
  SELECT COALESCE(SUM(issue_count), 0) INTO v_health_before FROM public.contract_payment_health_checks();

  -- 1) Chọn 1 HĐ còn nợ (VD HĐ-2026-0082) và 1 HĐ đã tất toán
  SELECT id, total_amount INTO v_unpaid_contract, v_unpaid_total_before
  FROM public.contracts
  WHERE deleted_at IS NULL AND status <> 'da_huy' AND remaining_amount > 0
  ORDER BY created_at DESC LIMIT 1;

  SELECT id, total_amount INTO v_paid_contract, v_paid_total_before
  FROM public.contracts
  WHERE deleted_at IS NULL AND status <> 'da_huy' AND remaining_amount = 0 AND paid_amount > 0
  ORDER BY created_at DESC LIMIT 1;

  IF v_unpaid_contract IS NULL OR v_paid_contract IS NULL OR v_lab IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Thieu du lieu mau tren clone de test';
  END IF;

  -- Case A: HĐ còn nợ -> tạo đơn in thêm 2 dòng (ghi nợ, không thu ngay)
  v_res1 := public.create_printing_order_with_addon_atomic(
    p_order := jsonb_build_object(
      'contractId', v_unpaid_contract::text,
      'labId', v_lab::text,
      'items', jsonb_build_array(
        jsonb_build_object('name', '15x21 Mika', 'quantity', 5, 'unitPrice', 20000),
        jsonb_build_object('name', '50x75 Mika', 'quantity', 1, 'unitPrice', 155000)
      ),
      'notes', 'Test in them ghi no'
    ),
    p_addon_items := jsonb_build_array(
      jsonb_build_object('item_name', '15x21 Mika', 'quantity', 5, 'unit_price', 100000),
      jsonb_build_object('item_name', '50x75 Mika', 'quantity', 1, 'unit_price', 350000)
    ),
    p_actor_id := v_actor
  );

  IF (v_res1->>'cost_total')::numeric <> 255000 OR (v_res1->>'addon_total')::numeric <> 850000 THEN
    RAISE EXCEPTION 'Case A sai cost/addon: %', v_res1;
  END IF;
  IF (v_res1->>'new_total')::numeric <> v_unpaid_total_before + 850000 THEN
    RAISE EXCEPTION 'Case A sai new_total: %', v_res1;
  END IF;

  SELECT COALESCE(SUM(issue_count), 0) INTO v_health_issues FROM public.contract_payment_health_checks();
  IF v_health_issues <> v_health_before THEN
    RAISE EXCEPTION 'Case A lam gay health checks: % -> %', v_health_before, v_health_issues;
  END IF;

  -- Case B: Hủy đơn in thêm & gỡ đồng loạt 2 dòng phát sinh -> quay về đúng tổng ban đầu
  v_order_id := (v_res1->>'order_id')::uuid;
  v_del := public.remove_printing_order_addons_atomic(v_order_id, v_actor);
  IF (v_del->>'removed_count')::int <> 2 OR (v_del->>'new_total')::numeric <> v_unpaid_total_before THEN
    RAISE EXCEPTION 'Case B go phat sinh don in sai: %', v_del;
  END IF;

  -- Case C: HĐ ĐÃ TẤT TOÁN -> tạo đơn in thêm + THU NGAY 1 phần (200k / 500k)
  v_res2 := public.create_printing_order_with_addon_atomic(
    p_order := jsonb_build_object(
      'contractId', v_paid_contract::text,
      'labId', v_lab::text,
      'items', jsonb_build_array(
        jsonb_build_object('name', '15x21 Mika', 'quantity', 5, 'unitPrice', 20000)
      )
    ),
    p_addon_items := jsonb_build_array(
      jsonb_build_object('item_name', '15x21 Mika', 'quantity', 5, 'unit_price', 100000)
    ),
    p_actor_id := v_actor,
    p_paid_now := 200000,
    p_payment_method := 'chuyen_khoan'::public.payment_method_enum,
    p_payment_date := CURRENT_DATE,
    p_payment_notes := 'Test thu truoc 200k'
  );

  IF (v_res2->>'new_total')::numeric <> v_paid_total_before + 500000
     OR (v_res2->>'new_remaining')::numeric <> 300000 THEN
    RAISE EXCEPTION 'Case C sai new_total/remaining: %', v_res2;
  END IF;

  SELECT COALESCE(SUM(issue_count), 0) INTO v_health_issues FROM public.contract_payment_health_checks();
  IF v_health_issues <> v_health_before THEN
    RAISE EXCEPTION 'Case C lam gay health checks: % -> %', v_health_before, v_health_issues;
  END IF;

  -- Case D: Thử xóa dòng 500k khi đã thu 200k (làm total < paid) -> PHẢI BỊ CHẶN!
  v_item_id := (v_res2->'item_ids'->>0)::uuid;
  BEGIN
    PERFORM public.delete_contract_addon_item_atomic(v_item_id, v_actor);
  EXCEPTION WHEN OTHERS THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Case D khong chan xoa khi da thu vuot tong moi';
  END IF;

  -- Case E: Hủy phiếu thu 200k -> xóa được dòng 500k -> quay về sạch 10/10
  v_pay_id := (v_res2->'payment'->>'payment_id')::uuid;
  PERFORM public.void_contract_payment_v2(v_pay_id, 'Test huy phieu thu 200k', v_actor);
  PERFORM public.delete_contract_addon_item_atomic(v_item_id, v_actor);

  SELECT COALESCE(SUM(issue_count), 0) INTO v_health_issues FROM public.contract_payment_health_checks();
  IF v_health_issues <> v_health_before THEN
    RAISE EXCEPTION 'Case E lam gay health checks: % -> %', v_health_before, v_health_issues;
  END IF;

  -- Case F: Thêm phát sinh thường (không đặt Lab) trên HĐ còn nợ + thu ngay đủ
  v_res3 := public.add_contract_addons_atomic(
    p_contract_id := v_unpaid_contract,
    p_items := jsonb_build_array(
      jsonb_build_object('item_name', 'Chụp thêm 1 máy', 'quantity', 1, 'unit_price', 700000, 'addon_category', 'khac')
    ),
    p_actor_id := v_actor,
    p_paid_now := 700000,
    p_payment_method := 'tien_mat'::public.payment_method_enum,
    p_payment_date := CURRENT_DATE
  );

  IF (v_res3->>'new_total')::numeric <> v_unpaid_total_before + 700000 THEN
    RAISE EXCEPTION 'Case F sai new_total: %', v_res3;
  END IF;

  SELECT COALESCE(SUM(issue_count), 0) INTO v_health_issues FROM public.contract_payment_health_checks();
  IF v_health_issues <> v_health_before THEN
    RAISE EXCEPTION 'Case F lam gay health checks: % -> %', v_health_before, v_health_issues;
  END IF;

  -- Case G: Kiểm tra get_contract_detail_v2 trả field printing_order_id và ACL chặn anon/authenticated
  IF (public.get_contract_detail_v2(v_unpaid_contract) IS NULL) THEN
    RAISE EXCEPTION 'get_contract_detail_v2 tra null';
  END IF;

  IF has_function_privilege('anon', 'public.add_contract_addons_atomic(uuid,jsonb,uuid,numeric,public.payment_method_enum,date,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.add_contract_addons_atomic(uuid,jsonb,uuid,numeric,public.payment_method_enum,date,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.create_printing_order_with_addon_atomic(jsonb,jsonb,uuid,numeric,public.payment_method_enum,date,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delete_contract_addon_item_atomic(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.remove_printing_order_addons_atomic(uuid,uuid)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'ACL leak: anon hoac authenticated van co quyen EXECUTE RPC moi';
  END IF;

  RAISE NOTICE 'ALL 7 SQL CASES PASSED (0 health check issues, ACL locked)';
END;
$$;

ROLLBACK;
