-- Bước 2: Đồng bộ 4 hàm phải thu với mốc giao sản phẩm thiếu ngày (không bịa event_date lịch sử)
-- và chặn tạo/cập nhật mới mốc giao_san_pham = hoan_thanh khi thiếu event_date.

CREATE OR REPLACE FUNCTION public.finance_debt_stats()
 RETURNS TABLE(receivable numeric, payable numeric, overdue numeric, net_debt numeric, aging jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH manual AS (
    SELECT
      CASE WHEN d.type = 'receivable' OR LOWER(COALESCE(d.type, '')) LIKE '%thu%' THEN 'receivable' ELSE 'payable' END AS dir,
      GREATEST(0, COALESCE(d.remaining, d.amount - COALESCE(d.paid_amount, 0), 0)) AS remaining,
      CASE WHEN d.due_date IS NOT NULL AND d.due_date < current_date THEN current_date - d.due_date ELSE 0 END AS overdue_days
    FROM public.debts d
    WHERE d.deleted_at IS NULL AND COALESCE(d.status, 'open') NOT IN ('closed', 'da_thanh_toan')
  ),
  contract_recv AS (
    SELECT c.remaining_amount AS remaining,
           EXISTS (
             SELECT 1 FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh'
           ) AS is_delivered,
           (SELECT MAX(public.vn_date(ce.event_date)) FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh') AS delivered_at
    FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy' AND c.remaining_amount > 0
  ),
  recv AS (
    SELECT remaining,
           CASE WHEN delivered_at IS NULL THEN 0 ELSE GREATEST(1, current_date - delivered_at) END AS overdue_days,
           (is_delivered AND delivered_at IS NULL) AS missing_delivery_date
    FROM contract_recv
    UNION ALL
    SELECT remaining, overdue_days, FALSE AS missing_delivery_date FROM manual WHERE dir = 'receivable' AND remaining > 0
    UNION ALL
    SELECT b.remaining, GREATEST(public.vn_date(now()) - s.due_on, 0), FALSE AS missing_delivery_date
    FROM public.inventory_credit_balances(public.vn_date(now())) b
    JOIN public.inventory_credit_sales s ON s.id = b.sale_id WHERE b.remaining > 0
  ),
  pay AS (
    SELECT COALESCE(SUM(x.remaining), 0)::numeric AS payable FROM (
      SELECT s.remaining FROM public.finance_payable_summary() s
      UNION ALL SELECT m.remaining FROM manual m WHERE m.dir = 'payable' AND m.remaining > 0
    ) x
  ),
  totals AS (
    SELECT
      COALESCE(SUM(remaining), 0)::numeric AS receivable,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days > 0 OR missing_delivery_date), 0)::numeric AS overdue,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days = 0 AND NOT missing_delivery_date), 0)::numeric AS not_due,
      COALESCE(SUM(remaining) FILTER (WHERE missing_delivery_date), 0)::numeric AS delivered_no_date,
      COALESCE(SUM(remaining) FILTER (WHERE NOT missing_delivery_date AND overdue_days BETWEEN 1 AND 30), 0)::numeric AS days_1_30,
      COALESCE(SUM(remaining) FILTER (WHERE NOT missing_delivery_date AND overdue_days BETWEEN 31 AND 60), 0)::numeric AS days_31_60,
      COALESCE(SUM(remaining) FILTER (WHERE NOT missing_delivery_date AND overdue_days BETWEEN 61 AND 90), 0)::numeric AS days_61_90,
      COALESCE(SUM(remaining) FILTER (WHERE NOT missing_delivery_date AND overdue_days > 90), 0)::numeric AS over_90
    FROM recv
  )
  SELECT t.receivable, p.payable, t.overdue, (t.receivable - p.payable)::numeric,
    jsonb_build_object(
      'not_due', t.not_due,
      'delivered_no_date', t.delivered_no_date,
      'days_1_30', t.days_1_30,
      'days_31_60', t.days_31_60,
      'days_61_90', t.days_61_90,
      'over_90', t.over_90
    )
  FROM totals t CROSS JOIN pay p;
$function$;

REVOKE ALL ON FUNCTION public.finance_debt_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_debt_stats() TO service_role;

