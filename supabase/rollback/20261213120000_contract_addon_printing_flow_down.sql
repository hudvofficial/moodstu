-- Rollback cho 20261213120000_contract_addon_printing_flow.sql
-- Lưu ý: PostgreSQL không hỗ trợ DROP VALUE từ ENUM ('in_an' giữ lại vô hại, không mất dữ liệu).
-- Giữ nguyên dữ liệu contract_items (chỉ gỡ hàm mới & cột/index nếu trống hoặc về trạng thái cũ).

DROP FUNCTION IF EXISTS public.remove_printing_order_addons_atomic(uuid, uuid);
DROP FUNCTION IF EXISTS public.delete_contract_addon_item_atomic(uuid, uuid);
DROP FUNCTION IF EXISTS public.create_printing_order_with_addon_atomic(jsonb, jsonb, uuid, numeric, public.payment_method_enum, date, text);
DROP FUNCTION IF EXISTS public.add_contract_addons_atomic(uuid, jsonb, uuid, numeric, public.payment_method_enum, date, text);

DROP INDEX IF EXISTS public.idx_contract_items_printing_order_id;
ALTER TABLE public.contract_items DROP COLUMN IF EXISTS printing_order_id;

-- Khôi phục get_contract_detail_v2 về bản trước migration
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
          'notes', ci.notes,
          'deleted_at', ci.deleted_at
        ))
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
      'id', e.id, 'contract_id', e.contract_id, 'event_type', e.event_type, 'title', e.title,
      'event_date', e.event_date, 'end_date', e.end_date, 'location', e.location, 'status', e.status,
      'notes', e.notes, 'sort_order', e.sort_order, 'deadline', e.deadline, 'start_time', e.start_time,
      'end_time', e.end_time, 'is_manual_date', e.is_manual_date, 'phase', e.phase,
      'sync_to_google', e.sync_to_google, 'google_event_id', e.google_event_id,
      'google_sync_status', e.google_sync_status, 'google_sync_error', e.google_sync_error,
      'google_synced_at', e.google_synced_at, 'deleted_at', e.deleted_at
  ) ORDER BY e.sort_order ASC), '[]'::jsonb) INTO v_events FROM contract_events e WHERE e.contract_id = p_contract_id AND e.deleted_at IS NULL;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', wt.id, 'event_id', wt.event_id, 'contract_id', wt.contract_id, 'work_type', wt.work_type,
      'assigned_to', wt.assigned_to, 'vendor_id', wt.vendor_id, 'status', wt.status, 'deadline', wt.deadline,
      'start_date', wt.start_date, 'start_time', wt.start_time, 'end_time', wt.end_time,
      'completion_date', wt.completion_date, 'cost', wt.cost, 'notes', wt.notes,
      'employees', (SELECT CASE WHEN emp.id IS NOT NULL THEN jsonb_build_object('id', emp.id, 'full_name', emp.full_name, 'avatar_url', emp.avatar_url, 'department', emp.department) ELSE NULL END FROM employees emp WHERE emp.id = wt.assigned_to),
      'vendors', (SELECT CASE WHEN v.id IS NOT NULL THEN jsonb_build_object('id', v.id, 'full_name', v.full_name, 'phone', v.phone) ELSE NULL END FROM vendors v WHERE v.id = wt.vendor_id)
  ) ORDER BY wt.deadline ASC), '[]'::jsonb) INTO v_work_tasks FROM work_tasks wt WHERE wt.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', cl.id, 'event_stage', cl.event_stage, 'category', cl.category, 'item_name', cl.item_name,
      'is_completed', cl.is_completed, 'created_at', cl.created_at, 'updated_at', cl.updated_at
  ) ORDER BY cl.created_at ASC), '[]'::jsonb) INTO v_checklists FROM contract_checklists cl WHERE cl.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id, 'receipt_code', p.receipt_code, 'amount', p.amount, 'payment_method', p.payment_method,
      'payment_date', p.payment_date, 'payment_stage', p.payment_stage, 'notes', p.notes,
      'created_by', p.created_by, 'created_at', p.created_at
  )), '[]'::jsonb) INTO v_payments FROM (SELECT * FROM payments WHERE contract_id = p_contract_id AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 30) p;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', dr.id, 'status', dr.status, 'start_date', dr.start_date, 'end_date', dr.end_date, 'notes', dr.notes,
      'dresses', (SELECT CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('id', d.id, 'name', d.name, 'item_code', d.item_code, 'category', d.category, 'size', d.size, 'color', d.color, 'image_url', d.image_url) ELSE NULL END FROM dresses d WHERE d.id = dr.dress_id)
  ) ORDER BY dr.created_at DESC), '[]'::jsonb) INTO v_reservations FROM dress_reservations dr WHERE dr.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', po.id, 'order_code', po.order_code, 'status', po.status, 'payment_status', po.payment_status,
      'total_amount', po.total_amount, 'items', po.items, 'print_file_url', po.print_file_url,
      'order_date', po.order_date, 'expected_date', po.expected_date, 'received_date', po.received_date, 'notes', po.notes,
      'labs', (SELECT CASE WHEN l.id IS NOT NULL THEN jsonb_build_object('id', l.id, 'name', l.lab_name) ELSE NULL END FROM labs l WHERE l.id = po.lab_id)
  ) ORDER BY po.created_at DESC), '[]'::jsonb) INTO v_print_orders FROM printing_orders po WHERE po.contract_id = p_contract_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', pp.id, 'contract_id', pp.contract_id, 'stage_name', pp.stage_name, 'stage_key', pp.stage_key,
      'sort_order', pp.sort_order, 'amount', pp.amount, 'due_date', pp.due_date, 'status', pp.status,
      'receipt_id', pp.receipt_id, 'created_at', pp.created_at,
      'payment_plan_allocations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ppa.id, 'contract_id', ppa.contract_id, 'payment_plan_id', ppa.payment_plan_id, 'payment_id', ppa.payment_id, 'amount', ppa.amount, 'created_at', ppa.created_at, 'created_by', ppa.created_by)) FROM payment_plan_allocations ppa WHERE ppa.payment_plan_id = pp.id), '[]'::jsonb)
  ) ORDER BY pp.sort_order ASC, pp.created_at ASC), '[]'::jsonb) INTO v_payment_plans FROM payment_plans pp WHERE pp.contract_id = p_contract_id;

  RETURN jsonb_build_object('contract', v_contract, 'events', v_events, 'work_tasks', v_work_tasks, 'checklists', v_checklists, 'payments', v_payments, 'reservations', v_reservations, 'print_orders', v_print_orders, 'payment_plans', v_payment_plans);
