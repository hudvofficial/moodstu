-- Bán ghi nợ: đơn là nguồn doanh thu, phiếu thu là tiền thực nhận.
CREATE TABLE public.inventory_credit_sales (
  id uuid PRIMARY KEY,
  code bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  customer_name text NOT NULL,
  customer_phone text,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id),
  item_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  price bigint NOT NULL CHECK (price > 0 AND price <= 1000000000000),
  cost numeric NOT NULL CHECK (cost >= 0),
  sold_on date NOT NULL,
  due_on date CHECK (due_on >= sold_on),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES auth.users(id)
);

CREATE INDEX inventory_credit_sales_customer_idx ON public.inventory_credit_sales(customer_id, sold_on);

CREATE TABLE public.inventory_credit_allocations (
  sale_id uuid NOT NULL REFERENCES public.inventory_credit_sales(id),
  receipt_id uuid NOT NULL REFERENCES public.receipts(id),
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (sale_id, receipt_id)
);
CREATE INDEX inventory_credit_allocations_receipt_idx ON public.inventory_credit_allocations(receipt_id);

CREATE TABLE public.inventory_credit_adjustments (
  id uuid PRIMARY KEY,
  sale_id uuid NOT NULL REFERENCES public.inventory_credit_sales(id),
  posted_on date NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  returned integer NOT NULL CHECK (returned >= 0),
  restocked integer NOT NULL CHECK (restocked BETWEEN 0 AND returned),
  reason text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inventory_credit_adjustments_sale_idx ON public.inventory_credit_adjustments(sale_id, posted_on);

-- Khóa retry và dấu vết giao dịch; cùng commit với chứng từ.
CREATE TABLE public.inventory_credit_commands (
  id uuid PRIMARY KEY,
  actor uuid NOT NULL REFERENCES auth.users(id),
  request jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.inventory_credit_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_credit_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_credit_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_credit_commands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inventory_credit_sales, public.inventory_credit_allocations, public.inventory_credit_adjustments, public.inventory_credit_commands FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.inventory_credit_sales TO service_role;
GRANT SELECT, INSERT ON public.inventory_credit_allocations, public.inventory_credit_adjustments, public.inventory_credit_commands TO service_role;
GRANT USAGE ON SEQUENCE public.inventory_credit_sales_code_seq TO service_role;

-- Một nguồn số dư, dùng được cả theo ngày chốt. Hủy nhầm phiếu kỳ mở là bỏ bút toán gốc.
CREATE FUNCTION public.inventory_credit_balances(p_as_of date)
RETURNS TABLE(sale_id uuid, net_sale numeric, collected numeric, refunded numeric, remaining numeric, to_refund numeric, returned bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT s.id, n.net, p.paid, f.refunded,
         GREATEST(n.net - p.paid + f.refunded, 0), GREATEST(p.paid - f.refunded - n.net, 0), a.returned
  FROM public.inventory_credit_sales s
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(x.amount), 0) AS deducted, COALESCE(sum(x.returned), 0) AS returned
    FROM public.inventory_credit_adjustments x WHERE x.sale_id = s.id AND x.posted_on <= p_as_of
  ) a
  CROSS JOIN LATERAL (SELECT s.quantity::numeric * s.price - a.deducted AS net) n
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(x.amount), 0) AS paid FROM public.inventory_credit_allocations x
    JOIN public.receipts r ON r.id = x.receipt_id
    WHERE x.sale_id = s.id AND r.deleted_at IS NULL AND r.receipt_date <= p_as_of
  ) p
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(e.amount), 0) AS refunded FROM public.expenses e
    WHERE e.legacy_source = 'inventory_credit_refund' AND e.legacy_source_id = s.id
      AND e.deleted_at IS NULL AND e.expense_date <= p_as_of
  ) f
  WHERE s.sold_on <= p_as_of;
$$;

CREATE INDEX inventory_credit_refund_idx ON public.expenses(legacy_source_id, expense_date)
  WHERE legacy_source = 'inventory_credit_refund' AND deleted_at IS NULL;

