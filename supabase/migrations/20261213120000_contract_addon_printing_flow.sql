-- T-20261213: Contract addon & printing extra-order end-to-end flow
-- Giữ 10/10 bất biến contract_payment_health_checks() (ADR-014, ADR-016, ADR-020).
-- Rollback: supabase/rollback/20261213120000_contract_addon_printing_flow_down.sql

-- 1. Thêm danh mục phụ thu 'in_an' (an toàn, zero-downtime)
ALTER TYPE public.addon_category_enum ADD VALUE IF NOT EXISTS 'in_an';

-- 2. Liên kết 1-N từ contract_items tới printing_orders (1 đơn in thêm -> N dòng thu khách)
ALTER TABLE public.contract_items
  ADD COLUMN IF NOT EXISTS printing_order_id uuid NULL
  REFERENCES public.printing_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_contract_items_printing_order_id
  ON public.contract_items (printing_order_id)
  WHERE printing_order_id IS NOT NULL AND deleted_at IS NULL;

-- 3. Cập nhật get_contract_detail_v2 để trả thêm printing_order_id và bỏ đơn in đã xóa mềm
CREATE OR REPLACE FUNCTION public.get_contract_detail_v2(p_contract_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_contract jsonb;
  v_events jsonb;
  v_work_tasks jsonb;
  v_checklists jsonb;
  v_payments jsonb;
  v_reservations jsonb;
  v_print_orders jsonb;
  v_payment_plans jsonb;
BEGIN
  SELECT jsonb_build_object(
      'id', c.id,
      'contract_code', c.contract_code,
      'customer_id', c.customer_id,
      'service_type', c.service_type,
      'transaction_type', c.transaction_type,
      'contract_date', c.contract_date,
      'work_date', c.work_date,
      'delivery_date', c.delivery_date,
      'total_amount', c.total_amount,
      'discount_amount', c.discount_amount,
      'paid_amount', c.paid_amount,
      'remaining_amount', c.remaining_amount,
      'status', c.status,
      'payment_status', c.payment_status,
      'description', c.description,
      'notes', c.notes,
      'cancel_reason', c.cancel_reason,
      'updated_at', c.updated_at,
      'created_at', c.created_at,
      'customers', (
        SELECT jsonb_build_object(
          'id', cust.id,
          'customer_code', cust.customer_code,
          'full_name', cust.full_name,
          'phone', cust.phone,
          'alt_phone', cust.alt_phone,
          'email', cust.email,
          'address', cust.address,
          'wedding_date', cust.wedding_date,
          'notes', cust.notes,
          'bride_name', cust.bride_name,
          'groom_name', cust.groom_name,
          'bride_phone', cust.bride_phone,
          'groom_phone', cust.groom_phone,
          'bride_height', cust.bride_height,
          'bride_weight', cust.bride_weight,
          'bride_shoe_size', cust.bride_shoe_size,
          'groom_height', cust.groom_height,
          'groom_weight', cust.groom_weight,
          'groom_shoe_size', cust.groom_shoe_size
        )
        FROM customers cust
        WHERE cust.id = c.customer_id
      ),
      'contract_items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', ci.id,
          'type', ci.type,
          'item_name', ci.item_name,
          'service_id', ci.service_id,
          'export_type', ci.export_type,
          'quantity', ci.quantity,
          'unit_price', ci.unit_price,
          'original_price', ci.original_price,
          'discount_amount', ci.discount_amount,
          'total_amount', ci.total_amount,
          'is_addon', ci.is_addon,
          'addon_category', ci.addon_category,
          'dress_id', ci.dress_id,
          'printing_order_id', ci.printing_order_id,
          'notes', ci.notes,
          'deleted_at', ci.deleted_at
        ) ORDER BY COALESCE(ci.is_addon, false) ASC, ci.created_at ASC)
        FROM contract_items ci
        WHERE ci.contract_id = c.id AND ci.deleted_at IS NULL
      ), '[]'::jsonb)
  ) INTO v_contract
  FROM contracts c
  WHERE c.id = p_contract_id AND c.deleted_at IS NULL;

  IF v_contract IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', e.id,
      'contract_id', e.contract_id,
      'event_type', e.event_type,
      'title', e.title,
      'event_date', e.event_date,
      'end_date', e.end_date,
      'location', e.location,
      'status', e.status,
      'notes', e.notes,
      'sort_order', e.sort_order,
      'deadline', e.deadline,
      'start_time', e.start_time,
      'end_time', e.end_time,
      'is_manual_date', e.is_manual_date,
      'phase', e.phase,
      'sync_to_google', e.sync_to_google,
      'google_event_id', e.google_event_id,
      'google_sync_status', e.google_sync_status,
      'google_sync_error', e.google_sync_error,
      'google_synced_at', e.google_synced_at,
      'deleted_at', e.deleted_at
  ) ORDER BY e.sort_order ASC), '[]'::jsonb)
  INTO v_events
  FROM contract_events e
  WHERE e.contract_id = p_contract_id AND e.deleted_at IS NULL;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', wt.id,
      'event_id', wt.event_id,
      'contract_id', wt.contract_id,
      'work_type', wt.work_type,
      'assigned_to', wt.assigned_to,
      'vendor_id', wt.vendor_id,
      'status', wt.status,
      'deadline', wt.deadline,
      'start_date', wt.start_date,
      'start_time', wt.start_time,
      'end_time', wt.end_time,
      'completion_date', wt.completion_date,
      'cost', wt.cost,
      'notes', wt.notes,
      'employees', (
        SELECT CASE WHEN emp.id IS NOT NULL THEN
          jsonb_build_object(
            'id', emp.id,
            'full_name', emp.full_name,
            'avatar_url', emp.avatar_url,
            'department', emp.department
          )
        ELSE NULL END
        FROM employees emp
        WHERE emp.id = wt.assigned_to
      ),
      'vendors', (
        SELECT CASE WHEN v.id IS NOT NULL THEN
          jsonb_build_object(
            'id', v.id,
            'full_name', v.full_name,
            'phone', v.phone
          )
        ELSE NULL END
        FROM vendors v
        WHERE v.id = wt.vendor_id
      )
  ) ORDER BY wt.deadline ASC), '[]'::jsonb)
  INTO v_work_tasks
  FROM work_tasks wt
  WHERE wt.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', cl.id,
      'event_stage', cl.event_stage,
      'category', cl.category,
      'item_name', cl.item_name,
      'is_completed', cl.is_completed,
      'created_at', cl.created_at,
      'updated_at', cl.updated_at
  ) ORDER BY cl.created_at ASC), '[]'::jsonb)
  INTO v_checklists
  FROM contract_checklists cl
  WHERE cl.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'receipt_code', p.receipt_code,
      'amount', p.amount,
      'payment_method', p.payment_method,
      'payment_date', p.payment_date,
      'payment_stage', p.payment_stage,
      'notes', p.notes,
      'created_by', p.created_by,
      'created_at', p.created_at
  )), '[]'::jsonb)
  INTO v_payments
  FROM (
      SELECT * FROM payments
      WHERE contract_id = p_contract_id AND deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT 30
  ) p;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', dr.id,
      'status', dr.status,
      'start_date', dr.start_date,
      'end_date', dr.end_date,
      'notes', dr.notes,
      'dresses', (
        SELECT CASE WHEN d.id IS NOT NULL THEN
          jsonb_build_object(
            'id', d.id,
            'name', d.name,
            'item_code', d.item_code,
            'category', d.category,
            'size', d.size,
            'color', d.color,
            'image_url', d.image_url
          )
        ELSE NULL END
        FROM dresses d
        WHERE d.id = dr.dress_id
      )
  ) ORDER BY dr.created_at DESC), '[]'::jsonb)
  INTO v_reservations
  FROM dress_reservations dr
  WHERE dr.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', po.id,
      'order_code', po.order_code,
      'status', po.status,
      'payment_status', po.payment_status,
      'total_amount', po.total_amount,
      'items', po.items,
      'print_file_url', po.print_file_url,
      'order_date', po.order_date,
      'expected_date', po.expected_date,
      'received_date', po.received_date,
      'notes', po.notes,
      'labs', (
        SELECT CASE WHEN l.id IS NOT NULL THEN
          jsonb_build_object(
            'id', l.id,
            'name', l.lab_name
          )
        ELSE NULL END
        FROM labs l
        WHERE l.id = po.lab_id
      )
  ) ORDER BY po.created_at DESC), '[]'::jsonb)
  INTO v_print_orders
  FROM printing_orders po
  WHERE po.contract_id = p_contract_id
    AND po.deleted_at IS NULL;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', pp.id,
      'contract_id', pp.contract_id,
      'stage_name', pp.stage_name,
      'stage_key', pp.stage_key,
      'sort_order', pp.sort_order,
      'amount', pp.amount,
      'due_date', pp.due_date,
      'status', pp.status,
      'receipt_id', pp.receipt_id,
      'created_at', pp.created_at,
      'payment_plan_allocations', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', ppa.id,
          'contract_id', ppa.contract_id,
          'payment_plan_id', ppa.payment_plan_id,
          'payment_id', ppa.payment_id,
          'amount', ppa.amount,
          'created_at', ppa.created_at,
          'created_by', ppa.created_by
        ))
        FROM payment_plan_allocations ppa
        WHERE ppa.payment_plan_id = pp.id
      ), '[]'::jsonb)
  ) ORDER BY pp.sort_order ASC, pp.created_at ASC), '[]'::jsonb)
  INTO v_payment_plans
  FROM payment_plans pp
  WHERE pp.contract_id = p_contract_id;

  RETURN jsonb_build_object(
      'contract', v_contract,
      'events', v_events,
      'work_tasks', v_work_tasks,
      'checklists', v_checklists,
      'payments', v_payments,
      'reservations', v_reservations,
      'print_orders', v_print_orders,
      'payment_plans', v_payment_plans
  );
