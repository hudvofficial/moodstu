-- Rollback app trước. Giữ toàn bộ SKU, mapping và audit đã nhập hợp lệ.
DROP FUNCTION IF EXISTS public.link_lab_service_sku(uuid, uuid, timestamptz, uuid, uuid, timestamptz, jsonb);