-- Không cho đường ghi cũ giả mạo loại chứng từ mới hoặc sửa chứng từ đã liên kết.
CREATE FUNCTION public.guard_inventory_credit_documents() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_key text := TG_ARGV[0]; v_type text := TG_ARGV[1];
BEGIN
  IF ((to_jsonb(OLD)->>v_key) = v_type OR (to_jsonb(NEW)->>v_key) = v_type)
     AND NOT (current_user IN ('service_role', 'postgres') AND (
       (TG_OP = 'INSERT' AND current_setting('mood.credit_insert', true) IS NOT DISTINCT FROM v_type) OR
       (TG_TABLE_NAME = 'receipts' AND TG_OP = 'UPDATE' AND current_setting('mood.credit_void', true) IS NOT DISTINCT FROM (to_jsonb(OLD)->>'id'))
     )) THEN RAISE EXCEPTION 'Thực hiện thao tác này tại Công nợ bán thiệp'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_inventory_credit_receipt BEFORE INSERT OR UPDATE OR DELETE ON public.receipts FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_credit_documents('receipt_type', 'inventory_credit_collection');
CREATE TRIGGER guard_inventory_credit_expense BEFORE INSERT OR UPDATE OR DELETE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_credit_documents('legacy_source', 'inventory_credit_refund');
CREATE TRIGGER guard_inventory_credit_stock BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_credit_documents('source_type', 'inventory_credit_sale');
CREATE TRIGGER guard_inventory_credit_stock_return BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_credit_documents('source_type', 'inventory_credit_return');

