-- Giữ chữ ký/ACL của sổ sống; chỉ cộng nguồn bán ghi nợ mới.
CREATE OR REPLACE FUNCTION public.finance_cash_entries(p_start date, p_end date)
 RETURNS TABLE(entry_date date, cash_in_contract numeric, cash_in_retail numeric, cash_out numeric, cash_out_settlement numeric, cash_out_salary numeric, cash_out_fixed numeric, cost_direct numeric, cost_overhead numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH raw AS (
    -- tien vao: khach tra theo hop dong
    SELECT p.payment_date::date AS d,
           COALESCE(p.amount, 0)::numeric AS in_contract,
           0::numeric AS in_retail,
           0::numeric AS out_all, 0::numeric AS out_settlement, 0::numeric AS out_salary,
           0::numeric AS out_fixed, 0::numeric AS c_direct, 0::numeric AS c_overhead
    FROM public.payments p
    WHERE p.deleted_at IS NULL AND p.payment_date BETWEEN p_start AND p_end

    UNION ALL

    -- tien vao: phieu thu le (khong gan hop dong)
    SELECT r.receipt_date::date,
           0::numeric, COALESCE(r.receipt_amount, 0)::numeric,
           0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric
    FROM public.receipts r
    WHERE r.deleted_at IS NULL AND r.contract_id IS NULL AND r.receipt_date BETWEEN p_start AND p_end

    UNION ALL

    -- tien ra: moi phieu chi, kem cac lat cat cua so ky
    SELECT e.expense_date::date,
           0::numeric, 0::numeric,
           COALESCE(e.amount, 0)::numeric,
           CASE WHEN al.expense_id IS NOT NULL
                THEN COALESCE(e.amount, 0) ELSE 0 END::numeric,
           CASE WHEN e.payee_type = 'employee'
                THEN COALESCE(e.amount, 0) ELSE 0 END::numeric,
           CASE WHEN e.payee_type = 'other' AND e.contract_id IS NULL
                     AND COALESCE(e.description, '') LIKE '[Auto-Fixed]%'
                     AND e.legacy_source IS DISTINCT FROM 'inventory_credit_refund'
                THEN COALESCE(e.amount, 0) ELSE 0 END::numeric,
           -- R2 (#12, 2026-09-07): phieu HOAN TIEN la tien ra nhung KHONG phai chi phi
           CASE WHEN e.payee_type = 'other' AND e.contract_id IS NOT NULL
                     AND COALESCE(tc.category_code, '') NOT IN ('contract_refund', 'refund', 'hoan_tien')
                THEN COALESCE(e.amount, 0) ELSE 0 END::numeric,
           CASE WHEN e.payee_type = 'other' AND e.contract_id IS NULL
                     AND COALESCE(e.description, '') NOT LIKE '[Auto-Fixed]%'
                     AND e.legacy_source IS DISTINCT FROM 'inventory_credit_refund'
                THEN COALESCE(e.amount, 0) ELSE 0 END::numeric
    FROM public.expenses e
    LEFT JOIN LATERAL (SELECT a.expense_id FROM public.expense_allocations a WHERE a.expense_id = e.id LIMIT 1) al ON TRUE
    LEFT JOIN public.transaction_categories tc ON tc.id = e.category_id
    WHERE e.deleted_at IS NULL AND e.expense_date BETWEEN p_start AND p_end
  )
  SELECT raw.d,
         COALESCE(SUM(raw.in_contract), 0)::numeric,
         COALESCE(SUM(raw.in_retail), 0)::numeric,
         COALESCE(SUM(raw.out_all), 0)::numeric,
         COALESCE(SUM(raw.out_settlement), 0)::numeric,
         COALESCE(SUM(raw.out_salary), 0)::numeric,
         COALESCE(SUM(raw.out_fixed), 0)::numeric,
         COALESCE(SUM(raw.c_direct), 0)::numeric,
         COALESCE(SUM(raw.c_overhead), 0)::numeric
  FROM raw
  GROUP BY raw.d
  ORDER BY raw.d;
$function$;

CREATE OR REPLACE FUNCTION public.finance_period_ledger(p_start date, p_end date)
 RETURNS TABLE(cash_in_contract numeric, cash_in_retail numeric, cash_out numeric, cash_out_settlement numeric, cash_out_salary numeric, cash_out_fixed numeric, revenue_contract numeric, revenue_retail numeric, signed_revenue numeric, signed_contracts bigint, contracts_shot bigint, contracts_completed bigint, cost_task numeric, cost_print numeric, cost_cogs_contract numeric, cost_cogs_retail numeric, cost_direct numeric, cost_overhead numeric, cost_fixed numeric, cost_salary_base numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH cash_entries AS (
    -- #23: mot dinh nghia tien vao/ra (public.finance_cash_entries) — timeline doc cung ham nay
    SELECT * FROM public.finance_cash_entries(p_start, p_end)
  ),
  cash_in AS (
    SELECT COALESCE(SUM(ce.cash_in_contract), 0)::numeric AS contract_amt,
           COALESCE(SUM(ce.cash_in_retail), 0)::numeric AS retail_amt
    FROM cash_entries ce
  ),
  exp AS (
    SELECT COALESCE(SUM(ce.cash_out), 0)::numeric AS all_out,
           COALESCE(SUM(ce.cash_out_settlement), 0)::numeric AS settlement,
           COALESCE(SUM(ce.cash_out_salary), 0)::numeric AS salary_paid,
           COALESCE(SUM(ce.cost_direct), 0)::numeric AS direct,
           COALESCE(SUM(ce.cost_overhead), 0)::numeric AS overhead,
           COALESCE(SUM(ce.cash_out_fixed), 0)::numeric AS fixed
    FROM cash_entries ce
  ),
  contracts_shot AS (
    SELECT COALESCE(SUM(c.total_amount), 0)::numeric AS amt, COUNT(*)::bigint AS n,
           COUNT(*) FILTER (WHERE c.status = 'hoan_thanh')::bigint AS done
    FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy'
      AND COALESCE(public.vn_date(c.work_date), c.contract_date) BETWEEN p_start AND p_end
  ),
  signed AS (
    SELECT COALESCE(SUM(c.total_amount), 0)::numeric AS amt, COUNT(*)::bigint AS n
    FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy' AND c.contract_date BETWEEN p_start AND p_end
  ),
  tasks AS (
    -- cung luat contract_financials(): moi task khong huy co cost (ke ca dang_lam) -> tong thang = tong hop dong
    SELECT COALESCE(SUM(wt.cost), 0)::numeric AS amt
    FROM public.work_tasks wt
    LEFT JOIN public.contract_events ev ON ev.id = wt.event_id
    WHERE wt.status <> 'da_huy' AND COALESCE(wt.cost, 0) > 0
      AND COALESCE(public.vn_date(ev.event_date), public.vn_date(wt.deadline), public.vn_date(wt.created_at)) BETWEEN p_start AND p_end
  ),
  prints AS (
    SELECT COALESCE(SUM(po.total_amount), 0)::numeric AS amt
    FROM public.printing_orders po
    WHERE po.deleted_at IS NULL AND COALESCE(po.status, '') NOT IN ('huy_don', 'da_huy')
      AND COALESCE(po.order_date, public.vn_date(po.created_at)) BETWEEN p_start AND p_end
  ),
  cogs AS (
    SELECT
      COALESCE(SUM(t.total_cost) FILTER (WHERE t.source_type IN ('contract_fulfillment', 'contract_addon_sale')), 0)::numeric AS contract_amt,
      COALESCE(SUM(t.total_cost) FILTER (WHERE t.source_type = 'retail_sale'), 0)::numeric AS retail_amt
    FROM public.inventory_transactions t
    LEFT JOIN public.receipts r ON r.id = t.receipt_id
    WHERE t.transaction_type = 'stock_out' AND COALESCE(t.is_rollback, false) = false
      AND t.source_type IN ('retail_sale', 'contract_fulfillment', 'contract_addon_sale')
      AND COALESCE(r.receipt_date, public.vn_date(t.created_at)) BETWEEN p_start AND p_end
  ),
  credit AS (
    SELECT
      COALESCE((SELECT sum(s.quantity::numeric * s.price) FROM public.inventory_credit_sales s WHERE s.sold_on BETWEEN p_start AND p_end), 0)
        - COALESCE((SELECT sum(a.amount) FROM public.inventory_credit_adjustments a WHERE a.posted_on BETWEEN p_start AND p_end), 0)
        - COALESCE((SELECT sum(r.receipt_amount) FROM public.receipts r WHERE r.receipt_type = 'inventory_credit_collection' AND r.deleted_at IS NULL AND r.receipt_date BETWEEN p_start AND p_end), 0) AS revenue_delta,
      COALESCE((SELECT sum(s.quantity * s.cost) FROM public.inventory_credit_sales s WHERE s.sold_on BETWEEN p_start AND p_end), 0)
        - COALESCE((SELECT sum(a.restocked * s.cost) FROM public.inventory_credit_adjustments a JOIN public.inventory_credit_sales s ON s.id = a.sale_id WHERE a.posted_on BETWEEN p_start AND p_end), 0) AS cogs_delta
  ),
  month_ratios AS (
    -- luong cung prorate theo so ngay cua thang nam trong ky (ky = thang tron -> ratio 1)
    SELECT EXTRACT(year FROM gs)::int AS year, EXTRACT(month FROM gs)::int AS month,
           ((LEAST(p_end, (gs + interval '1 month - 1 day')::date) - GREATEST(p_start, gs::date) + 1)::numeric
             / ((gs + interval '1 month - 1 day')::date - gs::date + 1)::numeric) AS ratio
    FROM generate_series(date_trunc('month', p_start)::date, date_trunc('month', p_end)::date, interval '1 month') gs
  ),
  salary AS (
    -- ADR-016 M5: luong cung = employee_salaries.total_salary (luong co ban + thuong - phat; product_salary = 0 tu M3).
    -- Cot monthly_salary khong code nao ghi (M2 dung nham -> luon 0). Sheet la accrual, khong phai tien.
    SELECT COALESCE(SUM(COALESCE(s.total_salary, 0) * mr.ratio), 0)::numeric AS amt
    FROM month_ratios mr
    LEFT JOIN public.employee_salaries s ON s.year = mr.year AND s.month = mr.month
  )
  SELECT
    cash_in.contract_amt, cash_in.retail_amt,
    exp.all_out, exp.settlement, exp.salary_paid, exp.fixed,
    contracts_shot.amt, cash_in.retail_amt + credit.revenue_delta, signed.amt, signed.n,
    contracts_shot.n, contracts_shot.done,
    tasks.amt, prints.amt, cogs.contract_amt, cogs.retail_amt + credit.cogs_delta,
    exp.direct, exp.overhead, exp.fixed, salary.amt
  FROM cash_in, exp, contracts_shot, signed, tasks, prints, cogs, credit, salary;
$function$;

CREATE OR REPLACE FUNCTION public.finance_month_summary(p_month integer, p_year integer)
 RETURNS TABLE(cash_in numeric, cash_in_contract numeric, cash_in_retail numeric, cash_out numeric, cash_out_settlement numeric, cash_out_other numeric, cash_net numeric, cash_net_prev numeric, revenue numeric, revenue_contract numeric, revenue_retail numeric, cost_total numeric, cost_task numeric, cost_print numeric, cost_cogs numeric, cost_direct numeric, cost_overhead numeric, cost_salary_base numeric, profit numeric, profit_prev numeric, profit_margin numeric, contracts_shot bigint, contracts_missing_work_date bigint, receivable numeric, receivable_due numeric, receivable_waiting numeric, payable numeric, payable_lab numeric, payable_vendor numeric, payable_supplier numeric, payable_employee numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH b AS (
    SELECT make_date(p_year, p_month, 1) AS s, (make_date(p_year, p_month, 1) + interval '1 month - 1 day')::date AS e
  ),
  cur AS (SELECT l.* FROM b, LATERAL public.finance_period_ledger(b.s, b.e) l),
  prev AS (SELECT l.* FROM b, LATERAL public.finance_period_ledger((b.s - interval '1 month')::date, (b.s - interval '1 day')::date) l),
  pay AS (
    SELECT COALESCE(SUM(s.remaining), 0)::numeric AS total,
           COALESCE(SUM(s.remaining) FILTER (WHERE s.payee_type = 'lab'), 0)::numeric AS lab,
           COALESCE(SUM(s.remaining) FILTER (WHERE s.payee_type = 'vendor'), 0)::numeric AS vendor,
           COALESCE(SUM(s.remaining) FILTER (WHERE s.payee_type = 'supplier'), 0)::numeric AS supplier,
           COALESCE(SUM(s.remaining) FILTER (WHERE s.payee_type = 'employee'), 0)::numeric AS employee
    FROM public.finance_payable_summary() s
  ),
  recv AS (
    SELECT COALESCE(SUM(c.remaining_amount), 0)::numeric AS amt,
           COALESCE(SUM(c.remaining_amount) FILTER (WHERE dl.delivered IS NOT NULL), 0)::numeric AS due
    FROM public.contracts c
    LEFT JOIN LATERAL (SELECT 1 AS delivered FROM public.contract_events ce WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh' LIMIT 1) dl ON TRUE
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy' AND c.remaining_amount > 0
  ),
  credit AS (
    SELECT COALESCE(sum(remaining), 0) AS amt FROM public.inventory_credit_balances(public.vn_date(now()))
  ),
  miss AS (
    SELECT COUNT(*)::bigint AS n FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status NOT IN ('da_huy', 'hoan_thanh') AND c.work_date IS NULL
  ),
  calc AS (
    SELECT
      cur.cash_in_contract + cur.cash_in_retail AS cash_in,
      prev.cash_in_contract + prev.cash_in_retail - prev.cash_out AS cash_net_prev,
      cur.revenue_contract + cur.revenue_retail AS revenue,
      cur.cost_task + cur.cost_print + cur.cost_cogs_contract + cur.cost_cogs_retail + cur.cost_direct + cur.cost_overhead + cur.cost_fixed + cur.cost_salary_base AS cost_total,
      (prev.revenue_contract + prev.revenue_retail)
        - (prev.cost_task + prev.cost_print + prev.cost_cogs_contract + prev.cost_cogs_retail + prev.cost_direct + prev.cost_overhead + prev.cost_fixed + prev.cost_salary_base) AS profit_prev
    FROM cur, prev
  )
  SELECT
    calc.cash_in, cur.cash_in_contract, cur.cash_in_retail,
    cur.cash_out, cur.cash_out_settlement, (cur.cash_out - cur.cash_out_settlement)::numeric, (calc.cash_in - cur.cash_out)::numeric, calc.cash_net_prev::numeric,
    calc.revenue::numeric, cur.revenue_contract, cur.revenue_retail,
    calc.cost_total::numeric, cur.cost_task, cur.cost_print, (cur.cost_cogs_contract + cur.cost_cogs_retail)::numeric, cur.cost_direct,
    (cur.cost_overhead + cur.cost_fixed)::numeric, cur.cost_salary_base,
    (calc.revenue - calc.cost_total)::numeric, calc.profit_prev::numeric,
    CASE WHEN calc.revenue = 0 THEN 0::numeric ELSE ROUND((calc.revenue - calc.cost_total) / calc.revenue * 100, 1)::numeric END,
    cur.contracts_shot, miss.n,
    recv.amt + credit.amt, recv.due + credit.amt, (recv.amt - recv.due)::numeric,
    pay.total, pay.lab, pay.vendor, pay.supplier, pay.employee
  FROM cur, prev, calc, pay, recv, credit, miss;
$function$;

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
           (SELECT MAX(public.vn_date(ce.event_date)) FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh') AS delivered_at
    FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy' AND c.remaining_amount > 0
  ),
  recv AS (
    SELECT remaining, CASE WHEN delivered_at IS NULL THEN 0 ELSE GREATEST(1, current_date - delivered_at) END AS overdue_days FROM contract_recv
    UNION ALL
    SELECT remaining, overdue_days FROM manual WHERE dir = 'receivable' AND remaining > 0
    UNION ALL
    SELECT b.remaining, GREATEST(public.vn_date(now()) - s.due_on, 0)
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
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days > 0), 0)::numeric AS overdue,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days = 0), 0)::numeric AS not_due,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days BETWEEN 1 AND 30), 0)::numeric AS days_1_30,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days BETWEEN 31 AND 60), 0)::numeric AS days_31_60,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days BETWEEN 61 AND 90), 0)::numeric AS days_61_90,
      COALESCE(SUM(remaining) FILTER (WHERE overdue_days > 90), 0)::numeric AS over_90
    FROM recv
  )
  SELECT t.receivable, p.payable, t.overdue, (t.receivable - p.payable)::numeric,
    jsonb_build_object('not_due', t.not_due, 'days_1_30', t.days_1_30, 'days_31_60', t.days_31_60, 'days_61_90', t.days_61_90, 'over_90', t.over_90)
  FROM totals t CROSS JOIN pay p;
