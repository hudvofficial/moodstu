-- Only roll back before opt-in. Preserve locked receipts and customer data.
begin;
set local lock_timeout='2s';
lock table galleries, gallery_selection_batches, gallery_selection_batch_items, gallery_filter_jobs in access exclusive mode;
do $$ begin
if exists(select from galleries where proofing_enabled or proof_revision<>0)
or exists(select from gallery_selection_batches where edition is not null)
or exists(select from gallery_selection_batch_items where image_id is null)
then raise exception 'Proof workflow in use. Keep schema and fix forward.'; end if;
end $$;
drop function public.gallery_proof(uuid,text,jsonb);
drop trigger guard_proof_choice on gallery_images;
drop trigger guard_proof_note on gallery_comments;
drop trigger guard_proof_history on gallery_selection_batches;
drop function public.guard_proof_history();
drop function public.guard_proof_draft();
alter table gallery_filter_jobs drop column proof_batch_id;
alter table gallery_selection_batch_items drop constraint gallery_selection_batch_items_image_id_fkey,
alter column image_id set not null, add foreign key(image_id) references gallery_images(id) on delete cascade, drop column instructions;
alter table gallery_selection_batches drop column edition, drop column draft_revision, drop column request_id,
drop column receipt, drop column task_id, drop column acknowledged_at, drop column change_requested_at,
drop column reopen_reason, drop column reopened_by, drop column reopened_at;
alter table galleries drop column proofing_enabled, drop column proof_revision, drop column proof_locked;
notify pgrst,'reload schema';
commit;
