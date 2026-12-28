-- Leased, bounded automation worker; internal tasks only.
alter table public.automation_runs add column trigger_context jsonb not null default '{}'::jsonb
 check(jsonb_typeof(trigger_context)='object' and octet_length(trigger_context::text)<=8192);
alter table public.service_requests add constraint service_requests_id_company_id_key unique(id,company_id);

create table public.automation_follow_up_tasks(
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 service_request_id uuid not null, source_run_id uuid not null, title text not null check(char_length(btrim(title)) between 1 and 160),
 description text check(description is null or char_length(description)<=2000), due_at timestamptz,
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(service_request_id,company_id) references public.service_requests(id,company_id) on delete restrict,
 foreign key(source_run_id,company_id) references public.automation_runs(id,company_id) on delete restrict,
 constraint automation_follow_up_source_run_unique unique(source_run_id));
create index automation_follow_up_company_status_due_idx on public.automation_follow_up_tasks(company_id,status,due_at nulls last,created_at desc);
alter table public.automation_follow_up_tasks enable row level security;
revoke all on public.automation_follow_up_tasks from public,anon,authenticated;
grant select on public.automation_follow_up_tasks to authenticated;
grant all on public.automation_follow_up_tasks to service_role;
create policy automation_follow_up_owner_select on public.automation_follow_up_tasks for select to authenticated
 using(exists(select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));

