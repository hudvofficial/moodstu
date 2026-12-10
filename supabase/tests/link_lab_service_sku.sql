-- Chỉ chạy trong PostgreSQL cô lập với fixture; không chạy production.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/link_lab_service_sku.sql
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TYPE public.employee_role_enum AS ENUM ('admin', 'manager');
CREATE FUNCTION public.get_current_employee_role() RETURNS public.employee_role_enum LANGUAGE sql AS $$ SELECT 'admin'::public.employee_role_enum $$;
CREATE TABLE public.labs (id uuid PRIMARY KEY, deleted_at timestamptz);
CREATE TABLE public.lab_services (
  id uuid PRIMARY KEY, lab_id uuid NOT NULL REFERENCES public.labs(id),
  item_name text NOT NULL, cost_price numeric(15,2), updated_at timestamptz
);
CREATE TABLE public.audit_logs (
  table_name text NOT NULL, performed_by uuid, source text, action text, record_id text, old_data jsonb, new_data jsonb
);
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE FUNCTION public.log_audit_action() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN INSERT INTO public.audit_logs (table_name) VALUES (TG_TABLE_NAME); RETURN NEW; END $$;
\ir ../migrations/20261112120000_lab_catalog_pricing.sql
\ir ../migrations/20261112130000_link_lab_service_sku.sql
CREATE TRIGGER update_lab_services_updated_at BEFORE UPDATE ON public.lab_services FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DO $$
DECLARE
  sig constant text := 'public.link_lab_service_sku(uuid, uuid, timestamptz, uuid, uuid, timestamptz, jsonb)';
  lab constant uuid := '10000000-0000-4000-8000-000000000001';
  other_lab constant uuid := '10000000-0000-4000-8000-000000000002';
  s1 constant uuid := '20000000-0000-4000-8000-000000000001';
  s2 constant uuid := '20000000-0000-4000-8000-000000000002';
  s3 constant uuid := '20000000-0000-4000-8000-000000000003';
  actor constant uuid := '30000000-0000-4000-8000-000000000001';
  draft constant jsonb := '{"sku":"LUA-13X18","name":"Ảnh lụa","specification":"13 × 18 cm","unit":"tấm","default_selling_price":0}';
  existing_id uuid;
  existing_version timestamptz;
  new_id uuid;
BEGIN
  ASSERT NOT has_function_privilege('anon', sig, 'EXECUTE');
  ASSERT NOT has_function_privilege('authenticated', sig, 'EXECUTE');
  ASSERT has_function_privilege('service_role', sig, 'EXECUTE');
  INSERT INTO public.labs VALUES (lab, NULL), (other_lab, NULL);
  INSERT INTO public.lab_services (id, lab_id, item_name, cost_price, updated_at)
  VALUES (s1, lab, 'Dịch vụ gốc', 5100, NULL), (s2, lab, '13x18 Lụa', 6200, NULL), (s3, lab, 'Dịch vụ khác', 7000, NULL);
  INSERT INTO public.print_products (sku, name, default_selling_price) VALUES ('MIKA-13X18', 'Ảnh mica', 19000)
  RETURNING id, updated_at INTO existing_id, existing_version;

  PERFORM public.link_lab_service_sku(lab, s1, NULL, actor, existing_id, existing_version);
  ASSERT (SELECT product_id = existing_id AND item_name = 'Dịch vụ gốc' AND cost_price = 5100 AND selling_price_override IS NULL FROM public.lab_services WHERE id = s1);
  new_id := public.link_lab_service_sku(lab, s2, NULL, actor, p_new_product => draft);
  ASSERT (SELECT product_id = new_id AND cost_price = 6200 AND selling_price_override IS NULL FROM public.lab_services WHERE id = s2);
  ASSERT (SELECT default_selling_price = 0 AND unit = 'tấm' AND created_by = actor FROM public.print_products WHERE id = new_id);
  ASSERT (SELECT count(*) = 4 FROM public.audit_logs);
  ASSERT (SELECT performed_by = actor AND old_data->>'product_id' IS NULL AND new_data->>'product_id' = new_id::text
    FROM public.audit_logs WHERE record_id = s2::text);

  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, NULL, actor, existing_id, existing_version);
    RAISE EXCEPTION 'Gắn SKU hai lần trong Lab phải bị chặn';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, NULL, actor, p_new_product => draft || '{"sku":" lua-13x18 "}');
    RAISE EXCEPTION 'Mã trùng bất kể hoa thường phải bị chặn';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.link_lab_service_sku(other_lab, s3, NULL, actor, p_new_product => draft || '{"sku":"WRONG-LAB"}');
    RAISE EXCEPTION 'Gắn nhầm Lab phải bị chặn';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE 'Dòng dịch vụ đã thay đổi%';
  END;
  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, now(), actor, p_new_product => draft || '{"sku":"STALE-SERVICE"}');
    RAISE EXCEPTION 'Phiên bản dịch vụ cũ phải bị chặn';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE 'Dòng dịch vụ đã thay đổi%';
  END;
  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, NULL, actor, existing_id, existing_version - interval '1 second');
    RAISE EXCEPTION 'Phiên bản giá cũ phải bị chặn';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE 'SKU hoặc giá mặc định đã thay đổi%';
  END;

  -- Lỗi cưỡng bức SAU khi INSERT sản phẩm: cả SKU, mapping và audit phải rollback.
  EXECUTE format('ALTER TABLE public.lab_services ADD CONSTRAINT fixture_refuse_third_link CHECK (id <> %L OR product_id IS NULL)', s3);
  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, NULL, actor, p_new_product => draft || '{"sku":"ROLLBACK"}');
    RAISE EXCEPTION 'Không được lưu dở';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  ALTER TABLE public.lab_services DROP CONSTRAINT fixture_refuse_third_link;
  EXECUTE format('ALTER TABLE public.audit_logs ADD CONSTRAINT fixture_refuse_audit CHECK (record_id <> %L)', s3);
  BEGIN
    PERFORM public.link_lab_service_sku(lab, s3, NULL, actor, p_new_product => draft || '{"sku":"AUDIT-ROLLBACK"}');
    RAISE EXCEPTION 'Lỗi audit không được lưu dở';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  ASSERT (SELECT count(*) = 2 FROM public.print_products);
  ASSERT (SELECT product_id IS NULL AND cost_price = 7000 FROM public.lab_services WHERE id = s3);
  ASSERT (SELECT count(*) = 4 FROM public.audit_logs);
END $$;
\ir ../rollback/20261112130000_link_lab_service_sku_down.sql
DO $$ BEGIN
  ASSERT (SELECT count(*) = 2 FROM public.print_products);
  ASSERT (SELECT count(*) = 2 FROM public.lab_services WHERE product_id IS NOT NULL);
END $$;
ROLLBACK;
