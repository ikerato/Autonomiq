import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { verifyStoredPolicy } from "./autonomy_policy_handler.ts";
import { validateStoredReview } from "./owner_approval_handler.ts";

type Query = PromiseLike<{ data: any; error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  is(column: string, value: null): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type AdminClient = {
  from(table: string): Query;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: any }>;
};
type UserClient = { auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> } };
export type SecondExecutionApprovalDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): UserClient;
  createAdmin(url: string, key: string): AdminClient;
  now?: () => number;
  crypto?: Crypto;
};
const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SHA40 = /^[a-f0-9]{40}$/;
const SHA64 = /^[a-f0-9]{64}$/;
const RECEIPT_KEYS = ["version","approvalVerified","approvalConsumed","reviewId","approvalId","proposalSha256","diffSha256","repository","branch","baseSha","path","ownerSubject","consumedAt","signature"];
function json(body: unknown, status: number, headers: Record<string,string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}
function hex(bytes: Uint8Array) { return Array.from(bytes, b => b.toString(16).padStart(2,"0")).join(""); }
function safePath(path: unknown): path is string {
  return typeof path === "string" && /^(docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+$/.test(path) &&
    !/(^|\/)(\.|\.\.|\.git|\.env|secrets?|credentials)(\/|$)/.test(path);
}
async function digest(value: string, cryptoImpl: Crypto) {
  return hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function verifyReceipt(receipt: any, key: string, cryptoImpl: Crypto) {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
      Object.keys(receipt).length !== RECEIPT_KEYS.length ||
      Object.keys(receipt).some(k => !RECEIPT_KEYS.includes(k)) ||
      RECEIPT_KEYS.some(k => !Object.prototype.hasOwnProperty.call(receipt,k)) ||
      receipt.version !== 1 || receipt.approvalVerified !== true || receipt.approvalConsumed !== true ||
      typeof receipt.reviewId !== "string" || !/^REV-[A-Z0-9-]{3,48}$/.test(receipt.reviewId) ||
      typeof receipt.approvalId !== "string" || !/^APR-[A-F0-9]{32}$/.test(receipt.approvalId) ||
      !SHA64.test(receipt.proposalSha256 ?? "") || !SHA64.test(receipt.diffSha256 ?? "") ||
      receipt.repository !== REPOSITORY || receipt.branch !== BRANCH ||
      !SHA40.test(receipt.baseSha ?? "") || !safePath(receipt.path) ||
      !UUID.test(receipt.ownerSubject ?? "") || !Number.isSafeInteger(receipt.consumedAt) ||
      !SHA64.test(receipt.signature ?? "")) return false;
  const unsigned = { ...receipt }; delete unsigned.signature;
  const cryptoKey = await cryptoImpl.subtle.importKey("raw", new TextEncoder().encode(key),
    { name:"HMAC", hash:"SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(receipt.signature.match(/.{2}/g).map((part: string) => parseInt(part,16)));
  return await cryptoImpl.subtle.verify("HMAC", cryptoKey, signature, new TextEncoder().encode(JSON.stringify(unsigned)));
}
async function readJson(request: Request) {
  if (!request.body) return null;
  const reader=request.body.getReader(), chunks:Uint8Array[]=[]; let total=0;
  try { while(true) { const p=await reader.read(); if(p.done) break; total+=p.value.byteLength;
    if(total>24*1024) { await reader.cancel(); return null; } chunks.push(p.value); } }
  catch { return null; } finally { reader.releaseLock(); }
  try { const bytes=new Uint8Array(total); let offset=0; for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); } catch { return null; }
}
export function createSecondExecutionApprovalHandler(deps: SecondExecutionApprovalDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins=parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors=buildCorsHeaders(request,origins);
    const respond=(body:unknown,status=200)=>json(body,status,cors);
    if(request.method==="OPTIONS") return new Response("ok",{headers:cors});
    if(origins.length===0) return respond({error:"Allowed origins are not configured"},503);
    if(request.method!=="POST") return respond({error:"Method not allowed"},405);
    const origin=request.headers.get("Origin");
    if(origin && !origins.includes(origin)) return respond({error:"Origin not allowed"},403);
    if(deps.env("PLATFORM_SECOND_EXECUTION_APPROVAL_ENABLED")!=="true")
      return respond({error:"Second execution approval is disabled"},503);
    const body=await readJson(request);
    if(!body || typeof body!=="object" || Array.isArray(body) ||
       Object.keys(body).length!==3 || body.action!=="authorize_execution" ||
       !Object.prototype.hasOwnProperty.call(body,"consumptionReceipt") ||
       typeof body.reason!=="string" || body.reason.trim().length<8 || body.reason.trim().length>500)
      return respond({error:"Invalid second execution approval request"},400);
    const authorization=request.headers.get("Authorization");
    if(!authorization?.startsWith("Bearer ") || authorization.length<=7)
      return respond({error:"Authentication required"},401);
    const url=deps.env("SUPABASE_URL"), anonKey=deps.env("SUPABASE_ANON_KEY");
    const serviceKey=deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const receiptKey=deps.env("PLATFORM_APPROVAL_SIGNING_KEY");
    const policyKey=deps.env("PLATFORM_AUTONOMY_POLICY_SIGNING_KEY");
    if(!url||!anonKey||!serviceKey||!receiptKey||new TextEncoder().encode(receiptKey).length<32||
       !policyKey||new TextEncoder().encode(policyKey).length<32)
      return respond({error:"Second execution approval service is not configured"},503);
    try {
      const cryptoImpl=deps.crypto??crypto, now=(deps.now??Date.now)();
      if(!Number.isSafeInteger(now)||now<0) return respond({error:"Approval clock unavailable"},503);
      const userClient=deps.createUserClient(url,anonKey,authorization);
      const {data:userData,error:authError}=await userClient.auth.getUser();
      const ownerId=userData.user?.id;
      if(authError||typeof ownerId!=="string"||!UUID.test(ownerId)) return respond({error:"Invalid session"},401);
      const admin=deps.createAdmin(url,serviceKey);
      const {data:membership,error:membershipError}=await admin.from("platform_memberships")
        .select("user_id").eq("user_id",ownerId).eq("role","platform_owner").eq("status","active")
        .is("revoked_at",null).maybeSingle();
      if(membershipError||!membership) return respond({error:"Platform owner access denied"},403);

      const receipt=body.consumptionReceipt;
      if(!await verifyReceipt(receipt,receiptKey,cryptoImpl)) return respond({error:"Signed approval receipt is invalid"},401);
      if(receipt.ownerSubject!==ownerId) return respond({error:"Receipt owner does not match authenticated owner"},403);
      if(receipt.consumedAt>now+30000 || now-receipt.consumedAt>5*60*1000)
        return respond({error:"Approval receipt is expired or not yet valid"},409);

      const {data:review,error:reviewError}=await admin.from("platform_development_proposal_reviews")
        .select("review_id,task_id,repository,branch,base_sha,path,status,proposal_sha256,record_sha256,record_payload")
        .eq("review_id",receipt.reviewId).maybeSingle();
      if(reviewError) return respond({error:"Review verification unavailable"},503);
      if(!review || !await validateStoredReview(review,receipt.reviewId,cryptoImpl) || review.status!=="awaiting_owner_review" || review.repository!==REPOSITORY ||
         review.branch!==BRANCH || review.base_sha!==receipt.baseSha || review.path!==receipt.path ||
         review.proposal_sha256!==receipt.proposalSha256 || !SHA64.test(review.record_sha256??""))
        return respond({error:"Review no longer matches the signed receipt"},409);
      const {data:decision,error:decisionError}=await admin.from("platform_development_proposal_review_decisions")
        .select("review_id").eq("review_id",receipt.reviewId).maybeSingle();
      if(decisionError) return respond({error:"Review decision verification unavailable"},503);
      if(decision) return respond({error:"Review already has a decision"},409);

      const {data:policy,error:policyError}=await admin.from("platform_autonomy_policies")
        .select("policy_id,owner_user_id,policy_sha256,policy_payload,issued_at,expires_at,status,revoked_at")
        .eq("owner_user_id",ownerId).eq("status","active").maybeSingle();
      if(policyError) return respond({error:"Autonomy policy verification unavailable"},503);
      const policyCheck=await verifyStoredPolicy(policy,ownerId,policyKey,cryptoImpl,now);
      if(!policyCheck.verified || policy.policy_payload.sourceCommitSha!==receipt.baseSha)
        return respond({error:"Active autonomy policy does not authorize this base commit"},409);

      const {data:attestation,error:attestationError}=await admin.from("platform_autonomy_runner_attestations")
        .select("attestation_id,policy_id,owner_user_id,repository,ref,commit_sha,token_expires_at")
        .eq("policy_id",policyCheck.policyId).eq("owner_user_id",ownerId).eq("repository",REPOSITORY)
        .eq("ref","refs/heads/"+BRANCH).eq("commit_sha",receipt.baseSha).maybeSingle();
      if(attestationError) return respond({error:"Runner attestation lookup unavailable"},503);
      if(!attestation || attestation.token_expires_at===null ||
         Date.parse(attestation.token_expires_at)<=now)
        return respond({error:"A current matching runner attestation is required"},409);

      const expiresAt=now+5*60*1000;
      const receiptSha256=await digest(JSON.stringify(receipt),cryptoImpl);
      const authorizationPayload={
        version:1,ownerId,approvalId:receipt.approvalId,receiptSha256,
        reviewId:review.review_id,reviewRecordSha256:review.record_sha256,
        proposalSha256:review.proposal_sha256,policyId:policyCheck.policyId,
        policySha256:policy.policy_sha256,attestationId:attestation.attestation_id,
        repository:REPOSITORY,branch:BRANCH,baseSha:receipt.baseSha,path:receipt.path,
        scopeSnapshot:policy.policy_payload,issuedAt:now,expiresAt,
      };
      const authorizationSha256=await digest(JSON.stringify(authorizationPayload),cryptoImpl);
      // Consume the signed review receipt atomically before issuing any execution authorization.
      // If the later authorization insert fails, this remains fail-closed and requires a fresh approval.
      const {data:receiptConsumptionId,error:receiptConsumptionError}=await admin.rpc(
        "consume_platform_development_review_receipt",{
          p_owner_user_id:ownerId,p_approval_id:receipt.approvalId,
          p_receipt_sha256:receiptSha256,p_review_id:review.review_id,
          p_proposal_sha256:review.proposal_sha256,
        });
      if(receiptConsumptionError||typeof receiptConsumptionId!=="string"||!UUID.test(receiptConsumptionId))
        return respond({error:"Approval receipt is expired, unavailable or already consumed"},409);
      const {data:authorizationId,error:issueError}=await admin.rpc(
        "issue_platform_development_agent_execution_authorization",{
          p_owner_user_id:ownerId,p_task_id:review.task_id,p_review_id:review.review_id,
          p_policy_id:policyCheck.policyId,p_attestation_id:attestation.attestation_id,
          p_base_sha:receipt.baseSha,p_proposal_sha256:review.proposal_sha256,
          p_review_record_sha256:review.record_sha256,p_path:receipt.path,
          p_authorization_sha256:authorizationSha256,p_scope_snapshot:policy.policy_payload,
          p_expires_at:new Date(expiresAt).toISOString(),p_reason:body.reason.trim(),
          p_correlation_id:"SEC-"+receipt.approvalId,
        });
      if(issueError||typeof authorizationId!=="string"||!UUID.test(authorizationId))
        return respond({error:"Execution authorization could not be issued"},409);
      const responsePayload={version:1,authorizationId,authorizationSha256,
        approvalId:receipt.approvalId,reviewId:review.review_id,ownerSubject:ownerId,
        policyId:policyCheck.policyId,attestationId:attestation.attestation_id,
        repository:REPOSITORY,branch:BRANCH,baseSha:receipt.baseSha,path:receipt.path,
        issuedAt:now,expiresAt,executionAllowed:false,sideEffectsPerformed:false,
        nextGate:"separate_worker_claim_and_execution_gate_required"};
      const responseKey=await cryptoImpl.subtle.importKey("raw",new TextEncoder().encode(receiptKey),
        {name:"HMAC",hash:"SHA-256"},false,["sign"]);
      const signature=hex(new Uint8Array(await cryptoImpl.subtle.sign("HMAC",responseKey,
        new TextEncoder().encode(JSON.stringify(responsePayload)))));
      return respond({success:true,authorization:{...responsePayload,signature},
        executionAllowed:false,sideEffectsPerformed:false},201);
    } catch { return respond({error:"Second execution approval is temporarily unavailable"},503); }
  };
}
