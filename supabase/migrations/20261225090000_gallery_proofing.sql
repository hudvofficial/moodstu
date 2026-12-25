-- Existing galleries keep the legacy flow until explicitly enabled.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';
alter table public.galleries
  add column proofing_enabled boolean not null default false,
  add column proof_revision bigint not null default 0,
  add column proof_locked boolean not null default false;
alter table public.gallery_selection_batches
  add column edition integer,
  add column draft_revision bigint,
  add column request_id uuid,
  add column receipt jsonb,
  add column task_id uuid references public.work_tasks(id) on delete restrict,
  add column acknowledged_at timestamptz,
  add column change_requested_at timestamptz,
  add column reopen_reason text,
  add column reopened_by uuid,
  add column reopened_at timestamptz,
  add unique(gallery_id, edition),
  add unique(gallery_id, draft_revision),
  add unique(gallery_id, request_id);
alter table public.gallery_filter_jobs add column proof_batch_id uuid references public.gallery_selection_batches(id);
create unique index proof_one_drive_worker on public.gallery_filter_jobs(proof_batch_id)
  where proof_batch_id is not null and status='processing';
-- The receipt preserves original ids and names even after a Drive resync.
alter table public.gallery_selection_batch_items
  alter column image_id drop not null,
  drop constraint gallery_selection_batch_items_image_id_fkey,
  add foreign key(image_id) references public.gallery_images(id) on delete set null,
  add column instructions jsonb;
create function public.guard_proof_history() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.edition is not null then
    if tg_op='DELETE' then raise exception 'Bản chốt cần được lưu trữ'; end if;
    if (old.receipt,old.edition,old.gallery_id,old.contract_id,old.draft_revision,old.request_id,old.selected_count)
       is distinct from (new.receipt,new.edition,new.gallery_id,new.contract_id,new.draft_revision,new.request_id,new.selected_count)
    then raise exception 'Không thể thay đổi nội dung bản chốt'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger guard_proof_history before update or delete on public.gallery_selection_batches
for each row execute function public.guard_proof_history();

create function public.guard_proof_draft() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare g galleries%rowtype; gid uuid; selecting boolean:=false;
begin
  gid:=case when tg_op='DELETE' then old.gallery_id else new.gallery_id end;
  if tg_table_name='gallery_images' then
    if tg_op='UPDATE' and new.is_selected is not distinct from old.is_selected then return new; end if;
    if tg_op='INSERT' and not coalesce(new.is_selected,false) then return new; end if;
    selecting:=new.is_selected;
  end if;
  select * into g from galleries where id=gid and proofing_enabled for update;
  if found then
    if g.proof_locked then raise exception 'Danh sách đã chốt. Vui lòng yêu cầu mở lại.'; end if;
    if g.selection_deadline::date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Đã hết hạn chọn ảnh'; end if;
    if selecting and (select count(*) from gallery_images where gallery_id=gid and is_selected)>=g.selection_limit
    then raise exception 'Đã đủ số ảnh trong gói. Hãy đổi ảnh.'; end if;
    update galleries set proof_revision=proof_revision+1 where id=gid;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger guard_proof_choice before insert or update of is_selected on public.gallery_images
for each row execute function public.guard_proof_draft();
create trigger guard_proof_note before insert or delete or update on public.gallery_comments
for each row execute function public.guard_proof_draft();