CREATE FUNCTION public.inventory_credit_write(p_id uuid, p_actor uuid, p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, extensions AS $$
DECLARE
  v_kind text := p_request->>'kind';
  v_today date := public.vn_date(now());
  v_date date := (p_request->>'date')::date;
  v_due date := (p_request->>'due')::date;
  v_reason text := NULLIF(trim(p_request->>'reason'), '');
  v_method text := p_request->>'method';
  v_amount bigint := COALESCE((p_request->>'amount')::bigint, 0);
  v_qty integer := COALESCE((p_request->>'quantity')::integer, 0);
  v_restock integer := COALESCE((p_request->>'restock')::integer, 0);
  v_price bigint := (p_request->>'price')::bigint;
  v_result jsonb;
  v_prior public.inventory_credit_commands%ROWTYPE;
  v_sale public.inventory_credit_sales%ROWTYPE;
  v_balance record;
  v_customer public.customers%ROWTYPE;
  v_item public.inventory_items%ROWTYPE;
  v_receipt public.receipts%ROWTYPE;
  v_alloc record;
  v_allocations jsonb := p_request->'allocations';
  v_receipt_id uuid;
  v_locked integer;
BEGIN
  IF p_id IS NULL OR v_kind IS NULL OR v_kind NOT IN ('sale', 'collect', 'reschedule', 'void', 'adjust', 'refund') THEN RAISE EXCEPTION 'Thao tác không hợp lệ'; END IF;
  IF v_amount < 0 OR v_amount > 1000000000000 THEN RAISE EXCEPTION 'Số tiền không hợp lệ'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.employees e WHERE e.auth_user_id = p_actor AND e.deleted_at IS NULL
      AND e.status = 'active' AND (e.role = 'admin' OR
        (e.role = 'manager' AND v_kind IN ('sale', 'collect', 'reschedule')))
  ) THEN RAISE EXCEPTION 'Không có quyền thực hiện thao tác'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 71211));
  SELECT * INTO v_prior FROM public.inventory_credit_commands WHERE id = p_id;
  IF FOUND THEN
    IF v_prior.actor <> p_actor OR v_prior.request <> p_request THEN RAISE EXCEPTION 'Mã thao tác đã được dùng cho dữ liệu khác'; END IF;
    RETURN v_prior.result;
  END IF;

  IF v_kind IN ('reschedule', 'void', 'adjust', 'refund') AND (v_reason IS NULL OR length(v_reason) < 3) THEN
    RAISE EXCEPTION 'Cần nhập lý do';
  END IF;
  IF v_kind <> 'reschedule' THEN
    LOCK TABLE public.finance_monthly_closes IN SHARE MODE;
    IF v_date IS NULL OR v_date > v_today OR public.is_period_locked(v_date) THEN RAISE EXCEPTION 'Ngày chứng từ không hợp lệ hoặc kỳ đã khóa'; END IF;
  END IF;

  IF v_kind = 'sale' THEN
    IF v_qty <= 0 OR v_price IS NULL OR v_price <= 0 OR v_price::numeric * v_qty > 1000000000000
       OR v_amount >= v_price::numeric * v_qty THEN RAISE EXCEPTION 'Kiểm tra số lượng, đơn giá và số thu lúc giao'; END IF;
    IF v_due < v_date THEN RAISE EXCEPTION 'Ngày hẹn không được trước ngày giao'; END IF;
    SELECT * INTO v_customer FROM public.customers WHERE id = (p_request->>'customer')::uuid
      AND deleted_at IS NULL AND status = 'active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chọn đối tác đang hoạt động'; END IF;
    SELECT * INTO v_item FROM public.inventory_items WHERE id = (p_request->>'item')::uuid FOR UPDATE;
    IF NOT FOUND OR v_item.deleted_at IS NOT NULL OR v_item.status IS DISTINCT FROM 'active'
       OR COALESCE(v_item.current_stock, 0) < v_qty THEN RAISE EXCEPTION 'Vật tư không khả dụng hoặc không đủ tồn'; END IF;
    INSERT INTO public.inventory_credit_sales(id, customer_id, customer_name, customer_phone, item_id, item_name,
      quantity, price, cost, sold_on, due_on, note, created_by)
    VALUES (p_id, v_customer.id, v_customer.full_name, v_customer.phone, v_item.id, v_item.name,
      v_qty, v_price, COALESCE(v_item.average_unit_price, 0), v_date, v_due, p_request->>'note', p_actor)
    RETURNING * INTO v_sale;
    PERFORM set_config('mood.credit_insert', 'inventory_credit_sale', true);
    INSERT INTO public.inventory_transactions(item_id, transaction_type, quantity, unit_cost, source_type, source_id,
      sale_unit_price, sale_total, customer_name, customer_phone, notes, reason, performed_by, created_by)
    VALUES (v_item.id, 'stock_out', v_qty, v_sale.cost, 'inventory_credit_sale', v_sale.id,
      v_price, v_price * v_qty, v_sale.customer_name, v_sale.customer_phone, v_sale.note, 'Bán thiệp ghi nợ', p_actor, p_actor);
    UPDATE public.inventory_items SET current_stock = current_stock - v_qty, updated_at = now(), updated_by = p_actor WHERE id = v_item.id;
    v_allocations := jsonb_build_array(jsonb_build_object('sale', v_sale.id, 'amount', v_amount));
    v_result := jsonb_build_object('sale', v_sale.id, 'code', v_sale.code);
  ELSIF v_kind = 'collect' THEN
    IF v_amount <= 0 OR jsonb_typeof(v_allocations) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Cần số thu và các đơn phân bổ'; END IF;
    IF jsonb_array_length(v_allocations) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Chọn từ 1 đến 50 đơn'; END IF;
    SELECT * INTO v_customer FROM public.customers WHERE id = (p_request->>'customer')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đối tác'; END IF;
    PERFORM s.id FROM public.inventory_credit_sales s
      JOIN jsonb_to_recordset(v_allocations) a(sale uuid, amount bigint) ON a.sale = s.id
      WHERE s.customer_id = v_customer.id ORDER BY s.id FOR UPDATE OF s;
    GET DIAGNOSTICS v_locked = ROW_COUNT;
    IF v_locked <> jsonb_array_length(v_allocations) OR v_locked <> (
      SELECT count(DISTINCT a.sale) FROM jsonb_to_recordset(v_allocations) a(sale uuid)
    ) THEN RAISE EXCEPTION 'Đơn không hợp lệ, bị trùng hoặc khác đối tác'; END IF;
    IF v_amount IS DISTINCT FROM (SELECT sum(a.amount) FROM jsonb_to_recordset(v_allocations) a(amount bigint)) THEN
      RAISE EXCEPTION 'Tổng phân bổ phải bằng tiền nhận';
    END IF;
    FOR v_alloc IN SELECT a.amount, s.sold_on, b.remaining, latest.last_date
      FROM jsonb_to_recordset(v_allocations) a(sale uuid, amount bigint)
      JOIN public.inventory_credit_sales s ON s.id = a.sale
      JOIN public.inventory_credit_balances(v_today) b ON b.sale_id = s.id
      CROSS JOIN LATERAL (
        SELECT max(d) AS last_date FROM (
          SELECT x.posted_on AS d FROM public.inventory_credit_adjustments x WHERE x.sale_id = s.id
          UNION ALL SELECT r.receipt_date FROM public.inventory_credit_allocations x JOIN public.receipts r ON r.id=x.receipt_id
            WHERE x.sale_id=s.id AND r.deleted_at IS NULL
          UNION ALL SELECT e.expense_date FROM public.expenses e WHERE e.legacy_source='inventory_credit_refund'
            AND e.legacy_source_id=s.id AND e.deleted_at IS NULL
        ) dates
      ) latest
    LOOP
      IF v_alloc.amount IS NULL OR v_alloc.amount <= 0 OR v_alloc.amount > v_alloc.remaining THEN RAISE EXCEPTION 'Số cấn vượt số còn nợ hoặc không hợp lệ'; END IF;
      IF v_date < GREATEST(v_alloc.sold_on, v_alloc.last_date) THEN RAISE EXCEPTION 'Ngày thu trước chứng từ đã ghi của đơn'; END IF;
    END LOOP;
    v_result := '{}'::jsonb;
  ELSIF v_kind = 'void' THEN
    SELECT * INTO v_receipt FROM public.receipts WHERE id = (p_request->>'receipt')::uuid
      AND receipt_type = 'inventory_credit_collection' AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy phiếu thu còn hiệu lực'; END IF;
    IF public.is_period_locked(v_receipt.receipt_date) THEN RAISE EXCEPTION 'Phiếu thuộc kỳ đã khóa; không hủy ngược kỳ'; END IF;
    PERFORM s.id FROM public.inventory_credit_sales s
      JOIN public.inventory_credit_allocations a ON a.sale_id = s.id WHERE a.receipt_id = v_receipt.id ORDER BY s.id FOR UPDATE OF s;
    IF EXISTS (
      SELECT 1 FROM public.inventory_credit_allocations a
      JOIN public.inventory_credit_balances(v_today) b ON b.sale_id=a.sale_id
      WHERE a.receipt_id=v_receipt.id AND b.refunded > b.collected - a.amount
    ) THEN RAISE EXCEPTION 'Phiếu đã có hoàn tiền liên quan; cần đối chiếu trước khi hủy'; END IF;
    PERFORM set_config('mood.credit_void', v_receipt.id::text, true);
    UPDATE public.receipts SET deleted_at = now(), updated_at = now(), updated_by = p_actor WHERE id = v_receipt.id;
    PERFORM set_config('mood.credit_void', '', true);
    v_result := jsonb_build_object('receipt', v_receipt.id);
  ELSE
    SELECT * INTO v_sale FROM public.inventory_credit_sales WHERE id = (p_request->>'sale')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đơn'; END IF;
    SELECT * INTO STRICT v_balance FROM public.inventory_credit_balances(v_today) WHERE sale_id = v_sale.id;
    IF v_kind = 'reschedule' THEN
      IF v_balance.remaining <= 0 OR v_due < v_sale.sold_on THEN RAISE EXCEPTION 'Đơn đã tất toán hoặc ngày hẹn không hợp lệ'; END IF;
      IF v_sale.due_on IS DISTINCT FROM (p_request->>'expectedDue')::date THEN RAISE EXCEPTION 'Ngày hẹn đã đổi; hãy tải lại'; END IF;
      UPDATE public.inventory_credit_sales SET due_on = v_due WHERE id = v_sale.id;
      v_result := jsonb_build_object('sale', v_sale.id, 'previous_due', v_sale.due_on, 'due', v_due);
    ELSE
      -- Không backdate điều chỉnh/hoàn qua các bút toán đang có của đơn.
      IF v_date <> v_today THEN RAISE EXCEPTION 'Điều chỉnh và hoàn tiền ghi trong ngày thực hiện'; END IF;
      IF v_kind = 'adjust' THEN
        IF v_amount <= 0 OR v_amount > v_balance.net_sale OR v_qty < 0 OR v_qty > v_sale.quantity - v_balance.returned
           OR v_restock < 0 OR v_restock > v_qty OR (v_qty > 0 AND v_amount > v_sale.price::numeric * v_qty)
        THEN RAISE EXCEPTION 'Giảm trừ hoặc lượng trả vượt giá trị còn lại'; END IF;
        INSERT INTO public.inventory_credit_adjustments(id, sale_id, posted_on, amount, returned, restocked, reason, created_by)
        VALUES (p_id, v_sale.id, v_date, v_amount, v_qty, v_restock, v_reason, p_actor);
        IF v_restock > 0 THEN
          SELECT * INTO STRICT v_item FROM public.inventory_items WHERE id = v_sale.item_id AND deleted_at IS NULL FOR UPDATE;
          PERFORM set_config('mood.credit_insert', 'inventory_credit_return', true);
          INSERT INTO public.inventory_transactions(item_id, transaction_type, quantity, unit_cost, source_type, source_id,
            customer_name, reason, performed_by, created_by)
          VALUES (v_item.id, 'stock_in', v_restock, v_sale.cost, 'inventory_credit_return', v_sale.id, v_sale.customer_name, v_reason, p_actor, p_actor);
          UPDATE public.inventory_items SET current_stock = COALESCE(current_stock, 0) + v_restock,
            average_unit_price = (COALESCE(current_stock, 0) * COALESCE(average_unit_price, 0) + v_restock * v_sale.cost) / (COALESCE(current_stock, 0) + v_restock),
            updated_at = now(), updated_by = p_actor WHERE id = v_item.id;
        END IF;
        v_result := jsonb_build_object('sale', v_sale.id, 'adjustment', p_id, 'previous_remaining', v_balance.remaining);
      ELSE
        IF v_amount <= 0 OR v_amount > v_balance.to_refund OR v_method IS NULL OR v_method NOT IN ('tien_mat', 'chuyen_khoan') THEN
          RAISE EXCEPTION 'Số hoàn vượt khoản cần hoàn hoặc thiếu phương thức';
        END IF;
        PERFORM set_config('mood.credit_insert', 'inventory_credit_refund', true);
        INSERT INTO public.expenses(id, expense_date, amount, payment_method, recipient, description, created_by, approved_by, legacy_source, legacy_source_id)
        VALUES (p_id, v_date, v_amount, v_method::public.payment_method_enum, v_sale.customer_name, v_reason, p_actor, p_actor,
          'inventory_credit_refund', v_sale.id);
        v_result := jsonb_build_object('sale', v_sale.id, 'expense', p_id);
      END IF;
    END IF;
  END IF;

  IF v_kind IN ('sale', 'collect') AND v_amount > 0 THEN
    IF v_method IS NULL OR v_method NOT IN ('tien_mat', 'chuyen_khoan') THEN RAISE EXCEPTION 'Chọn phương thức nhận tiền'; END IF;
    PERFORM set_config('mood.credit_insert', 'inventory_credit_collection', true);
    INSERT INTO public.receipts(receipt_date, receipt_type, payment_type, receipt_amount, notes, category_name,
      customer_name, customer_phone, status, created_by)
    VALUES (v_date, 'inventory_credit_collection', v_method, v_amount, p_request->>'note', 'Thu nợ bán thiệp',
      v_customer.full_name, v_customer.phone, 'confirmed', p_actor) RETURNING id INTO v_receipt_id;
    INSERT INTO public.inventory_credit_allocations(sale_id, receipt_id, amount)
    SELECT a.sale, v_receipt_id, a.amount FROM jsonb_to_recordset(v_allocations) a(sale uuid, amount bigint);
    v_result := v_result || jsonb_build_object('receipt', v_receipt_id);
  END IF;
  PERFORM set_config('mood.credit_insert', '', true);
  INSERT INTO public.inventory_credit_commands(id, actor, request, result) VALUES (p_id, p_actor, p_request, v_result);
  INSERT INTO public.audit_logs(performed_by, source, action, table_name, record_id, new_data)
  VALUES (p_actor, 'server_action', 'CREATE', 'inventory_credit_commands', p_id, jsonb_build_object('request', p_request, 'result', v_result));
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.inventory_credit_balances(date), public.guard_inventory_credit_documents(), public.inventory_credit_write(uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inventory_credit_balances(date), public.inventory_credit_write(uuid,uuid,jsonb) TO service_role;
