-- Chạy sau finance_down, trong cùng transaction; tuyệt đối không xóa chứng từ.
DO $$ BEGIN
  LOCK TABLE public.inventory_credit_sales IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.inventory_credit_sales) OR EXISTS (SELECT 1 FROM public.inventory_credit_commands) THEN
    RAISE EXCEPTION 'Đã có giao dịch: tắt ghi mới, giữ sổ và sửa tiến tới';
  END IF;
END $$;
DROP TRIGGER guard_inventory_credit_receipt ON public.receipts;
DROP TRIGGER guard_inventory_credit_expense ON public.expenses;
DROP TRIGGER guard_inventory_credit_stock ON public.inventory_transactions;
DROP TRIGGER guard_inventory_credit_stock_return ON public.inventory_transactions;
DROP FUNCTION public.guard_inventory_credit_documents();
DROP FUNCTION IF EXISTS public.inventory_credit_read(uuid,text,text,date,date,integer,uuid,uuid);
DROP FUNCTION public.inventory_credit_write(uuid,uuid,jsonb);
DROP FUNCTION public.inventory_credit_balances(date);
DROP INDEX public.inventory_credit_refund_idx;
DROP TABLE public.inventory_credit_commands, public.inventory_credit_adjustments,
  public.inventory_credit_allocations, public.inventory_credit_sales;