drop function public.reserve_automation_run(uuid,uuid,integer,text,text);
create function public.reserve_automation_run(p_company_id uuid,p_rule_id uuid,p_rule_version integer,
 p_trigger_event_key text,p_idempotency_key text,p_trigger_context jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;
begin
 if p_company_id is null or p_rule_id is null or p_rule_version is null or p_rule_version<1
 or p_trigger_event_key is null or char_length(btrim(p_trigger_event_key)) not between 1 and 200
 or p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200
 or p_trigger_context is null or jsonb_typeof(p_trigger_context)<>'object' or octet_length(p_trigger_context::text)>8192
 then raise exception 'Invalid automation run reservation' using errcode='22023'; end if;
 if not exists(select 1 from public.automation_control_state where singleton and not global_paused)
 or not exists(select 1 from public.automation_company_controls where company_id=p_company_id and not paused)
 or not exists(select 1 from public.automation_rules where id=p_rule_id and company_id=p_company_id
   and rule_version=p_rule_version and status='active' and action_type='internal.create_follow_up_task') then return null; end if;
 insert into public.automation_runs(company_id,rule_id,rule_version,trigger_event_key,idempotency_key,status,trigger_context)
 values(p_company_id,p_rule_id,p_rule_version,btrim(p_trigger_event_key),btrim(p_idempotency_key),'queued',p_trigger_context)
 on conflict(company_id,rule_id,idempotency_key) do nothing returning id into v_id;
 if v_id is null then select id into v_id from public.automation_runs where company_id=p_company_id and rule_id=p_rule_id and idempotency_key=btrim(p_idempotency_key);
 else insert into public.automation_audit_events(company_id,rule_id,run_id,actor_type,event_type,result_code,metadata_redacted)
 values(p_company_id,p_rule_id,v_id,'worker','automation.run_reserved','queued',jsonb_build_object('rule_version',p_rule_version)); end if;
 return v_id;
end $$;

create function public.claim_automation_run(p_lease_seconds integer default 60)
returns table(run_id uuid,company_id uuid,rule_id uuid,rule_version integer,trigger_context jsonb,action_config jsonb,lease_token uuid,attempt_count integer)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_now timestamptz:=clock_timestamp(); v record; v_action_config jsonb;
begin
 if p_lease_seconds is null or p_lease_seconds not between 15 and 300 then raise exception 'Invalid lease duration' using errcode='22023'; end if;
 if not exists(select 1 from public.automation_control_state where singleton and not global_paused) then return; end if;
 update public.automation_runs r set status='permanent_error',lease_token=null,lease_expires_at=null,
 finished_at=v_now,updated_at=v_now,error_code='attempt_limit'
 where r.status='running' and r.lease_expires_at<=v_now and r.attempt_count>=3
 and exists(select 1 from public.automation_company_controls cc where cc.company_id=r.company_id and not cc.paused)
 and exists(select 1 from public.automation_rules ar where ar.id=r.rule_id and ar.status='active');
 select r.id,r.company_id,r.rule_id,r.rule_version,r.trigger_context,ar.action_config
 into v from public.automation_runs r join public.automation_rules ar on ar.id=r.rule_id and ar.company_id=r.company_id
 join public.automation_company_controls cc on cc.company_id=r.company_id and not cc.paused
 where ar.status='active' and ar.action_type='internal.create_follow_up_task' and ((r.status in ('queued','retryable_error') and r.next_attempt_at<=v_now and r.attempt_count<3)
 or (r.status='running' and r.lease_expires_at<=v_now and r.attempt_count<3))
 order by r.next_attempt_at,r.created_at for update of r skip locked limit 1;
 if not found then return; end if;
 v_action_config:=v.action_config;
 update public.automation_runs r set status='running',attempt_count=r.attempt_count+1,lease_token=gen_random_uuid(),
 lease_expires_at=v_now+make_interval(secs=>p_lease_seconds),started_at=coalesce(r.started_at,v_now),updated_at=v_now,error_code=null
 where r.id=v.id returning r.id,r.company_id,r.rule_id,r.rule_version,r.trigger_context,v_action_config,r.lease_token,r.attempt_count
 into run_id,company_id,rule_id,rule_version,trigger_context,action_config,lease_token,attempt_count;
 insert into public.automation_audit_events(company_id,rule_id,run_id,actor_type,event_type,result_code,metadata_redacted)
 values(company_id,rule_id,run_id,'worker','automation.run_claimed','running',jsonb_build_object('attempt_count',attempt_count));
 return next;
end $$;

create function public.complete_automation_run(p_run_id uuid,p_lease_token uuid,p_title text,p_description text default null,p_due_at timestamptz default null)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.automation_runs%rowtype; req uuid; task uuid;
begin
 if p_run_id is null or p_lease_token is null or p_title is null or char_length(btrim(p_title)) not between 1 and 160
 or (p_description is not null and char_length(p_description)>2000) then raise exception 'Invalid completion' using errcode='22023'; end if;
 select * into v from public.automation_runs where id=p_run_id for update;
 if not found or v.status<>'running' or v.lease_token<>p_lease_token or v.lease_expires_at<=clock_timestamp()
 or not exists(select 1 from public.automation_control_state where singleton and not global_paused)
 or not exists(select 1 from public.automation_company_controls where company_id=v.company_id and not paused)
 or not exists(select 1 from public.automation_rules where id=v.rule_id and company_id=v.company_id and status='active' and action_type='internal.create_follow_up_task') then return null; end if;
 begin req:=(v.trigger_context->>'service_request_id')::uuid;
 exception when others then raise exception 'Invalid service request context' using errcode='22023'; end;
 if req is null or not exists(select 1 from public.service_requests where id=req and company_id=v.company_id)
 then raise exception 'Service request not found in company' using errcode='23503'; end if;
 insert into public.automation_follow_up_tasks(company_id,service_request_id,source_run_id,title,description,due_at)
 values(v.company_id,req,v.id,btrim(p_title),p_description,p_due_at) on conflict(source_run_id) do nothing returning id into task;
 if task is null then select id into task from public.automation_follow_up_tasks where source_run_id=v.id; end if;
 update public.automation_runs set status='succeeded',lease_token=null,lease_expires_at=null,finished_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=v.id;
 insert into public.automation_audit_events(company_id,rule_id,run_id,actor_type,event_type,result_code,metadata_redacted)
 values(v.company_id,v.rule_id,v.id,'worker','automation.run_completed','succeeded',jsonb_build_object('task_id',task));
 return task;
end $$;

create function public.fail_automation_run(p_run_id uuid,p_lease_token uuid,p_error_code text,p_retryable boolean)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.automation_runs%rowtype; new_status text;
begin
 if p_run_id is null or p_lease_token is null or p_error_code is null or p_error_code !~ '^[a-z0-9_]{1,64}$' or p_retryable is null
 then raise exception 'Invalid failure report' using errcode='22023'; end if;
 select * into v from public.automation_runs where id=p_run_id for update;
 if not found or v.status<>'running' or v.lease_token<>p_lease_token or v.lease_expires_at<=clock_timestamp() then return null; end if;
 new_status:=case when p_retryable and v.attempt_count<3 then 'retryable_error' else 'permanent_error' end;
 update public.automation_runs set status=new_status,error_code=p_error_code,lease_token=null,lease_expires_at=null,
 next_attempt_at=case when new_status='retryable_error' then clock_timestamp()+case when v.attempt_count=1 then interval '1 minute' else interval '5 minutes' end else next_attempt_at end,
 finished_at=case when new_status='permanent_error' then clock_timestamp() else null end,updated_at=clock_timestamp() where id=v.id;
 insert into public.automation_audit_events(company_id,rule_id,run_id,actor_type,event_type,result_code,metadata_redacted)
 values(v.company_id,v.rule_id,v.id,'worker','automation.run_failed',new_status,jsonb_build_object('attempt_count',v.attempt_count,'error_code',p_error_code));
 return new_status;
end $$;

revoke all on function public.reserve_automation_run(uuid,uuid,integer,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.claim_automation_run(integer) from public,anon,authenticated;
revoke all on function public.complete_automation_run(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.fail_automation_run(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.reserve_automation_run(uuid,uuid,integer,text,text,jsonb) to service_role;
grant execute on function public.claim_automation_run(integer) to service_role;
grant execute on function public.complete_automation_run(uuid,uuid,text,text,timestamptz) to service_role;
grant execute on function public.fail_automation_run(uuid,uuid,text,boolean) to service_role;
comment on table public.automation_follow_up_tasks is 'Tenant-scoped internal tasks created idempotently by automation workers; no external communications.';
