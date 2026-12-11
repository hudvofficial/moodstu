-- Read-only fingerprint đối chiếu trước/sau khi chưa có đơn ghi nợ.
WITH ledger AS (
  SELECT p.month, l.* FROM generate_series(1,12) p(month)
  CROSS JOIN LATERAL public.finance_month_summary(p.month, EXTRACT(year FROM public.vn_date(now()))::int) l
), data AS (
  SELECT 'inventory_items' AS source, md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id),'')) AS fingerprint FROM public.inventory_items t
  UNION ALL SELECT 'inventory_transactions',md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id),'')) FROM public.inventory_transactions t
  UNION ALL SELECT 'receipts',md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id),'')) FROM public.receipts t
  UNION ALL SELECT 'expenses',md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id),'')) FROM public.expenses t
  UNION ALL SELECT 'ledger_12_months',md5(string_agg(to_jsonb(t)::text, ',' ORDER BY t.month)) FROM ledger t
  UNION ALL SELECT 'debt_stats',md5(to_jsonb(t)::text) FROM public.finance_debt_stats() t
)
SELECT * FROM data ORDER BY source;
