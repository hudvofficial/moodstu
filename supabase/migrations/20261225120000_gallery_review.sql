create table public.gallery_review_log(
 seq bigint generated always as identity primary key,
 batch uuid not null references public.gallery_selection_batches(id),
 actor uuid, audience text not null check(audience in ('po','editor','guest')),
 kind text not null check(kind in ('internal','technical','source','start','proof','release','revise','approve')),
 photo uuid, body text, created_at timestamptz not null default clock_timestamp()
);
create index gallery_review_batch on public.gallery_review_log(batch,seq);
alter table public.gallery_review_log enable row level security;
revoke all on public.gallery_review_log from public,anon,authenticated,service_role;

create function public.record_gallery_sources() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 insert into public.gallery_review_log(batch,actor,audience,kind,photo,body)
 select new.id,new.locked_by,'po','source',(i->>'id')::uuid,i->>'name'
 from jsonb_array_elements(new.receipt->'items') i;
 return new;
end $$;
revoke all on function public.record_gallery_sources() from public,anon,authenticated;
create trigger gallery_source_audit after update of task_id on public.gallery_selection_batches
 for each row when(old.task_id is null and new.task_id is not null and new.edition is not null)
 execute function public.record_gallery_sources();

create function public.gallery_review_v5(p_batch uuid,p_role text,p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 b gallery_selection_batches%rowtype; g galleries%rowtype;
 k text:=p_cmd->>'kind'; msg text:=nullif(btrim(p_cmd->>'body'),'');
 pic uuid:=(p_cmd->>'photo')::uuid; phase text; ver bigint; history jsonb; link text; rounds int;
begin
 select * into strict g from galleries where id=(select gallery_id from gallery_selection_batches where id=p_batch) for update;
 select * into strict b from gallery_selection_batches where id=p_batch and gallery_id=g.id and contract_id=g.contract_id and edition is not null for update;
 if not exists(select 1 from contracts where id=g.contract_id and deleted_at is null and cancelled_at is null and status<>'da_huy')
 then raise exception 'Hợp đồng không hoạt động'; end if;
 if p_role='guest' then
   if p_actor is not null or g.id is distinct from (p_cmd->>'gallery')::uuid then raise exception 'Sai album'; end if;
   perform public.gallery_proof(g.id,'review',jsonb_build_object('access',p_cmd->'access','link',p_cmd->'link','linkVersion',p_cmd->'linkVersion'));
 elsif p_role='editor' then
   perform 1 from work_tasks t join employees e on e.id=t.assigned_to
   where t.id=b.task_id and t.contract_id=b.contract_id and t.status<>'da_huy'
   and e.auth_user_id=p_actor and e.status='active' and e.deleted_at is null for share of t,e;
   if not found then raise exception 'Không còn được phân công'; end if;
 elsif p_role is distinct from 'po' or p_actor is null then raise exception 'Không đủ quyền';
 end if;
 if (b.reopened_at is not null or not g.proof_locked or not g.proofing_enabled or b.change_requested_at is not null)
 and not (p_role='po' and k='read') then raise exception 'Phiếu đã đổi hoặc tạm dừng'; end if;

 select kind,seq into phase,ver from gallery_review_log where batch=b.id and kind in ('start','proof','release','revise','approve') order by seq desc limit 1;
 phase:=coalesce(phase,case when b.acknowledged_at is not null then 'received' else 'waiting' end);
 ver:=coalesce(ver,0);
 if k in ('internal','technical','source') then
   if p_role='guest' or (p_role='editor' and (k<>'technical' or b.acknowledged_at is null))
     or (k='source' and b.task_id is not null)
     or msg is null or length(msg)>1000 or not exists(select 1 from jsonb_array_elements(b.receipt->'items') i where i->>'id'=pic::text)
   then raise exception 'Không thể lưu ghi chú'; end if;
   insert into gallery_review_log(batch,actor,audience,kind,photo,body) values(b.id,p_actor,p_role,k,pic,msg);
 elsif k is distinct from 'read' then
   if ver is distinct from (p_cmd->>'version')::bigint or b.task_id is null or b.acknowledged_at is null
      or not coalesce((
       (p_role='editor' and ((phase in ('received','revise') and k='start') or (phase='start' and k='proof')))
       or (p_role='po' and phase='proof' and k in ('release','revise'))
       or (p_role='guest' and phase='release' and k in ('approve','revise'))
      ),false) then raise exception 'Trạng thái đã thay đổi hoặc không đủ quyền'; end if;
   if k='proof' and (msg is null or length(msg)>500 or msg !~ '^https://drive[.]google[.]com/(drive/folders/|file/d/)[A-Za-z0-9_-]+(/view)?([?][A-Za-z0-9_=&-]+)?$')
     then raise exception 'Cần link tệp hoặc thư mục Google Drive hợp lệ'; end if;
   if k='revise' and (msg is null or length(msg)>1000) then raise exception 'Cần ghi rõ yêu cầu chỉnh sửa'; end if;
   insert into gallery_review_log(batch,actor,audience,kind,body) values(b.id,p_actor,p_role,k,case when k in ('proof','revise') then msg end) returning seq into ver;
   phase:=k;
 end if;
 select count(*) into rounds from gallery_review_log where batch=b.id and kind='proof';
 if p_role<>'guest' or phase in ('release','approve') then
   select body into link from gallery_review_log where batch=b.id and kind='proof' order by seq desc limit 1;
 end if;
 if p_role<>'guest' then
   select jsonb_agg(jsonb_build_object('kind',l.kind,'by',l.audience,'body',l.body,'photo',l.photo,'time',l.created_at,'actor',l.actor) order by seq desc)
    into history from gallery_review_log l where batch=b.id and (p_role='po' or l.kind not in ('source','internal'));
 end if;
 return jsonb_build_object('phase',case when p_role='guest' and link is null then 'waiting' else phase end,
 'version',ver,'round',rounds,'link',link,'events',coalesce(history,'[]'::jsonb));
end $$;
revoke all on function public.gallery_review_v5(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gallery_review_v5(uuid,text,uuid,jsonb) to service_role;