CREATE OR REPLACE FUNCTION public.get_receivable_aging()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  WITH raw AS (
    SELECT c.remaining_amount,
           EXISTS (
             SELECT 1 FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh'
           ) AS is_delivered,
           (SELECT MAX(public.vn_date(ce.event_date)) FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh') AS delivered_at
    FROM public.contracts c
    WHERE c.remaining_amount > 0 AND c.deleted_at IS NULL AND c.status <> 'da_huy'
  ),
  bucketed AS (
    SELECT remaining_amount,
      CASE
        WHEN NOT is_delivered THEN 'not_delivered'
        WHEN delivered_at IS NULL THEN 'delivered_no_date'
        WHEN current_date - delivered_at <= 30 THEN '0_30'
        WHEN current_date - delivered_at <= 60 THEN '31_60'
        WHEN current_date - delivered_at <= 90 THEN '61_90'
        ELSE '90_plus'
      END AS bucket
    FROM raw
    UNION ALL
    SELECT b.remaining, CASE
      WHEN s.due_on IS NULL THEN 'credit_no_due'
      WHEN s.due_on >= public.vn_date(now()) THEN 'credit_not_overdue'
      WHEN public.vn_date(now()) - s.due_on <= 30 THEN '0_30'
      WHEN public.vn_date(now()) - s.due_on <= 60 THEN '31_60'
      WHEN public.vn_date(now()) - s.due_on <= 90 THEN '61_90' ELSE '90_plus' END
    FROM public.inventory_credit_balances(public.vn_date(now())) b
    JOIN public.inventory_credit_sales s ON s.id = b.sale_id WHERE b.remaining > 0
  )
  SELECT json_build_object(
    'credit_no_due', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = 'credit_no_due'), 0), 'count', COUNT(*) FILTER (WHERE bucket = 'credit_no_due')),
    'credit_not_overdue', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = 'credit_not_overdue'), 0), 'count', COUNT(*) FILTER (WHERE bucket = 'credit_not_overdue')),
    'not_delivered', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = 'not_delivered'), 0), 'count', COUNT(*) FILTER (WHERE bucket = 'not_delivered')),
    'delivered_no_date', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = 'delivered_no_date'), 0), 'count', COUNT(*) FILTER (WHERE bucket = 'delivered_no_date')),
    '0_30', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '0_30'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '0_30')),
    '31_60', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '31_60'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '31_60')),
    '61_90', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '61_90'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '61_90')),
    '90_plus', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '90_plus'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '90_plus'))
  )::jsonb
  INTO v_result
  FROM bucketed;

  RETURN COALESCE(v_result, '{"not_delivered":{"total":0,"count":0},"delivered_no_date":{"total":0,"count":0},"0_30":{"total":0,"count":0},"31_60":{"total":0,"count":0},"61_90":{"total":0,"count":0},"90_plus":{"total":0,"count":0}}'::jsonb)::json;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_receivable_aging() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_receivable_aging() TO service_role;

CREATE OR REPLACE FUNCTION public.finance_pending_collections(p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, contract_code text, customer_id uuid, customer_name text, customer_phone text, status text, total_amount numeric, paid_amount numeric, remaining_amount numeric, contract_date date, work_date timestamp with time zone, delivered_at date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH rows AS (
    SELECT c.id, c.contract_code::text AS contract_code, cu.id AS customer_id, cu.full_name::text AS customer_name, cu.phone::text AS customer_phone, c.status::text AS status,
           COALESCE(c.total_amount,0)::numeric AS total_amount, COALESCE(c.paid_amount,0)::numeric AS paid_amount, COALESCE(c.remaining_amount,0)::numeric AS remaining_amount,
           c.contract_date, c.work_date,
           EXISTS (
             SELECT 1 FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh'
           ) AS is_delivered,
           (SELECT MAX(public.vn_date(ce.event_date)) FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh') AS delivered_at
    FROM public.contracts c
    LEFT JOIN public.customers cu ON cu.id = c.customer_id
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy' AND c.remaining_amount > 0
  )
  SELECT r.id, r.contract_code, r.customer_id, r.customer_name, r.customer_phone, r.status,
         r.total_amount, r.paid_amount, r.remaining_amount, r.contract_date, r.work_date, r.delivered_at
  FROM rows r
  ORDER BY (NOT r.is_delivered), (r.delivered_at IS NULL), r.delivered_at ASC, public.vn_date(r.work_date) ASC NULLS LAST, r.contract_date ASC
  LIMIT GREATEST(1, COALESCE(p_limit, 5));
$function$;

REVOKE ALL ON FUNCTION public.finance_pending_collections(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_pending_collections(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_delivery_event_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.event_type = 'giao_san_pham'
     AND NEW.status = 'hoan_thanh'
     AND NEW.event_date IS NULL
     AND (
       TG_OP = 'INSERT'
       OR OLD.event_type IS DISTINCT FROM NEW.event_type
       OR OLD.status IS DISTINCT FROM NEW.status
       OR OLD.event_date IS DISTINCT FROM NEW.event_date
     )
  THEN
    RAISE EXCEPTION 'Mốc giao sản phẩm đã hoàn thành bắt buộc có ngày giao (event_date)'
      USING ERRCODE = '23514', CONSTRAINT = 'contract_events_delivery_date_required';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_delivery_event_date() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_contract_events_require_delivery_date ON public.contract_events;
CREATE TRIGGER trg_contract_events_require_delivery_date
  BEFORE INSERT OR UPDATE OF event_type, status, event_date
  ON public.contract_events
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_delivery_event_date();
