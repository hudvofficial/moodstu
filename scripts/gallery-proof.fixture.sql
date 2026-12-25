create role anon; create role authenticated; create role service_role;
create table contracts(id uuid primary key,deleted_at timestamptz,cancelled_at timestamptz,status text default 'active');
create table gallery_share_links(id uuid primary key,gallery_id uuid,capability text,status text,access_version integer,expires_at timestamptz);
create table galleries(id uuid primary key,folder_type text,contract_id uuid, selection_limit int,selection_deadline date,status text default 'shared',access_version int default 1,password_hash text default 'test',password text);
create table gallery_images(id uuid primary key,gallery_id uuid, is_selected boolean default false, selected_at timestamptz,file_name text,drive_file_id text,thumbnail_url text,image_url text,sort_order int);
create table gallery_comments(id uuid primary key default gen_random_uuid(),gallery_id uuid,image_id uuid,content text,author_name text,client_identifier text,updated_at timestamptz,unique(image_id,client_identifier),created_at timestamptz default now());
create table contract_events(id uuid primary key,contract_id uuid,deleted_at timestamptz,event_type text);
create table work_tasks(id uuid primary key,event_id uuid,contract_id uuid,work_type text,assigned_to uuid,status text);
create table gallery_filter_jobs(id uuid primary key default gen_random_uuid(),status text);
create table employees(id uuid primary key,auth_user_id uuid,status text,deleted_at timestamptz);
-- MIGRATE
do $$
declare g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); z uuid:=gen_random_uuid();
t uuid:=gen_random_uuid(); ev uuid:=gen_random_uuid(); p jsonb:=jsonb_build_object('access',1,'actor',gen_random_uuid(),'request',gen_random_uuid());
r jsonb; q jsonb;
begin
assert not has_function_privilege('anon','gallery_proof(uuid,text,jsonb)','EXECUTE');
insert into contracts(id) values(c);
insert into galleries(id,contract_id,selection_limit) values(g,c,1);
insert into gallery_images(id,gallery_id,file_name) values(a,g,'a.jpg'),(z,g,'b.jpg');
perform gallery_proof(g,'enable',p);
insert into gallery_share_links values(t,g,'select','active',1,now()-interval '1 minute');
begin
perform gallery_proof(g,'review',p||jsonb_build_object('link',t,'linkVersion',1));
assert false;
exception when raise_exception then null; end;
perform gallery_proof(g,'select',p||jsonb_build_object('image',a,'selected',true,'revision',0));
begin
perform gallery_proof(g,'select',p||jsonb_build_object('image',a,'selected',false,'revision',0));
assert false;
exception when raise_exception then null; end;
perform gallery_proof(g,'note',p||jsonb_build_object('image',a,'revision',1,'client','client','author','test','content','keep'));
assert (select content='keep' from gallery_comments where image_id=a);
begin
update gallery_images set is_selected=true where id=z;
assert false;
exception when raise_exception then null; end;
begin
perform gallery_proof(g,'swap',jsonb_build_object('access',1,'revision',(select proof_revision from galleries where id=g),'out',a,'in',gen_random_uuid()));
assert false;
exception when raise_exception then null; end;
assert (select is_selected from gallery_images where id=a);
perform gallery_proof(g,'swap',jsonb_build_object('access',1,'revision',(select proof_revision from galleries where id=g),'out',a,'in',z));
r:=gallery_proof(g,'review',p);
insert into gallery_comments(gallery_id,image_id,content) values(g,z,'one'),(g,z,'two'),(g,a,'outside');
begin
perform gallery_proof(g,'submit',p||jsonb_build_object('draft',r));
assert false;
exception when raise_exception then null; end;
r:=gallery_proof(g,'review',p);
assert jsonb_array_length(r->'outside')=1;
q:=gallery_proof(g,'submit',p||jsonb_build_object('draft',r));
assert jsonb_array_length(q#>'{items,0,notes}')=2;
assert q->>'batch'=gallery_proof(g,'submit',p||jsonb_build_object('draft',r))->>'batch';
assert (select count(*) from gallery_selection_batches)=1;
begin
update gallery_images set is_selected=false where id=z;
assert false;
exception when raise_exception then null; end;
insert into contract_events values(ev,c,null,'hau_ky');
insert into work_tasks values(t,ev,c,'retouch',gen_random_uuid(),'dang_lam');
p:=p||jsonb_build_object('batch',q->>'batch','task',t);
perform gallery_proof(g,'publish',p);
assert (select task_id=t from gallery_selection_batches);
declare v jsonb; ed uuid:=gen_random_uuid(); bid uuid:=(q->>'batch')::uuid;
begin
 assert not has_function_privilege('authenticated','gallery_review_v5(uuid,text,uuid,jsonb)','EXECUTE');
 assert not has_table_privilege('anon','gallery_review_log','SELECT');
 insert into employees(id,auth_user_id,status) select assigned_to,ed,'active' from work_tasks where id=t;
 assert (select count(*)=1 from gallery_review_log where batch=bid and kind='source');
 update gallery_selection_batches set acknowledged_at=now() where id=bid;
 perform gallery_review_v5(bid,'po',a,jsonb_build_object('kind','internal','photo',z,'body','secret'));
 perform gallery_review_v5(bid,'po',a,jsonb_build_object('kind','technical','photo',z,'body','tech'));
 begin perform gallery_review_v5(bid,'editor',a,'{"kind":"read"}'); assert false; exception when raise_exception then null; end;
 v:=gallery_review_v5(bid,'editor',ed,'{"kind":"start","version":0}');
 assert jsonb_array_length(v->'events')=2 and v::text not like '%secret%';
 for i in 1..2 loop
 v:=gallery_review_v5(bid,'editor',ed,jsonb_build_object('kind','proof','body','https://drive.google.com/drive/folders/ABC','version',v->'version'));
 assert gallery_review_v5(bid,'guest',null,jsonb_build_object('kind','read','access',1,'gallery',g))->>'link' is null;
 begin perform gallery_review_v5(bid,'po',a,'{"kind":"release","version":0}'); assert false; exception when raise_exception then null; end;
 v:=gallery_review_v5(bid,'po',a,jsonb_build_object('kind','release','version',v->'version'));
 begin perform gallery_review_v5(bid,'guest',null,jsonb_build_object('kind','approve','version',v->'version','access',2,'gallery',g)); assert false; exception when raise_exception then null; end;
 v:=gallery_review_v5(bid,'guest',null,jsonb_build_object('kind',case when i=1 then 'revise' else 'approve' end,'body','edit','version',v->'version','access',1,'gallery',g));
 assert jsonb_array_length(v->'events')=0;
 if i=1 then v:=gallery_review_v5(bid,'editor',ed,jsonb_build_object('kind','start','version',v->'version')); end if;
 end loop;
 assert v->>'phase'='approve' and v->>'round'='2';
 raise notice 'PASS V5 assigned editor, note isolation, source audit, guest, stale, two rounds';
end;
perform gallery_proof(g,'request_change',p);
perform gallery_proof(g,'reopen',p||jsonb_build_object('reason','replace'));
perform gallery_proof(g,'swap',jsonb_build_object('access',1,'revision',(select proof_revision from galleries where id=g),'out',z,'in',a));
q:=gallery_proof(g,'submit',p||jsonb_build_object('request',gen_random_uuid(),'draft',gallery_proof(g,'review',p)));
assert q->>'edition'='2';
assert gallery_proof(g,'submit',p)->>'edition'='1';
delete from gallery_images where id=z;
assert (select receipt#>>'{items,0,name}'='b.jpg' from gallery_selection_batches where edition=1);
raise notice 'PASS permissions, quota, atomic swap, stale draft, comments, retry, lock, task, revision, history';
end $$;