END;
$function$;

-- Khôi phục release_dress_reservation_atomic về bản trước migration
CREATE OR REPLACE FUNCTION public.release_dress_reservation_atomic(p_reservation_id uuid, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation public.dress_reservations%ROWTYPE;
BEGIN
  SELECT * INTO v_reservation FROM public.dress_reservations WHERE id = p_reservation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reservation does not exist'; END IF;
  IF v_reservation.status IN ('returned', 'cancelled') THEN RAISE EXCEPTION 'Reservation is already closed'; END IF;
  PERFORM 1 FROM public.dresses WHERE id = v_reservation.dress_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dress does not exist'; END IF;
  UPDATE public.dress_reservations SET status = 'returned', updated_at = now() WHERE id = p_reservation_id;
  IF v_reservation.contract_item_id IS NOT NULL THEN
    UPDATE public.contract_items SET deleted_at = COALESCE(deleted_at, now()), updated_at = now()
    WHERE id = v_reservation.contract_item_id AND COALESCE(is_addon, false) = true;
    IF v_reservation.contract_id IS NOT NULL THEN PERFORM public.recalc_contract_totals(v_reservation.contract_id); END IF;
  END IF;
  PERFORM public.refresh_dress_status_atomic(v_reservation.dress_id, p_user_id);
  RETURN jsonb_build_object('reservation_id', p_reservation_id, 'dress_id', v_reservation.dress_id, 'contract_id', v_reservation.contract_id);
END;
$function$;
