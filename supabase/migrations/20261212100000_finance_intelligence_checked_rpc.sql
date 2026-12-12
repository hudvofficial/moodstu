-- T-20261211-finance-baseline-and-delivery §6:
-- Gộp kiểm tra tồn tại 9 bảng cơ sở vào cùng 1 lần gọi DB với get_finance_intelligence().
-- Giữ nguyên public.get_finance_intelligence() (thân hàm, chữ ký, ACL) cho mọi caller khác.

CREATE OR REPLACE FUNCTION public.get_finance_intelligence_checked()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    EXISTS (SELECT 1 FROM public.contracts)
    OR EXISTS (SELECT 1 FROM public.payments)
    OR EXISTS (SELECT 1 FROM public.receipts)
    OR EXISTS (SELECT 1 FROM public.expenses)
    OR EXISTS (SELECT 1 FROM public.debts)
    OR EXISTS (SELECT 1 FROM public.budgets)
    OR EXISTS (SELECT 1 FROM public.fixed_costs)
    OR EXISTS (SELECT 1 FROM public.financial_goals)
    OR EXISTS (SELECT 1 FROM public.payment_plans)
  ) THEN
    RETURN NULL;
  END IF;

  RETURN public.get_finance_intelligence();
END;
$function$;

REVOKE ALL ON FUNCTION public.get_finance_intelligence_checked() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_finance_intelligence_checked() TO service_role;