create function public.gallery_proof(p_gallery uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  g galleries%rowtype; b gallery_selection_batches%rowtype; items jsonb; draft jsonb;
  req uuid:=(p_payload->>'request')::uuid; actor uuid:=(p_payload->>'actor')::uuid;
  target uuid:=(p_payload->>'task')::uuid; n int; version_no int; stamp timestamptz:=clock_timestamp();
begin
  select * into strict g from galleries where id=p_gallery for update;
  if not exists(select 1 from contracts where id=g.contract_id and deleted_at is null and cancelled_at is null and status<>'da_huy')
  then raise exception 'Hợp đồng không hoạt động'; end if;
  if p_action='enable' and actor is not null then
    if g.folder_type='da_sua' then raise exception 'Không bật chọn trên bộ giao thành phẩm'; end if;
    if g.selection_limit is null or coalesce(nullif(g.password_hash,''),nullif(g.password,'')) is null
      then raise exception 'Cần đặt mật khẩu và hạn mức trước khi bật chốt ảnh'; end if;
    update galleries set proofing_enabled=true where id=g.id;
    return jsonb_build_object('enabled',true);
  end if;
  if not g.proofing_enabled then raise exception 'Chưa bật chốt ảnh'; end if;
  select * into b from gallery_selection_batches where gallery_id=g.id and edition is not null order by edition desc limit 1;
  if p_action='staff' and actor is not null then
    return jsonb_build_object('batch',to_jsonb(b),'locked',g.proof_locked,'revision',g.proof_revision);
  end if;
  if p_action='publish' and actor is not null and g.proof_locked and b.id=(p_payload->>'batch')::uuid then
    if b.task_id=target then return b.receipt; end if;
    if b.task_id is not null or b.change_requested_at is not null then raise exception 'Bản đang giao hoặc cần rà lại'; end if;
    if not exists(select 1 from work_tasks t join contract_events e on e.id=t.event_id
      where t.id=target and t.contract_id=g.contract_id and e.contract_id=g.contract_id and e.deleted_at is null
      and e.event_type='hau_ky' and t.work_type in ('retouch','hau_ky_anh') and t.assigned_to is not null
      and t.status not in ('da_huy','hoan_thanh') for update of t)
      then raise exception 'Công việc hậu kỳ không phù hợp'; end if;
    if exists(select 1 from jsonb_array_elements(b.receipt->'items') x
      left join gallery_images i on i.id=(x->>'id')::uuid and i.gallery_id=g.id
      where i.id is null or i.file_name is distinct from x->>'name' or i.drive_file_id is distinct from x->>'drive')
      then raise exception 'Nguồn ảnh thay đổi. Cần đối chiếu lại.'; end if;
    update gallery_selection_batches set task_id=target,status='studio_locked',locked_at=stamp,locked_by=actor where id=b.id;
    return b.receipt;
  end if;
  if p_action='reopen' and actor is not null and g.proof_locked and b.id=(p_payload->>'batch')::uuid
      and length(trim(p_payload->>'reason'))>0 then
    update gallery_selection_batches set reopened_at=stamp,reopened_by=actor,reopen_reason=p_payload->>'reason' where id=b.id;
    update galleries set proof_locked=false,proof_revision=proof_revision+1 where id=g.id;
    return jsonb_build_object('locked',false);
  end if;
  if g.status is distinct from 'shared' or g.access_version is distinct from (p_payload->>'access')::int
    or coalesce(nullif(g.password_hash,''),nullif(g.password,'')) is null
    then raise exception 'Quyền chọn đã thay đổi'; end if;
  if p_payload->>'link' is not null and not exists (
    select 1 from gallery_share_links where id=(p_payload->>'link')::uuid and gallery_id=g.id
      and capability='select' and status='active' and access_version=(p_payload->>'linkVersion')::integer
      and (expires_at is null or expires_at>now()) for share
  ) then raise exception 'Link chọn đã hết hiệu lực'; end if;
  if p_action='request_change' and g.proof_locked and b.id=(p_payload->>'batch')::uuid then
    update gallery_selection_batches set change_requested_at=coalesce(change_requested_at,stamp) where id=b.id;
    return b.receipt||jsonb_build_object('requested',true);
  end if;
  if p_action not in ('review','submit','swap','select','note') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_action='submit' and req is not null then
    select receipt into draft from gallery_selection_batches where gallery_id=g.id and request_id=req;
    if found then return draft; end if;
  end if;
  if g.proof_locked then
    if p_action in ('swap','select','note') then raise exception 'Danh sách đã chốt'; end if;
    return b.receipt||jsonb_build_object('requested',b.change_requested_at is not null,'assigned',b.task_id is not null);
  end if;
  if g.selection_limit is null then raise exception 'Chưa xác định hạn mức'; end if;
  if p_action<>'review' and g.selection_deadline::date < (now() at time zone 'Asia/Ho_Chi_Minh')::date
    then raise exception 'Đã hết hạn chọn ảnh'; end if;
  if p_action in ('select','swap','note') and (p_payload->>'revision')::bigint is distinct from g.proof_revision then
    raise exception 'Danh sách đã thay đổi trên thiết bị khác. Hãy tải lại album.';
  end if;
  if p_action in ('select','note') then
    if not exists(select 1 from gallery_images where gallery_id=g.id and id=(p_payload->>'image')::uuid
      and file_name !~* '\.(arw|cr2|cr3|nef|raf|dng|rw2|orf|pef)$') then raise exception 'Ảnh không thuộc bộ được chọn'; end if;
    if p_action='select' then
      update gallery_images set is_selected=(p_payload->>'selected')::boolean,
        selected_at=case when (p_payload->>'selected')::boolean then stamp end
        where gallery_id=g.id and id=(p_payload->>'image')::uuid;
    else
      if nullif(trim(p_payload->>'client'),'') is null or length(p_payload->>'content')>500 then raise exception 'Ghi chú không hợp lệ'; end if;
      if trim(p_payload->>'content')='' then
        delete from gallery_comments where gallery_id=g.id and image_id=(p_payload->>'image')::uuid
          and client_identifier=p_payload->>'client';
      else
        insert into gallery_comments(gallery_id,image_id,client_identifier,content,author_name,updated_at)
          values(g.id,(p_payload->>'image')::uuid,p_payload->>'client',trim(p_payload->>'content'),left(p_payload->>'author',50),stamp)
          on conflict(image_id,client_identifier) do update set content=excluded.content,author_name=excluded.author_name,updated_at=stamp;
      end if;
    end if;
    return jsonb_build_object('revision',(select proof_revision from galleries where id=g.id),
      'count',(select count(*) from gallery_images where gallery_id=g.id and is_selected));
  end if;
  if p_action='swap' then
    update gallery_images set is_selected=false,selected_at=null
      where id=(p_payload->>'out')::uuid and gallery_id=g.id and is_selected;
    if not found then raise exception 'Ảnh đã thay đổi'; end if;
    update gallery_images set is_selected=true,selected_at=stamp
      where id=(p_payload->>'in')::uuid and gallery_id=g.id and not coalesce(is_selected,false)
      and file_name !~* '\.(arw|cr2|cr3|nef|raf|dng|rw2|orf|pef)$';
    if not found then raise exception 'Không thể thay ảnh'; end if;
    return jsonb_build_object('swapped',true);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.file_name,'drive',i.drive_file_id,
    'thumb',coalesce(i.thumbnail_url,i.image_url),'notes',coalesce((select jsonb_agg(c.content order by c.created_at,c.id)
      from gallery_comments c where c.gallery_id=g.id and c.image_id=i.id),'[]'::jsonb))
    order by i.sort_order,i.id),'[]'::jsonb) into items from gallery_images i
    where i.gallery_id=g.id and i.is_selected and i.file_name !~* '\.(arw|cr2|cr3|nef|raf|dng|rw2|orf|pef)$';
  n:=jsonb_array_length(items);
  if n<>(select count(*) from gallery_images where gallery_id=g.id and is_selected) then raise exception 'Có ảnh cần studio đối chiếu'; end if;
  draft:=jsonb_build_object('items',items,'revision',g.proof_revision,'limit',g.selection_limit,'deadline',g.selection_deadline,
    'outside',coalesce((select jsonb_agg(distinct i.file_name) from gallery_images i join gallery_comments c on c.image_id=i.id
      where i.gallery_id=g.id and not coalesce(i.is_selected,false) and i.file_name !~* '\.(arw|cr2|cr3|nef|raf|dng|rw2|orf|pef)$'),'[]'::jsonb));
  if p_action='review' then return draft; end if;
  if n=0 or n>g.selection_limit or req is null or p_payload->'draft' is distinct from draft then
    raise exception 'Danh sách đã thay đổi. Hãy xem lại trước khi gửi.'; end if;
  version_no:=coalesce(b.edition,0)+1;
  draft:=(draft-'outside')||jsonb_build_object('batch',gen_random_uuid(),'edition',version_no,'sent',stamp);
  insert into gallery_selection_batches(id,gallery_id,contract_id,status,selected_count,edition,draft_revision,request_id,receipt)
    values((draft->>'batch')::uuid,g.id,g.contract_id,'client_submitted',n,version_no,g.proof_revision,req,draft);
  insert into gallery_selection_batch_items(batch_id,image_id,file_name,drive_file_id,sort_order,instructions)
    select (draft->>'batch')::uuid,(x->>'id')::uuid,x->>'name',x->>'drive',ord,x->'notes'
    from jsonb_array_elements(items) with ordinality a(x,ord);
  update galleries set proof_locked=true where id=g.id;
  return draft;
end $$;
revoke all on function public.gallery_proof(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gallery_proof(uuid,text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
