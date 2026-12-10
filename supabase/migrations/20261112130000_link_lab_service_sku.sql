-- Lab-only: tạo SKU (nếu cần) và gắn vào dịch vụ hiện có trong một giao dịch.
CREATE OR REPLACE FUNCTION public.link_lab_service_sku(
  p_lab_id uuid,
  p_service_id uuid,
  p_expected_updated_at timestamptz,
  p_actor_id uuid,
  p_product_id uuid DEFAULT NULL,
  p_product_updated_at timestamptz DEFAULT NULL,
  p_new_product jsonb DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  current_service public.lab_services%ROWTYPE;
  linked_service public.lab_services%ROWTYPE;
  product_updated_at timestamptz;
  linked_id uuid := p_product_id;
BEGIN
  IF (p_product_id IS NULL) = (p_new_product IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Chọn một SKU có sẵn hoặc tạo một SKU mới.';
  END IF;

  PERFORM 1 FROM public.labs WHERE id = p_lab_id AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Lab không còn tồn tại.';
  END IF;

  SELECT * INTO current_service FROM public.lab_services
  WHERE id = p_service_id AND lab_id = p_lab_id FOR UPDATE;
  IF NOT FOUND OR current_service.product_id IS NOT NULL
      OR current_service.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Dòng dịch vụ đã thay đổi hoặc đã gắn SKU. Hãy tải lại bảng giá.';
  END IF;

  IF p_product_id IS NOT NULL THEN
    SELECT updated_at INTO product_updated_at FROM public.print_products
    WHERE id = p_product_id AND active AND deleted_at IS NULL FOR SHARE;
    IF NOT FOUND OR product_updated_at IS DISTINCT FROM p_product_updated_at THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SKU hoặc giá mặc định đã thay đổi. Hãy tải lại danh mục.';
    END IF;
  ELSE
    INSERT INTO public.print_products (sku, name, specification, unit, default_selling_price, created_by, updated_by)
    VALUES (btrim(p_new_product->>'sku'), btrim(p_new_product->>'name'),
      btrim(p_new_product->>'specification'), btrim(p_new_product->>'unit'),
      (p_new_product->>'default_selling_price')::numeric, p_actor_id, p_actor_id)
    RETURNING id INTO linked_id;
  END IF;

  -- Không chạm giá vốn, tên dịch vụ hay đơn in. Gắn lần đầu dùng giá mặc định.
  UPDATE public.lab_services
  SET product_id = linked_id, selling_price_override = NULL, updated_at = now()
  WHERE id = p_service_id RETURNING * INTO STRICT linked_service;

  -- Production chỉ có trigger updated_at trên lab_services; ghi lần gắn SKU tại đây.
  INSERT INTO public.audit_logs (performed_by, source, action, table_name, record_id, old_data, new_data)
  VALUES (p_actor_id, 'server_action', 'UPDATE', 'lab_services', p_service_id::text,
    to_jsonb(current_service), to_jsonb(linked_service));
  RETURN linked_id;
END;
$$;

REVOKE ALL ON FUNCTION public.link_lab_service_sku(uuid, uuid, timestamptz, uuid, uuid, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_lab_service_sku(uuid, uuid, timestamptz, uuid, uuid, timestamptz, jsonb) TO service_role;
