import { createSecondExecutionApprovalHandler } from "./second_execution_approval_handler.ts";
import { assert } from "https://deno.land/std@0.224.0/assert/mod.ts";

const ownerId="11111111-1111-4111-8111-111111111111";
const key="test-only-second-execution-approval-key-0123456789";
const env:Record<string,string>={APP_ALLOWED_ORIGINS:"https://app.example.test",
  PLATFORM_SECOND_EXECUTION_APPROVAL_ENABLED:"true",SUPABASE_URL:"https://project.supabase.co",
  SUPABASE_ANON_KEY:"anon-test",SUPABASE_SERVICE_ROLE_KEY:"service-test",
  PLATFORM_APPROVAL_SIGNING_KEY:key,PLATFORM_AUTONOMY_POLICY_SIGNING_KEY:"test-policy-signing-key-0123456789"};

function request(body:unknown, authorization="Bearer synthetic-owner-jwt") {
  return new Request("https://project.supabase.co/functions/v1/platform-second-execution-approval",{
    method:"POST",headers:{Authorization:authorization,Origin:"https://app.example.test","Content-Type":"application/json"},
    body:JSON.stringify(body),
  });
}
function receipt(ownerSubject=ownerId) {
  return {version:1,approvalVerified:true,approvalConsumed:true,reviewId:"REV-AGENT-001",
    approvalId:"APR-0123456789ABCDEF0123456789ABCDEF",proposalSha256:"a".repeat(64),
    diffSha256:"b".repeat(64),repository:"ikerato/Autonomiq",branch:"feature/auth-recovery-test",
    baseSha:"c".repeat(40),path:"tests/example.test.ts",ownerSubject,consumedAt:1800000000000,
    signature:"0".repeat(64)};
}
function deps(overrides:Record<string,unknown>={}) {
  const calls:string[]=[];
  return {calls,dependencies:{
    env:(name:string)=>env[name],
    now:()=>1800000000000,
    crypto,
    createUserClient:()=>({auth:{getUser:async()=>({data:{user:{id:ownerId}},error:null})}}),
    createAdmin:()=>({
      from:(table:string)=>{
        const query:any={select:(columns:string)=>{calls.push("select:"+table+":"+columns);return query;},
          eq:()=>query,is:()=>query,maybeSingle:async()=>({data:{user_id:ownerId},error:null})};
        return query;
      },
      rpc:async(name:string)=>{calls.push("rpc:"+name);return {data:null,error:null};},
    }),
    ...overrides,
  }};
}
Deno.test("second execution approval is disabled by default and fails closed before dependencies",async()=>{
  const f=deps({env:(name:string)=>name==="APP_ALLOWED_ORIGINS"?"https://app.example.test":undefined});
  const response=await createSecondExecutionApprovalHandler(f.dependencies as any)(
    request({action:"authorize_execution",consumptionReceipt:receipt(),reason:"approved isolated task"}));
  assert(response.status===503);
  assert(f.calls.length===0);
});
Deno.test("second execution approval rejects client-supplied authorization claims",async()=>{
  const f=deps();
  const response=await createSecondExecutionApprovalHandler(f.dependencies as any)(
    request({action:"authorize_execution",consumptionReceipt:receipt(),reason:"approved isolated task",
      ownerId,policyId:"attacker-policy",executionAllowed:true}));
  assert(response.status===400);
  assert(f.calls.length===0);
});
Deno.test("second execution approval rejects an invalid receipt signature before private reads",async()=>{
  const f=deps();
  const response=await createSecondExecutionApprovalHandler(f.dependencies as any)(
    request({action:"authorize_execution",consumptionReceipt:receipt(),reason:"approved isolated task"}));
  assert(response.status===401);
  assert(f.calls.includes("select:platform_memberships:user_id"));
  assert(!f.calls.some(x=>x.startsWith("select:platform_development_proposal_reviews")));
  assert(!f.calls.some(x=>x.startsWith("rpc:")));
});
Deno.test("second execution approval revalidates the canonical stored review record",async()=>{
  const r=receipt();
  const unsigned={...r};delete (unsigned as any).signature;
  const cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(key),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  r.signature=Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,
    new TextEncoder().encode(JSON.stringify(unsigned)))),b=>b.toString(16).padStart(2,"0")).join("");
  const f=deps();
  const response=await createSecondExecutionApprovalHandler(f.dependencies as any)(
    request({action:"authorize_execution",consumptionReceipt:r,reason:"approved isolated task"}));
  assert(response.status===409);
  assert(f.calls.some(x=>x.startsWith("select:platform_development_proposal_reviews")));
  assert(!f.calls.some(x=>x.startsWith("select:platform_autonomy_policies")));
  assert(!f.calls.some(x=>x.startsWith("rpc:")));
});
Deno.test("second execution approval rejects a receipt bound to another owner",async()=>{
  const r=receipt("22222222-2222-4222-8222-222222222222");
  const unsigned={...r};delete (unsigned as any).signature;
  const cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(key),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  r.signature=Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,
    new TextEncoder().encode(JSON.stringify(unsigned)))),b=>b.toString(16).padStart(2,"0")).join("");
  const f=deps();
  const response=await createSecondExecutionApprovalHandler(f.dependencies as any)(
    request({action:"authorize_execution",consumptionReceipt:r,reason:"approved isolated task"}));
  assert(response.status===403);
  assert(!f.calls.some(x=>x.startsWith("select:platform_development_proposal_reviews")));
  assert(!f.calls.some(x=>x.startsWith("rpc:")));
});
