create or replace function public.get_automation_control_status(p_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $f$
declare v_global_paused boolean; v_company_paused boolean;
begin
 if auth.uid() is null or p_company_id is null or not exists(select 1 from public.companies where id=p_company_id and owner_id=auth.uid()) then return null; end if;
 select coalesce((select global_paused from public.automation_control_state where singleton=true),true) into v_global_paused;
 select coalesce((select paused from public.automation_company_controls where company_id=p_company_id),true) into v_company_paused;
 return jsonb_build_object('global_paused',v_global_paused,'company_paused',v_company_paused);
end $f$;

create or replace function public.set_automation_company_pause(p_company_id uuid,p_paused boolean)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $f$
begin
 if auth.uid() is null or p_company_id is null or p_paused is null then return false; end if;
 if not exists(select 1 from public.companies where id=p_company_id and owner_id=auth.uid()) then return false; end if;
 if not p_paused and coalesce((select global_paused from public.automation_control_state where singleton=true),true) then return false; end if;
 insert into public.automation_company_controls(company_id,paused,updated_by,updated_at)
 values(p_company_id,p_paused,auth.uid(),clock_timestamp())
 on conflict(company_id) do update set paused=excluded.paused,updated_by=auth.uid(),updated_at=clock_timestamp();
 insert into public.automation_audit_events(company_id,actor_type,actor_id,event_type,result_code,metadata_redacted)
 values(p_company_id,'user',auth.uid(),
   case when p_paused then 'automation.company_paused' else 'automation.company_unpaused' end,
   case when p_paused then 'paused' else 'unpaused' end,'{}'::jsonb);
 return true;
end $f$;

revoke all on function public.get_automation_control_status(uuid) from public,anon;
revoke all on function public.set_automation_company_pause(uuid,boolean) from public,anon;
grant execute on function public.get_automation_control_status(uuid) to authenticated;
grant execute on function public.set_automation_company_pause(uuid,boolean) to authenticated;
comment on function public.set_automation_company_pause(uuid,boolean) is 'Allows the owning company user to pause or unpause only their own company; the global emergency pause remains independent.';