$function$;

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
           (SELECT MAX(public.vn_date(ce.event_date)) FROM public.contract_events ce
             WHERE ce.contract_id = c.id AND ce.event_type = 'giao_san_pham' AND ce.status = 'hoan_thanh') AS delivered_at
    FROM public.contracts c
    WHERE c.remaining_amount > 0 AND c.deleted_at IS NULL AND c.status <> 'da_huy'
  ),
  bucketed AS (
    SELECT remaining_amount,
      CASE
        WHEN delivered_at IS NULL THEN 'not_delivered'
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
    '0_30', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '0_30'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '0_30')),
    '31_60', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '31_60'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '31_60')),
    '61_90', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '61_90'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '61_90')),
    '90_plus', json_build_object('total', COALESCE(SUM(remaining_amount) FILTER (WHERE bucket = '90_plus'), 0), 'count', COUNT(*) FILTER (WHERE bucket = '90_plus'))
  )::jsonb
  INTO v_result
  FROM bucketed;

  RETURN COALESCE(v_result, '{"not_delivered":{"total":0,"count":0},"0_30":{"total":0,"count":0},"31_60":{"total":0,"count":0},"61_90":{"total":0,"count":0},"90_plus":{"total":0,"count":0}}'::jsonb)::json;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_cashflow_forecast(p_days integer DEFAULT 30)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today date := current_date;
  v_current_cash numeric := 0;
  v_lifetime_rev numeric := 0;
  v_lifetime_exp numeric := 0;
  v_fixed_cost numeric := 0;
  v_salary_component numeric := 0;
  v_salary_unpaid numeric := 0;
  v_forecast jsonb := '[]'::jsonb;
  v_running_bal numeric := 0;
  v_total_inflow numeric := 0;
  v_total_outflow numeric := 0;
  v_lowest_cash numeric := 0;
  v_critical_date date := NULL;
  v_curr_date date;
  v_contract_sum numeric;
  v_credit_sum numeric;
  v_credit_dates jsonb;
  v_day_inflow numeric;
  v_day_outflow numeric;
  v_events jsonb;