END;
$function$;

-- 4. RPC nguyên tử thêm 1..N dòng phát sinh vào HĐ (hoạt động cả khi còn nợ lẫn đã tất toán)
--    + tùy chọn thu ngay một phần hoặc toàn bộ lô phát sinh.
CREATE OR REPLACE FUNCTION public.add_contract_addons_atomic(
  p_contract_id uuid,
  p_items jsonb,
  p_actor_id uuid,
  p_paid_now numeric DEFAULT 0,
  p_payment_method public.payment_method_enum DEFAULT NULL,
  p_payment_date date DEFAULT NULL,
  p_payment_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_item jsonb;
  v_item_name text;
  v_qty integer;
  v_unit_price numeric;
  v_discount numeric;
  v_line_total numeric;
  v_category_text text;
  v_printing_order_id uuid;
  v_notes text;
  v_inserted_id uuid;
  v_item_ids uuid[] := ARRAY[]::uuid[];
  v_addon_total numeric := 0;
  v_payment_result json := NULL;
  v_after public.contracts%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: actor_id is required';
  END IF;

  IF p_contract_id IS NULL THEN
    RAISE EXCEPTION 'Contract id is required';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Can it nhat 1 muc phat sinh';
  END IF;

  IF COALESCE(p_paid_now, 0) < 0 THEN
    RAISE EXCEPTION 'So tien thu ngay khong duoc am';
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
    RAISE EXCEPTION 'Hop dong da huy, khong the them phat sinh';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_name := btrim(COALESCE(v_item->>'item_name', v_item->>'name', ''));
    IF length(v_item_name) = 0 THEN
      RAISE EXCEPTION 'Ten muc phat sinh la bat buoc';
    END IF;

    v_qty := COALESCE(NULLIF(v_item->>'quantity', '')::integer, 1);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'So luong phat sinh phai lon hon 0';
    END IF;

    v_unit_price := COALESCE(NULLIF(v_item->>'unit_price', '')::numeric, 0);
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Don gia phat sinh khong duoc am';
    END IF;

    v_discount := COALESCE(NULLIF(v_item->>'discount_amount', '')::numeric, 0);
    IF v_discount < 0 THEN
      RAISE EXCEPTION 'Giam gia khong duoc am';
    END IF;

    v_line_total := GREATEST(0, (v_qty * v_unit_price) - v_discount);
    IF v_line_total <= 0 THEN
      RAISE EXCEPTION 'Thanh tien muc phat sinh phai lon hon 0';
    END IF;

    v_category_text := COALESCE(NULLIF(btrim(v_item->>'addon_category'), ''), 'khac');
    v_printing_order_id := NULLIF(btrim(COALESCE(v_item->>'printing_order_id', '')), '')::uuid;
    v_notes := NULLIF(btrim(COALESCE(v_item->>'notes', '')), '');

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
      printing_order_id,
      notes,
      added_by
    )
    VALUES (
      p_contract_id,
      'phat_sinh'::public.item_type_enum,
      left(v_item_name, 200),
      v_qty,
      v_unit_price,
      v_unit_price,
      v_discount,
      v_line_total,
      true,
      v_category_text::public.addon_category_enum,
      v_printing_order_id,
      v_notes,
      p_actor_id
    )
    RETURNING id INTO v_inserted_id;

    v_item_ids := array_append(v_item_ids, v_inserted_id);
    v_addon_total := v_addon_total + v_line_total;
  END LOOP;

  -- Cập nhật contracts.total_amount / remaining_amount và kích hoạt trg_contract_total_resync_plans_v2
  PERFORM public.recalc_contract_totals(p_contract_id);

  IF COALESCE(p_paid_now, 0) > 0 THEN
    IF p_paid_now > v_addon_total + 0.01 THEN
      RAISE EXCEPTION 'So tien thu ngay vuot qua tong phat sinh vua them';
    END IF;

    IF p_payment_method IS NULL THEN
      RAISE EXCEPTION 'Vui long chon phuong thuc thanh toan';
    END IF;

    IF p_payment_date IS NULL THEN
      RAISE EXCEPTION 'Vui long chon ngay thu tien';
    END IF;

    -- Thu thường (p_update_total = false) phân bổ vào payment_plans (đợt final vừa được mở rộng):
    -- tự kiểm khóa sổ, tự tạo receipt_code, giữ 10/10 contract_payment_health_checks().
    v_payment_result := public.process_contract_payment_v2(
      p_contract_id := p_contract_id,
      p_amount := p_paid_now,
      p_payment_method := p_payment_method,
      p_payment_date := p_payment_date,
      p_payment_stage := 'final',
      p_category_id := NULL,
      p_notes := COALESCE(NULLIF(btrim(p_payment_notes), ''), 'Thu tiền phát sinh hợp đồng'),
      p_payment_plan_id := NULL,
      p_update_total := false,
      p_created_by := p_actor_id
    );
  END IF;

  SELECT *
  INTO v_after
  FROM public.contracts
  WHERE id = p_contract_id;

  RETURN jsonb_build_object(
    'contract_id', p_contract_id,
    'item_ids', to_jsonb(v_item_ids),
    'addon_total', v_addon_total,
    'payment', CASE WHEN v_payment_result IS NOT NULL THEN v_payment_result::jsonb ELSE NULL END,
    'new_total', v_after.total_amount,
    'new_paid', v_after.paid_amount,
    'new_remaining', v_after.remaining_amount,
    'payment_status', v_after.payment_status
  );
