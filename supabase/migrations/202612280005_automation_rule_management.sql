-- Owner-managed rule definitions. No provider actions are permitted in this phase.
revoke insert,update,delete on table public.automation_rules from authenticated;
grant select on table public.automation_rules to authenticated;

create or replace function public.save_automation_rule(
 p_company_id uuid,p_rule_id uuid,p_name text,p_description text,p_trigger_type text,
 p_conditions jsonb,p_action_config jsonb,p_status text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid; v_created boolean:=false; v_existing public.automation_rules%rowtype;
begin
 if auth.uid() is null or p_company_id is null
 or not exists(select 1 from public.companies where id=p_company_id and owner_id=auth.uid()) then
   return null;
 end if;
 if p_name is null or char_length(btrim(p_name)) not between 1 and 120
 or (p_description is not null and char_length(p_description)>1000)
 or p_trigger_type is null or p_trigger_type not in ('request.created','request.updated')
 or p_status is null or p_status not in ('draft','active','paused','archived')
 or p_conditions is null or jsonb_typeof(p_conditions)<>'object' or octet_length(p_conditions::text)>8192
 or p_action_config is null or jsonb_typeof(p_action_config)<>'object' or octet_length(p_action_config::text)>8192
 then raise exception 'Invalid automation rule definition' using errcode='22023'; end if;

 if (p_conditions - 'status_in' - 'priority_in') <> '{}'::jsonb then
   raise exception 'Unsupported automation condition' using errcode='22023';
 end if;
 if p_conditions ? 'status_in' then
   if jsonb_typeof(p_conditions->'status_in') is distinct from 'array' then
     raise exception 'Invalid request status condition' using errcode='22023';
   end if;
   if jsonb_array_length(p_conditions->'status_in') not between 1 and 4
   or exists(select 1 from jsonb_array_elements_text(p_conditions->'status_in') x
     where x not in ('pending','in_progress','completed','cancelled')) then
     raise exception 'Invalid request status condition' using errcode='22023';
   end if;
 end if;
 if p_conditions ? 'priority_in' then
   if jsonb_typeof(p_conditions->'priority_in') is distinct from 'array' then
     raise exception 'Invalid request priority condition' using errcode='22023';
   end if;
   if jsonb_array_length(p_conditions->'priority_in') not between 1 and 3
   or exists(select 1 from jsonb_array_elements_text(p_conditions->'priority_in') x
     where x not in ('low','medium','high')) then
     raise exception 'Invalid request priority condition' using errcode='22023';
   end if;
 end if;
 if (p_action_config - 'title' - 'description') <> '{}'::jsonb
 or jsonb_typeof(p_action_config->'title') is distinct from 'string'
 or char_length(btrim(p_action_config->>'title')) not between 1 and 160
 or (p_action_config ? 'description' and
   (jsonb_typeof(p_action_config->'description') not in ('string','null')
    or char_length(p_action_config->>'description')>2000))
 then raise exception 'Invalid internal task action' using errcode='22023'; end if;

 if p_rule_id is null then
   insert into public.automation_rules(company_id,name,description,trigger_type,trigger_config,conditions,
     action_type,action_config,status,requires_approval,created_by,updated_by)
   values(p_company_id,btrim(p_name),nullif(btrim(coalesce(p_description,'')),''),p_trigger_type,'{}'::jsonb,
     p_conditions,'internal.create_follow_up_task',p_action_config,p_status,false,auth.uid(),auth.uid())
   returning id into v_id;
   v_created:=true;
 else
   select * into v_existing from public.automation_rules
    where id=p_rule_id and company_id=p_company_id for update;
   if not found or v_existing.status='archived' then return null; end if;
   update public.automation_rules set name=btrim(p_name),
     description=nullif(btrim(coalesce(p_description,'')),''),
     trigger_type=p_trigger_type,trigger_config='{}'::jsonb,conditions=p_conditions,
     action_type='internal.create_follow_up_task',action_config=p_action_config,
     status=p_status,requires_approval=false,rule_version=rule_version+1,
     updated_by=auth.uid(),updated_at=clock_timestamp()
    where id=p_rule_id and company_id=p_company_id returning id into v_id;
 end if;
 insert into public.automation_audit_events(company_id,rule_id,actor_type,actor_id,event_type,result_code,metadata_redacted)
 values(p_company_id,v_id,'user',auth.uid(),
   case when v_created then 'automation.rule_created' else 'automation.rule_updated' end,
   p_status,jsonb_build_object('trigger_type',p_trigger_type,'rule_version',
    (select rule_version from public.automation_rules where id=v_id and company_id=p_company_id)));
 return v_id;
end $$;

revoke all on function public.save_automation_rule(uuid,uuid,text,text,text,jsonb,jsonb,text) from public,anon;
grant execute on function public.save_automation_rule(uuid,uuid,text,text,text,jsonb,jsonb,text) to authenticated;
comment on function public.save_automation_rule(uuid,uuid,text,text,text,jsonb,jsonb,text) is
 'Owner-only validated rule editor. Supports request status/priority filters and internal follow-up task actions only.';
