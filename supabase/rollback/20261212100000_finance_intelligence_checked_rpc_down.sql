-- Rollback cho 20261212100000_finance_intelligence_checked_rpc.sql
-- Lưu ý: rollback app (trả về gọi get_finance_intelligence + 9 HEAD) TRƯỚC khi drop hàm này.

DROP FUNCTION IF EXISTS public.get_finance_intelligence_checked();
