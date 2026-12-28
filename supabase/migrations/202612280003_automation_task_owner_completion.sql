create or replace function public.complete_automation_follow_up_task(p_task_id uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $f$
declare v_company_id uuid; v_run_id uuid;
begin
 if auth.uid() is null or p_task_id is null then return false; end if;
 select company_id,source_run_id into v_company_id,v_run_id from public.automation_follow_up_tasks where id=p_task_id and status='pending';
 if not found or not exists(select 1 from public.companies where id=v_company_id and owner_id=auth.uid()) then return false; end if;
 update public.automation_follow_up_tasks set status='completed',updated_at=clock_timestamp() where id=p_task_id and company_id=v_company_id and status='pending';
 if not found then return false; end if;
 insert into public.automation_audit_events(company_id,rule_id,run_id,actor_type,actor_id,event_type,result_code,metadata_redacted)
 select v_company_id,r.rule_id,v_run_id,'user',auth.uid(),'automation.task_completed','completed',jsonb_build_object('task_id',p_task_id)
 from public.automation_runs r where r.id=v_run_id and r.company_id=v_company_id;
 return true;
end $f$;
revoke all on function public.complete_automation_follow_up_task(uuid) from public,anon;
grant execute on function public.complete_automation_follow_up_task(uuid) to authenticated;
comment on function public.complete_automation_follow_up_task(uuid) is 'Only the owning company user can complete a pending internal automation task; completion is audited.';