END;
$function$;

-- 5. RPC nguyên tử tạo Đơn in Lab + Phát sinh thu khách (+ tùy chọn thu ngay) trong 1 giao dịch
CREATE OR REPLACE FUNCTION public.create_printing_order_with_addon_atomic(
  p_order jsonb,
  p_addon_items jsonb,
  p_actor_id uuid,
  p_paid_now numeric DEFAULT 0,
  p_payment_method public.payment_method_enum DEFAULT NULL,
  p_payment_date date DEFAULT NULL,
  p_payment_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order_result jsonb;
  v_order_id uuid;
  v_order_code text;
  v_contract_id uuid;
  v_enriched_items jsonb;
  v_addon_result jsonb;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: actor_id is required';
  END IF;

  IF p_addon_items IS NULL OR jsonb_typeof(p_addon_items) <> 'array' OR jsonb_array_length(p_addon_items) = 0 THEN
    RAISE EXCEPTION 'Can it nhat 1 muc in them thu khach';
  END IF;

  -- Bước 1: Tạo đơn in giá vốn Lab (tự kiểm contract_id & lab_id hợp lệ)
  v_order_result := public.create_printing_order_atomic(p_order, p_actor_id);
  v_order_id := (v_order_result->>'order_id')::uuid;
  v_order_code := v_order_result->>'order_code';
  v_contract_id := (v_order_result->>'contract_id')::uuid;

  -- Bước 2: Gắn printing_order_id + addon_category = 'in_an' cho mọi dòng phát sinh
  SELECT COALESCE(jsonb_agg(
    elem || jsonb_build_object(
      'addon_category', 'in_an',
      'printing_order_id', v_order_id::text,
      'notes', COALESCE(NULLIF(btrim(elem->>'notes'), ''), 'Đơn in thêm ' || v_order_code)
    )
  ), '[]'::jsonb)
  INTO v_enriched_items
  FROM jsonb_array_elements(p_addon_items) elem;

  -- Bước 3: Cộng hạng mục phát sinh + cập nhật tổng HĐ/kế hoạch + (tùy chọn) thu ngay
  v_addon_result := public.add_contract_addons_atomic(
    p_contract_id := v_contract_id,
    p_items := v_enriched_items,
    p_actor_id := p_actor_id,
    p_paid_now := p_paid_now,
    p_payment_method := p_payment_method,
    p_payment_date := p_payment_date,
    p_payment_notes := COALESCE(NULLIF(btrim(p_payment_notes), ''), 'Thu tiền in thêm (' || v_order_code || ')')
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'contract_id', v_contract_id,
    'cost_total', (v_order_result->>'total_amount')::numeric,
    'addon_total', (v_addon_result->>'addon_total')::numeric,
    'item_ids', v_addon_result->'item_ids',
    'payment', v_addon_result->'payment',
    'new_total', (v_addon_result->>'new_total')::numeric,
    'new_paid', (v_addon_result->>'new_paid')::numeric,
    'new_remaining', (v_addon_result->>'new_remaining')::numeric,
    'payment_status', v_addon_result->>'payment_status'
  );
END;
$function$;

-- 6. RPC xóa mềm 1 dòng phát sinh an toàn (chặn overpaid & plan_allocation_exceeds_amount)
CREATE OR REPLACE FUNCTION public.delete_contract_addon_item_atomic(
  p_item_id uuid,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_item public.contract_items%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
  v_new_items_sum numeric;
  v_new_total numeric;
  v_final_id uuid;
  v_final_allocated numeric := 0;
  v_other_plans numeric := 0;
  v_adjustments numeric := 0;
  v_new_final numeric := 0;
  v_after public.contracts%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: actor_id is required';
  END IF;

  IF p_item_id IS NULL THEN
    RAISE EXCEPTION 'Item id is required';
  END IF;

  SELECT *
  INTO v_item
  FROM public.contract_items
  WHERE id = p_item_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay muc phat sinh';
  END IF;

  IF NOT COALESCE(v_item.is_addon, false) THEN
    RAISE EXCEPTION 'Chi duoc xoa nhanh muc phat sinh';
  END IF;

  SELECT *
  INTO v_contract
  FROM public.contracts
  WHERE id = v_item.contract_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay hop dong';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payments p
    WHERE p.contract_adjustment_item_id = p_item_id
      AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Muc phat sinh dang gan phieu thu dieu chinh. Hay huy phieu thu do truoc.';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0)
  INTO v_new_items_sum
  FROM public.contract_items
  WHERE contract_id = v_contract.id
    AND deleted_at IS NULL
    AND id <> p_item_id;

  v_new_total := GREATEST(0, v_new_items_sum - COALESCE(v_contract.discount_amount, 0));

  IF v_new_total + 0.01 < COALESCE(v_contract.paid_amount, 0) THEN
    RAISE EXCEPTION 'Khong the xoa phat sinh vi hop dong da thu (%) vuot tong moi (%). Hay huy phieu thu lien quan truoc.',
      COALESCE(v_contract.paid_amount, 0), v_new_total;
  END IF;

  -- Kiểm tra bất biến ADR-020: đợt Tất toán sau khi giảm không được nhỏ hơn số tiền đã phân bổ vào nó
  SELECT id
  INTO v_final_id
  FROM public.payment_plans
  WHERE contract_id = v_contract.id
    AND stage_key = 'final'
    AND COALESCE(status, 'pending') <> 'cancelled'
  ORDER BY sort_order, created_at
  LIMIT 1;

  IF v_final_id IS NOT NULL THEN
    SELECT COALESCE(SUM(amount), 0)
    INTO v_other_plans
    FROM public.payment_plans
    WHERE contract_id = v_contract.id
      AND id <> v_final_id
      AND COALESCE(status, 'pending') <> 'cancelled'
      AND COALESCE(stage_key, '') <> 'outside';

    SELECT COALESCE(SUM(amount), 0)
    INTO v_adjustments
    FROM public.payments
    WHERE contract_id = v_contract.id
      AND deleted_at IS NULL
      AND COALESCE(is_contract_adjustment, false);

    SELECT COALESCE(SUM(ppa.amount), 0)
    INTO v_final_allocated
    FROM public.payment_plan_allocations ppa
    JOIN public.payments pay ON pay.id = ppa.payment_id AND pay.deleted_at IS NULL
    WHERE ppa.payment_plan_id = v_final_id;

    v_new_final := GREATEST(0, v_new_total - v_other_plans - v_adjustments);
    IF v_final_allocated > v_new_final + 0.01 THEN
      RAISE EXCEPTION 'Khong the xoa phat sinh vi dot Tat toan da phan bo (%) vuot muc moi (%). Hay huy phieu thu lien quan truoc.',
        v_final_allocated, v_new_final;
    END IF;
  END IF;

  UPDATE public.contract_items
  SET deleted_at = now(),
      updated_at = now()
  WHERE id = p_item_id;

  PERFORM public.recalc_contract_totals(v_contract.id);

  SELECT *
  INTO v_after
  FROM public.contracts
  WHERE id = v_contract.id;

  RETURN jsonb_build_object(
    'item_id', p_item_id,
    'contract_id', v_contract.id,
    'printing_order_id', v_item.printing_order_id,
    'removed_amount', v_item.total_amount,
    'new_total', v_after.total_amount,
    'new_paid', v_after.paid_amount,
    'new_remaining', v_after.remaining_amount,
    'payment_status', v_after.payment_status
  );
END;
$function$;

-- 7. RPC gỡ đồng loạt phát sinh gắn với 1 đơn in khi Admin chủ động chọn lúc hủy đơn
CREATE OR REPLACE FUNCTION public.remove_printing_order_addons_atomic(
  p_printing_order_id uuid,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order public.printing_orders%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
  v_removed_count integer := 0;
  v_removed_amount numeric := 0;
  v_new_items_sum numeric;
  v_new_total numeric;
  v_final_id uuid;
  v_final_allocated numeric := 0;
  v_other_plans numeric := 0;
  v_adjustments numeric := 0;
  v_new_final numeric := 0;
  v_after public.contracts%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: actor_id is required';
  END IF;

  SELECT *
  INTO v_order
  FROM public.printing_orders
  WHERE id = p_printing_order_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay don in';
  END IF;

  IF v_order.contract_id IS NULL THEN
    RETURN jsonb_build_object('removed_count', 0, 'removed_amount', 0);
  END IF;

  SELECT *
  INTO v_contract
  FROM public.contracts
  WHERE id = v_order.contract_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay hop dong';
  END IF;

  SELECT COUNT(*), COALESCE(SUM(total_amount), 0)
  INTO v_removed_count, v_removed_amount
  FROM public.contract_items
  WHERE contract_id = v_contract.id
    AND printing_order_id = p_printing_order_id
    AND COALESCE(is_addon, false) = true
    AND deleted_at IS NULL;

  IF v_removed_count = 0 THEN
    RETURN jsonb_build_object(
      'contract_id', v_contract.id,
      'removed_count', 0,
      'removed_amount', 0,
      'new_total', v_contract.total_amount,
      'new_paid', v_contract.paid_amount,
      'new_remaining', v_contract.remaining_amount
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payments p
    JOIN public.contract_items ci ON ci.id = p.contract_adjustment_item_id
    WHERE ci.printing_order_id = p_printing_order_id
      AND ci.deleted_at IS NULL
      AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Don in dang gan phieu thu dieu chinh. Hay huy phieu thu do truoc.';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0)
  INTO v_new_items_sum
  FROM public.contract_items
  WHERE contract_id = v_contract.id
    AND deleted_at IS NULL
    AND NOT (printing_order_id = p_printing_order_id AND COALESCE(is_addon, false) = true);

  v_new_total := GREATEST(0, v_new_items_sum - COALESCE(v_contract.discount_amount, 0));

  IF v_new_total + 0.01 < COALESCE(v_contract.paid_amount, 0) THEN
    RAISE EXCEPTION 'Khong the go phat sinh don in vi hop dong da thu (%) vuot tong moi (%). Hay huy phieu thu truoc.',
      COALESCE(v_contract.paid_amount, 0), v_new_total;
  END IF;

  SELECT id
  INTO v_final_id
  FROM public.payment_plans
  WHERE contract_id = v_contract.id
    AND stage_key = 'final'
    AND COALESCE(status, 'pending') <> 'cancelled'
  ORDER BY sort_order, created_at
  LIMIT 1;

  IF v_final_id IS NOT NULL THEN
    SELECT COALESCE(SUM(amount), 0)
    INTO v_other_plans
    FROM public.payment_plans
    WHERE contract_id = v_contract.id
      AND id <> v_final_id
      AND COALESCE(status, 'pending') <> 'cancelled'
      AND COALESCE(stage_key, '') <> 'outside';

    SELECT COALESCE(SUM(amount), 0)
    INTO v_adjustments
    FROM public.payments
    WHERE contract_id = v_contract.id
      AND deleted_at IS NULL
      AND COALESCE(is_contract_adjustment, false);

    SELECT COALESCE(SUM(ppa.amount), 0)
    INTO v_final_allocated
    FROM public.payment_plan_allocations ppa
    JOIN public.payments pay ON pay.id = ppa.payment_id AND pay.deleted_at IS NULL
    WHERE ppa.payment_plan_id = v_final_id;

    v_new_final := GREATEST(0, v_new_total - v_other_plans - v_adjustments);
    IF v_final_allocated > v_new_final + 0.01 THEN
      RAISE EXCEPTION 'Khong the go phat sinh don in vi dot Tat toan da phan bo (%) vuot muc moi (%). Hay huy phieu thu truoc.',
        v_final_allocated, v_new_final;
    END IF;
  END IF;

  UPDATE public.contract_items
  SET deleted_at = now(),
      updated_at = now()
  WHERE contract_id = v_contract.id
    AND printing_order_id = p_printing_order_id
    AND COALESCE(is_addon, false) = true
    AND deleted_at IS NULL;

  PERFORM public.recalc_contract_totals(v_contract.id);

  SELECT *
  INTO v_after
  FROM public.contracts
  WHERE id = v_contract.id;

  RETURN jsonb_build_object(
    'contract_id', v_contract.id,
    'printing_order_id', p_printing_order_id,
    'removed_count', v_removed_count,
    'removed_amount', v_removed_amount,
    'new_total', v_after.total_amount,
    'new_paid', v_after.paid_amount,
    'new_remaining', v_after.remaining_amount,
    'payment_status', v_after.payment_status
  );
END;
$function$;

-- 8. Vá bug release_dress_reservation_atomic: khách mặc xong trả váy ('returned') KHÔNG xóa tiền phát sinh thuê váy
CREATE OR REPLACE FUNCTION public.release_dress_reservation_atomic(
  p_reservation_id uuid,
  p_user_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation public.dress_reservations%ROWTYPE;
BEGIN
  SELECT *
  INTO v_reservation
  FROM public.dress_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation does not exist';
  END IF;

  IF v_reservation.status IN ('returned', 'cancelled') THEN
    RAISE EXCEPTION 'Reservation is already closed';
  END IF;

  PERFORM 1 FROM public.dresses WHERE id = v_reservation.dress_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dress does not exist';
  END IF;

  UPDATE public.dress_reservations
  SET status = 'returned',
      updated_at = now()
  WHERE id = p_reservation_id;

  PERFORM public.refresh_dress_status_atomic(v_reservation.dress_id, p_user_id);

  RETURN jsonb_build_object(
    'reservation_id', p_reservation_id,
    'dress_id', v_reservation.dress_id,
    'contract_id', v_reservation.contract_id
  );
END;
$function$;

-- 9. Khóa ACL các RPC mới: chỉ postgres & service_role (chặn anon & authenticated gọi trực tiếp)
REVOKE ALL ON FUNCTION public.add_contract_addons_atomic(uuid, jsonb, uuid, numeric, public.payment_method_enum, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_contract_addons_atomic(uuid, jsonb, uuid, numeric, public.payment_method_enum, date, text) TO service_role;

REVOKE ALL ON FUNCTION public.create_printing_order_with_addon_atomic(jsonb, jsonb, uuid, numeric, public.payment_method_enum, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_printing_order_with_addon_atomic(jsonb, jsonb, uuid, numeric, public.payment_method_enum, date, text) TO service_role;

REVOKE ALL ON FUNCTION public.delete_contract_addon_item_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_contract_addon_item_atomic(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.remove_printing_order_addons_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_printing_order_addons_atomic(uuid, uuid) TO service_role;
