-- Atomically consume a signed review receipt and issue its execution authorization.
-- Both existing security-definer functions run inside one transaction/savepoint.
-- If authorization issuance fails, the receipt ledger insert is rolled back.
create or replace function public.consume_receipt_and_issue_execution_authorization(
  p_owner_user_id uuid,
  p_approval_id text,
  p_receipt_sha256 text,
  p_task_id text,
  p_review_id text,
  p_policy_id text,
  p_attestation_id uuid,
  p_base_sha text,
  p_proposal_sha256 text,
  p_review_record_sha256 text,
  p_path text,
  p_authorization_sha256 text,
  p_scope_snapshot jsonb,
  p_expires_at timestamptz,
  p_reason text,
  p_correlation_id text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
  v_consumption_id uuid;
  v_authorization_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then return null; end if;

  begin
    v_consumption_id := public.consume_platform_development_review_receipt(
      p_owner_user_id,p_approval_id,p_receipt_sha256,p_review_id,p_proposal_sha256
    );
    if v_consumption_id is null then return null; end if;

    v_authorization_id := public.issue_platform_development_agent_execution_authorization(
      p_owner_user_id,p_task_id,p_review_id,p_policy_id,p_attestation_id,p_base_sha,
      p_proposal_sha256,p_review_record_sha256,p_path,p_authorization_sha256,
      p_scope_snapshot,p_expires_at,p_reason,p_correlation_id
    );
    if v_authorization_id is null then
      raise exception 'execution authorization issuance failed' using errcode='P0001';
    end if;
    return v_authorization_id;
  exception when sqlstate 'P0001' then
    -- Roll back the nested block, including receipt consumption, and fail closed.
    return null;
  end;
end;
$function$;

revoke all on function public.consume_receipt_and_issue_execution_authorization(
  uuid,text,text,text,text,text,uuid,text,text,text,text,text,jsonb,timestamptz,text,text
) from public,anon,authenticated;
grant execute on function public.consume_receipt_and_issue_execution_authorization(
  uuid,text,text,text,text,text,uuid,text,text,text,text,text,jsonb,timestamptz,text,text
) to service_role;
comment on function public.consume_receipt_and_issue_execution_authorization(
  uuid,text,text,text,text,text,uuid,text,text,text,text,text,jsonb,timestamptz,text,text
) is 'Atomically consumes a one-time signed review receipt and issues a separate execution authorization; rolls back receipt consumption if issuance fails; never claims or starts a worker.';
