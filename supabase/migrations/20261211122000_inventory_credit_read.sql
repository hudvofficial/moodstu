-- Read model: số dư theo mốc Việt Nam, không suy từ ghi chú hay tổng trên UI.
CREATE FUNCTION public.inventory_credit_read(p_customer uuid, p_search text, p_filter text, p_from date, p_to date, p_offset integer, p_sale uuid, p_receipt uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
WITH clock AS (SELECT public.vn_date(now()) AS today),
state AS (
  SELECT s.*, b.net_sale, b.collected, b.refunded, b.remaining, b.to_refund,
    CASE WHEN b.remaining = 0 THEN 'closed' WHEN s.due_on IS NULL THEN 'unscheduled'
      WHEN s.due_on < c.today THEN 'overdue' WHEN s.due_on = c.today THEN 'today'
      WHEN s.due_on <= c.today + 3 THEN 'soon' ELSE 'open' END AS due_status
  FROM clock c CROSS JOIN LATERAL public.inventory_credit_balances(c.today) b
  JOIN public.inventory_credit_sales s ON s.id = b.sale_id
), totals AS (
  SELECT COALESCE(sum(remaining),0) AS remaining, COALESCE(sum(to_refund),0) AS to_refund,
    COALESCE(sum(remaining) FILTER (WHERE due_status='overdue'),0) AS overdue,
    count(*) FILTER (WHERE due_status IN ('overdue','today','soon')) AS alerts
  FROM state
), groups AS (
  SELECT s.customer_id AS id, COALESCE(c.full_name, max(s.customer_name)) AS name, COALESCE(c.phone,max(s.customer_phone)) AS phone,
     sum(s.remaining) AS remaining, sum(s.to_refund) AS to_refund,
     COALESCE(sum(s.remaining) FILTER (WHERE s.due_status='overdue'),0) AS overdue,
     min(s.due_on) FILTER (WHERE s.remaining>0) AS next_due
  FROM state s LEFT JOIN public.customers c ON c.id=s.customer_id
  WHERE (p_customer IS NULL OR s.customer_id=p_customer) AND (p_sale IS NULL OR s.id=p_sale)
    AND (p_receipt IS NULL OR EXISTS (SELECT 1 FROM public.inventory_credit_allocations a WHERE a.sale_id=s.id AND a.receipt_id=p_receipt))
    AND (COALESCE(p_search,'')='' OR strpos(lower(concat_ws(' ',c.full_name,c.phone,s.customer_name,s.customer_phone,'BT-'||s.code)),lower(p_search))>0)
    AND (p_filter='all' OR (p_filter='active' AND (s.remaining>0 OR s.to_refund>0))
      OR (p_filter='alerts' AND s.due_status IN ('overdue','today','soon')) OR p_filter=s.due_status)
  GROUP BY s.customer_id,c.full_name,c.phone
), sales AS (
  SELECT s.id,s.code,s.item_name,s.quantity,s.price,s.sold_on,s.due_on,s.due_status,s.net_sale,s.collected,s.refunded,s.remaining,s.to_refund,s.note,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',r.id,'date',r.receipt_date,'amount',a.amount,'voided',r.deleted_at IS NOT NULL)
      ORDER BY r.receipt_date DESC,r.id),'[]'::jsonb) FROM public.inventory_credit_allocations a JOIN public.receipts r ON r.id=a.receipt_id WHERE a.sale_id=s.id) AS collections,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('date',a.posted_on,'amount',a.amount,'returned',a.returned,'restocked',a.restocked,'reason',a.reason)
      ORDER BY a.posted_on DESC,a.created_at DESC),'[]'::jsonb) FROM public.inventory_credit_adjustments a WHERE a.sale_id=s.id) AS adjustments,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',e.id,'date',e.expense_date,'amount',e.amount,'reason',e.description)
      ORDER BY e.expense_date DESC,e.id),'[]'::jsonb) FROM public.expenses e WHERE e.legacy_source='inventory_credit_refund' AND e.legacy_source_id=s.id AND e.deleted_at IS NULL) AS refunds
  FROM state s WHERE ((p_customer IS NOT NULL AND s.customer_id=p_customer) OR s.id=p_sale OR p_receipt IS NOT NULL) AND (p_sale IS NULL OR s.id=p_sale)
    AND (p_receipt IS NULL OR EXISTS (SELECT 1 FROM public.inventory_credit_allocations a WHERE a.sale_id=s.id AND a.receipt_id=p_receipt))
    AND (p_filter='all' OR (p_filter='active' AND (s.remaining>0 OR s.to_refund>0))
      OR (p_filter='alerts' AND s.due_status IN ('overdue','today','soon')) OR p_filter=s.due_status)
  ORDER BY (s.remaining=0),s.due_on NULLS LAST,s.sold_on,s.code OFFSET p_offset LIMIT 21
), account_sales AS (
  SELECT id,sold_on,quantity::numeric*price AS amount FROM public.inventory_credit_sales WHERE customer_id=p_customer AND p_from<=p_to
), movements AS (
  SELECT s.sold_on AS date,s.amount AS sold,0::numeric AS reduction,0::numeric AS collected,0::numeric AS refund FROM account_sales s
  UNION ALL SELECT a.posted_on,0,a.amount,0,0 FROM public.inventory_credit_adjustments a JOIN account_sales s ON s.id=a.sale_id
  UNION ALL SELECT r.receipt_date,0,0,a.amount,0 FROM public.inventory_credit_allocations a JOIN account_sales s ON s.id=a.sale_id
    JOIN public.receipts r ON r.id=a.receipt_id WHERE r.deleted_at IS NULL
  UNION ALL SELECT e.expense_date,0,0,0,e.amount FROM public.expenses e JOIN account_sales s ON s.id=e.legacy_source_id
    WHERE e.legacy_source='inventory_credit_refund' AND e.deleted_at IS NULL
), period AS (
  SELECT COALESCE(sum(sold) FILTER (WHERE date BETWEEN p_from AND p_to),0) AS sold,
    COALESCE(sum(reduction) FILTER (WHERE date BETWEEN p_from AND p_to),0) AS reduction,
    COALESCE(sum(collected) FILTER (WHERE date BETWEEN p_from AND p_to),0) AS collected,
    COALESCE(sum(refund) FILTER (WHERE date BETWEEN p_from AND p_to),0) AS refund,
    COALESCE((SELECT sum(b.remaining) FROM public.inventory_credit_balances(p_from-1) b JOIN account_sales s ON s.id=b.sale_id),0) AS opening,
    COALESCE((SELECT sum(b.remaining) FROM public.inventory_credit_balances(p_to) b JOIN account_sales s ON s.id=b.sale_id),0) AS closing,
    COALESCE((SELECT sum(b.to_refund) FROM public.inventory_credit_balances(p_from-1) b JOIN account_sales s ON s.id=b.sale_id),0) AS opening_refund,
    COALESCE((SELECT sum(b.to_refund) FROM public.inventory_credit_balances(p_to) b JOIN account_sales s ON s.id=b.sale_id),0) AS closing_refund
  FROM movements
)
SELECT jsonb_build_object('today', c.today, 'totals', to_jsonb(t),
  'groups', COALESCE((SELECT jsonb_agg(x ORDER BY x.next_due NULLS LAST,x.name,x.id) FROM (
    SELECT * FROM groups ORDER BY next_due NULLS LAST,name,id OFFSET (CASE WHEN p_customer IS NULL THEN p_offset ELSE 0 END) LIMIT 21
  ) x),'[]'::jsonb),
  'sales', COALESCE((SELECT jsonb_agg(s ORDER BY (s.remaining=0),s.due_on NULLS LAST,s.sold_on,s.code) FROM sales s),'[]'::jsonb),
  'period', CASE WHEN p_customer IS NOT NULL AND p_from<=p_to THEN to_jsonb(p) END)
FROM clock c CROSS JOIN totals t CROSS JOIN period p;
$$;
REVOKE ALL ON FUNCTION public.inventory_credit_read(uuid,text,text,date,date,integer,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inventory_credit_read(uuid,text,text,date,date,integer,uuid,uuid) TO service_role;