BEGIN
  SELECT
    COALESCE((SELECT SUM(amount) FROM payments WHERE deleted_at IS NULL), 0)
    +
    COALESCE((SELECT SUM(receipt_amount) FROM receipts WHERE deleted_at IS NULL AND contract_id IS NULL), 0)
  INTO v_lifetime_rev;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_lifetime_exp
  FROM expenses
  WHERE deleted_at IS NULL;

  v_current_cash := v_lifetime_rev - v_lifetime_exp;
  v_running_bal := v_current_cash;
  v_lowest_cash := v_current_cash;

  SELECT COALESCE(SUM(monthly_amount), 0)
  INTO v_fixed_cost
  FROM fixed_costs
  WHERE deleted_at IS NULL
    AND (start_date IS NULL OR start_date <= (v_today + p_days))
    AND (end_date IS NULL OR end_date >= v_today);

  SELECT COALESCE(SUM(total_salary), 0)
  INTO v_salary_component
  FROM monthly_salaries
  WHERE month = extract(month from v_today)
    AND year = extract(year from v_today);

  -- ADR-016 M5: dong ra du kien = phan luong THANG NAY CHUA TRA (da tra nam trong expenses)
  SELECT COALESCE(SUM(remaining_amount), 0)
  INTO v_salary_unpaid
  FROM employee_salaries
  WHERE month = extract(month from v_today)
    AND year = extract(year from v_today);

  SELECT COALESCE(jsonb_object_agg(due_on, amount), '{}'::jsonb) INTO v_credit_dates
  FROM (SELECT s.due_on, sum(b.remaining) AS amount
    FROM public.inventory_credit_balances(public.vn_date(now())) b JOIN public.inventory_credit_sales s ON s.id = b.sale_id
    WHERE b.remaining > 0 AND s.due_on >= public.vn_date(now()) GROUP BY s.due_on) credit;

  FOR i IN 0..(p_days - 1) LOOP
    v_curr_date := v_today + i;
    v_day_inflow := 0;
    v_day_outflow := 0;
    v_events := '[]'::jsonb;

    SELECT COALESCE(SUM(c.remaining_amount), 0)
    INTO v_contract_sum
    FROM contracts c
    WHERE c.work_date::date = v_curr_date
      AND c.remaining_amount > 0
      AND c.deleted_at IS NULL;

    IF v_contract_sum > 0 THEN
      v_day_inflow := v_day_inflow + v_contract_sum;
      v_events := v_events || jsonb_build_object('title', 'Du thu hop dong', 'amount', v_contract_sum, 'type', 'IN');
    END IF;

    v_credit_sum := COALESCE((v_credit_dates->>v_curr_date::text)::numeric, 0);
    IF v_credit_sum > 0 THEN
      v_day_inflow := v_day_inflow + v_credit_sum;
      v_events := v_events || jsonb_build_object('title', 'Dự thu bán thiệp theo hẹn', 'amount', v_credit_sum, 'type', 'IN');
    END IF;

    IF extract(day from v_curr_date) = 1 AND v_fixed_cost > 0 THEN
      v_day_outflow := v_day_outflow + v_fixed_cost;
      v_events := v_events || jsonb_build_object('title', 'Chi phi co dinh', 'amount', v_fixed_cost, 'type', 'OUT');
    END IF;

    IF extract(day from v_curr_date) = 5 AND v_salary_unpaid > 0 THEN
      v_day_outflow := v_day_outflow + v_salary_unpaid;
      v_events := v_events || jsonb_build_object('title', 'Bang luong du kien', 'amount', v_salary_unpaid, 'type', 'OUT');
    END IF;

    v_running_bal := v_running_bal + v_day_inflow - v_day_outflow;
    v_total_inflow := v_total_inflow + v_day_inflow;
    v_total_outflow := v_total_outflow + v_day_outflow;

    IF v_running_bal < v_lowest_cash THEN
      v_lowest_cash := v_running_bal;
      v_critical_date := v_curr_date;
    END IF;

    v_forecast := v_forecast || jsonb_build_object(
      'date', to_char(v_curr_date, 'YYYY-MM-DD'),
      'projectedIncome', v_day_inflow,
      'projectedExpense', v_day_outflow,
      'balance', v_running_bal,
      'events', v_events
    );
  END LOOP;

  RETURN json_build_object(
    'currentBalance', v_current_cash,
    'monthlyBurnRate', v_fixed_cost + v_salary_component,
    'forecast30Days', v_forecast,
    'summary', json_build_object(
      'projectedInflow', v_total_inflow,
      'projectedOutflow', v_total_outflow,
      'netChange', v_total_inflow - v_total_outflow,
      'criticalDate', to_char(v_critical_date, 'YYYY-MM-DD')
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finance_reports_snapshot(p_start_date date, p_end_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH params AS (
    SELECT
      LEAST(COALESCE(p_start_date, p_end_date, current_date), COALESCE(p_end_date, p_start_date, current_date)) AS start_date,
      GREATEST(COALESCE(p_start_date, p_end_date, current_date), COALESCE(p_end_date, p_start_date, current_date)) AS end_date
  ),
  l AS (SELECT lg.* FROM params p, LATERAL public.finance_period_ledger(p.start_date, p.end_date) lg),
  contracts_scope AS (
    SELECT c.id, c.status, COALESCE(c.total_amount, 0) AS total_amount, COALESCE(c.discount_amount, 0) AS discount_amount,
           COALESCE(NULLIF(c.service_type::text, ''), 'Khac') AS service_type
    FROM public.contracts c CROSS JOIN params p
    WHERE c.deleted_at IS NULL AND c.status <> 'da_huy'
      AND COALESCE(public.vn_date(c.work_date), c.contract_date) BETWEEN p.start_date AND p.end_date
  ),
  contract_summary AS (
    SELECT COUNT(*)::numeric AS total_contracts,
           COUNT(*) FILTER (WHERE status IN ('hoan_thanh', 'completed'))::numeric AS completed_contracts,
           COALESCE(SUM(total_amount), 0) AS contract_revenue,
           COALESCE(SUM(discount_amount), 0) AS total_discount
    FROM contracts_scope
  ),
  addon_summary AS (
    SELECT COALESCE(SUM(COALESCE(ci.total_amount, 0)), 0) AS addon_revenue, COUNT(ci.id)::numeric AS addon_count
    FROM contracts_scope c JOIN public.contract_items ci ON ci.contract_id = c.id
    WHERE ci.is_addon IS TRUE AND ci.deleted_at IS NULL
  ),
  service_rows AS (
    SELECT service_type AS name, COUNT(*)::numeric AS value, COALESCE(SUM(total_amount), 0) AS revenue
    FROM contracts_scope GROUP BY service_type
  ),
  service_json AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('name', name, 'value', value, 'revenue', revenue) ORDER BY revenue DESC, value DESC), '[]'::jsonb) AS items
    FROM service_rows
  ),
  miss AS (
    SELECT COUNT(*)::numeric AS n FROM public.contracts c
    WHERE c.deleted_at IS NULL AND c.status NOT IN ('da_huy', 'hoan_thanh') AND c.work_date IS NULL
  ),
  totals AS (
    SELECT
      l.cash_in_contract AS payment_revenue,
      l.revenue_retail AS standalone_receipt_revenue,
      l.cash_in_contract + l.cash_in_retail AS cash_inflow,
      cs.contract_revenue + l.revenue_retail AS report_revenue,
      cs.total_contracts, cs.completed_contracts, cs.contract_revenue, cs.total_discount,
      ads.addon_revenue, ads.addon_count,
      GREATEST(0, cs.contract_revenue - ads.addon_revenue) AS package_revenue,
      l.cost_cogs_contract + l.cost_cogs_retail AS inventory_cost,
      l.cost_task + l.cost_print + l.cost_direct + l.cost_cogs_contract + l.cost_cogs_retail AS direct_cost,
      l.cost_overhead AS operating_cost,
      l.cash_out AS operating_outflow,
      l.cost_salary_base AS salary_cost,
      l.cost_fixed AS fixed_cost,
      l.cash_out_salary AS salary_paid,
      l.cash_out_fixed AS fixed_paid,
      l.signed_revenue, l.signed_contracts
    FROM l CROSS JOIN contract_summary cs CROSS JOIN addon_summary ads
  )
  SELECT jsonb_build_object(
    'summary', jsonb_build_object(
      'totalRevenue', t.report_revenue,
      'totalCost', t.direct_cost + t.operating_cost + t.salary_cost + t.fixed_cost,
      'directCost', t.direct_cost,
      'inventoryCost', t.inventory_cost,
      'operatingCost', t.operating_cost,
      'salaryCost', t.salary_cost,
      'fixedCost', t.fixed_cost,
      'netProfit', t.report_revenue - (t.direct_cost + t.operating_cost + t.salary_cost + t.fixed_cost),
      'profitMargin', CASE WHEN t.report_revenue > 0 THEN ROUND(((t.report_revenue - (t.direct_cost + t.operating_cost + t.salary_cost + t.fixed_cost)) / t.report_revenue) * 1000) / 10 ELSE 0 END,
      'totalContracts', t.total_contracts,
      'completedContracts', t.completed_contracts,
      'avgContractValue', CASE WHEN t.total_contracts > 0 THEN t.contract_revenue / t.total_contracts ELSE 0 END,
      'totalDiscount', t.total_discount,
      'packageRevenue', t.package_revenue,
      'addonRevenue', t.addon_revenue,
      'addonCount', t.addon_count,
      'addonPercentage', CASE WHEN t.contract_revenue > 0 THEN ROUND((t.addon_revenue / t.contract_revenue) * 1000) / 10 ELSE 0 END,
      'signedRevenue', t.signed_revenue,
      'signedContracts', t.signed_contracts,
      'contractsMissingWorkDate', m.n
    ),
    'serviceDistribution', sj.items,
    'revenueBreakdown', jsonb_build_array(
      jsonb_build_object('label', 'Doanh thu hop dong', 'amount', t.contract_revenue, 'percentage', CASE WHEN t.report_revenue > 0 THEN ROUND((t.contract_revenue / t.report_revenue) * 1000) / 10 ELSE 0 END),
      jsonb_build_object('label', 'Doanh thu ngoài hợp đồng', 'amount', t.standalone_receipt_revenue, 'percentage', CASE WHEN t.report_revenue > 0 THEN ROUND((t.standalone_receipt_revenue / t.report_revenue) * 1000) / 10 ELSE 0 END)
    ),
    'cashflowSummary', jsonb_build_object(
      'totalInflow', t.cash_inflow,
      'totalOutflow', t.operating_outflow,
      'salaryCost', t.salary_paid,
      'fixedCost', t.fixed_paid,
      'operatingNet', t.cash_inflow - t.operating_outflow,
      'netAfterOverhead', t.cash_inflow - t.operating_outflow
    )
  )
  FROM totals t CROSS JOIN service_json sj CROSS JOIN miss m;
$function$;
