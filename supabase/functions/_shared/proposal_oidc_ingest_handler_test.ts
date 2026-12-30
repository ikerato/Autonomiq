import { createOidcProposalIngestHandler } from "./proposal_ingest_handler.ts";

const now = 1_800_000_000_000;
const nowSeconds = Math.floor(now / 1000);
const ownerId = "11111111-1111-4111-8111-111111111111";
const signingKey = "synthetic-autonomy-policy-signing-key-with-at-least-32-bytes";
const audience = "autonomiq-development-agent";
const workflowRef = "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test";
const fields = ["version","policyId","repository","branch","sourceCommitSha","ownerSubject","issuedAt","expiresAt","maxTasksPerRun","maxFilesPerTask","maxChangedLines","maxRetries","allowedPathPrefixes","allowedOperations"];
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function base64Url(bytes: Uint8Array) { let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_"); }
function encodeJson(value: unknown) { return base64Url(new TextEncoder().encode(JSON.stringify(value))); }
function hex(bytes: Uint8Array) { return Array.from(bytes,(b)=>b.toString(16).padStart(2,"0")).join(""); }
async function digest(algorithm: AlgorithmIdentifier,value: string) { return hex(new Uint8Array(await crypto.subtle.digest(algorithm,new TextEncoder().encode(value)))); }
function ordered(value: Record<string,unknown>,keys: string[]) { return Object.fromEntries(keys.map((key)=>[key,value[key]])); }
async function policyFixture() {
 const policy: Record<string,unknown> = {version:1,policyId:"AUP-ABCDEF0123456789ABCDEF0123456789",repository:"ikerato/Autonomiq",branch:"feature/auth-recovery-test",sourceCommitSha:"a".repeat(40),ownerSubject:ownerId,issuedAt:now-1000,expiresAt:now+3600000,maxTasksPerRun:1,maxFilesPerTask:1,maxChangedLines:40,maxRetries:1,allowedPathPrefixes:["docs/","tests/","scripts/development-agent/"],allowedOperations:["isolated_patch","run_tests","generate_report"]};
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(signingKey),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 policy.signature=hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(JSON.stringify(ordered(policy,fields))))));
 const raw=JSON.stringify({...ordered(policy,fields),signature:policy.signature});
 return {policy_id:policy.policyId,owner_user_id:ownerId,policy_sha256:await digest("SHA-256",raw),policy_payload:policy,issued_at:new Date(Number(policy.issuedAt)).toISOString(),expires_at:new Date(Number(policy.expiresAt)).toISOString(),status:"active",revoked_at:null};
}
async function proposalRecord(baseSha = "a".repeat(40)) {
 const proposal={version:1,proposalId:"PROP-OIDC-001",repository:"ikerato/Autonomiq",branch:"feature/auth-recovery-test",baseSha,taskId:"DEVAGENT-OIDC-001",summary:"Add one safe, scoped documentation proposal.",path:"docs/example.md",baseBlobSha:"b".repeat(40),unifiedDiff:"diff --git a/docs/example.md b/docs/example.md"};
 const proposalKeys=["version","proposalId","repository","branch","baseSha","taskId","summary","path","baseBlobSha","unifiedDiff"];
 const proposalSha256=await digest("SHA-256",JSON.stringify(ordered(proposal,proposalKeys)));
 const content="preview", blob="blob "+new TextEncoder().encode(content).length+"\0"+content;
 const record:Record<string,any>={version:1,reviewId:"REV-OIDC-001",status:"awaiting_owner_review",createdAt:now,proposal,proposalSha256,preview:{path:proposal.path,baseBlobSha:proposal.baseBlobSha,proposedBlobSha:await digest("SHA-1",blob),content,changedLines:2,diffHunks:1},approvalRequired:true,executionAllowed:false,sideEffectsPerformed:false};
 const recordKeys=["version","reviewId","status","createdAt","proposal","proposalSha256","preview","approvalRequired","executionAllowed","sideEffectsPerformed"];
 record.recordSha256=await digest("SHA-256",JSON.stringify(ordered(record,recordKeys)));
 return record;
}
async function tokenFixture() {
 const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]) as CryptoKeyPair;
 const jwk=await crypto.subtle.exportKey("jwk",pair.publicKey),kid="synthetic-oidc-ingest-key",publicJwk={...jwk,kid,alg:"RS256",use:"sig"};
 const claims={iss:"https://token.actions.githubusercontent.com",aud:audience,sub:"repo:ikerato@371124626/Autonomiq@1503359773:ref:refs/heads/feature/auth-recovery-test",repository:"ikerato/Autonomiq",repository_id:"1503359773",repository_owner:"ikerato",repository_owner_id:"371124626",repository_visibility:"public",ref:"refs/heads/feature/auth-recovery-test",ref_type:"branch",sha:"a".repeat(40),event_name:"workflow_dispatch",workflow_ref:workflowRef,workflow_sha:"a".repeat(40),runner_environment:"github-hosted",run_id:"52550000000",run_attempt:"1",jti:"synthetic-oidc-ingest-jti-123456",iat:nowSeconds-10,nbf:nowSeconds-10,exp:nowSeconds+240};
 const header=encodeJson({alg:"RS256",kid,typ:"JWT"}),payload=encodeJson(claims),input=header+"."+payload;
 const signature=new Uint8Array(await crypto.subtle.sign({name:"RSASSA-PKCS1-v1_5"},pair.privateKey,new TextEncoder().encode(input)));
 const token=input+"."+base64Url(signature);
 const fetchImpl=async(input:RequestInfo|URL)=>{const url=String(input);if(url.endsWith("openid-configuration"))return new Response(JSON.stringify({issuer:"https://token.actions.githubusercontent.com",jwks_uri:"https://token.actions.githubusercontent.com/.well-known/jwks",id_token_signing_alg_values_supported:["RS256"]}));if(url.endsWith("/.well-known/jwks"))return new Response(JSON.stringify({keys:[publicJwk]}));return new Response("not found",{status:404});};
 return {token,fetchImpl};
}
async function fixture(options:{enabled?:boolean;rpc?:boolean;sigstore?:boolean}={}) {
 const active=await policyFixture(),token=await tokenFixture(),calls:any[]=[];
 const values:Record<string,string>={APP_ALLOWED_ORIGINS:"https://app.example.test",SUPABASE_URL:"https://project.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"synthetic-service-role",PLATFORM_AUTONOMY_POLICY_SIGNING_KEY:signingKey,PLATFORM_AUTONOMY_POLICY_ENABLED:"true",PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED:"true",PLATFORM_AGENT_OIDC_INGEST_ENABLED:options.enabled===false?"false":"true"};
 const deps={env:(name:string)=>values[name],now:()=>now,crypto,fetchImpl:token.fetchImpl,verifySandboxAttestation:async(bundle:unknown,evidence:unknown,identity:any)=>{if(options.sigstore===false||(bundle as any)?.testFixture!==true||!evidence||identity.repository!=="ikerato/Autonomiq")return {verified:false as const,reason:"test_sigstore_rejected"};return {verified:true as const,subjectSha256:"d".repeat(64),signerIdentity:"https://github.com/"+identity.workflowRef};},createAdmin:()=>({from:(table:string)=>{let query:any;const result=table==="platform_autonomy_policies"?active:{user_id:ownerId};query={select(){return query;},eq(){return query;},is(){return query;},maybeSingle:async()=>({data:result,error:null})};return query;},rpc:async(name:string,args:Record<string,unknown>)=>{calls.push({name,args});return {data:options.rpc===false?false:true,error:null};}})};
 return {deps,calls,token:token.token};
}
function request(body:unknown){const value=body&&typeof body==="object"&&!Array.isArray(body)?{...(body as Record<string,unknown>),sandboxAttestationBundle:(body as any).sandboxAttestationBundle??{testFixture:true}}:body;return new Request("https://project.supabase.co/functions/v1/platform-proposal-ingest-oidc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});}
async function sandboxEvidence() {
 const inspection={Id:"c".repeat(64),Image:"sha256:"+"b".repeat(64),
  Config:{User:"1000:1000",Env:["HOME=/tmp"]},
  HostConfig:{NetworkMode:"none",ReadonlyRootfs:true,Privileged:false,CapDrop:["ALL"],SecurityOpt:["no-new-privileges"],PidsLimit:64,Memory:268435456,NanoCpus:1000000000,Tmpfs:{"/tmp":"rw,noexec,nosuid,nodev,size=16m"},Devices:[],PidMode:"",IpcMode:"private",CgroupnsMode:"private",Binds:[]},
  Mounts:[{Type:"bind",Source:"/tmp/task-workspace",Destination:"/workspace",RW:true}],
  State:{Status:"created",Running:false}};
 const canonical=(value:any):string=>value===null||typeof value!=="object"?JSON.stringify(value):Array.isArray(value)?"["+value.map(canonical).join(",")+"]":"{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k])).join(",")+"}";
 return {version:1,attestationId:"SBOX-TEST-0001",repository:"ikerato/Autonomiq",ref:"refs/heads/feature/auth-recovery-test",commitSha:"a".repeat(40),workflowRef,runId:"52550000000",runAttempt:1,containerIdHash:await digest("SHA-256",inspection.Id),imageId:inspection.Image,inspection,inspectionSha256:await digest("SHA-256",canonical(inspection)),inspectedAt:now};
}
Deno.test("OIDC proposal ingestion fails closed while its server gate is disabled",async()=>{const f=await fixture({enabled:false});const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record:await proposalRecord(),sandboxEvidence:await sandboxEvidence(),sandboxAttestationBundle:{testFixture:true}}));assert(response.status===503&&f.calls.length===0,"disabled OIDC ingestion must not access the database");});
Deno.test("OIDC proposal ingestion verifies runner identity and atomically records one pending review",async()=>{const f=await fixture(),record=await proposalRecord();const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record,sandboxEvidence:await sandboxEvidence(),sandboxAttestationBundle:{testFixture:true}}));const body=await response.json();assert(response.status===201&&body.reviewId===record.reviewId&&body.runnerIdentityVerified===true,"valid OIDC runner must be accepted: status="+response.status+" body="+JSON.stringify(body));assert(body.approvalRequired===true&&body.executionAllowed===false&&body.sideEffectsPerformed===false,"OIDC ingestion must not approve or execute proposals");assert(f.calls.length===1&&f.calls[0].name==="ingest_platform_development_proposal_review_oidc","proposal and runner identity must use one atomic RPC");assert(f.calls[0].args.p_jti==="synthetic-oidc-ingest-jti-123456"&&f.calls[0].args.p_record.reviewId===record.reviewId,"verified jti and validated record must be passed to the RPC");assert(f.calls[0].args.p_sandbox_attestation.attestationId==="SBOX-TEST-0001"&&/^[a-f0-9]{64}$/.test(f.calls[0].args.p_sandbox_inspection_sha256),"sandbox evidence and digest must be passed to the atomic RPC");assert(f.calls[0].args.p_sandbox_subject_sha256==="d".repeat(64)&&f.calls[0].args.p_sandbox_signer_identity==="https://github.com/"+workflowRef,"Sigstore subject digest and signer identity must be persisted");assert(!JSON.stringify(f.calls[0].args).includes(f.token),"raw OIDC token must never be persisted");});
Deno.test("OIDC proposal ingestion rejects replay/policy failure and malformed envelopes",async()=>{const f=await fixture({rpc:false});const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record:await proposalRecord(),sandboxEvidence:await sandboxEvidence()}));const malformed=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record:await proposalRecord(),sandboxEvidence:await sandboxEvidence(),sandboxAttestationBundle:{testFixture:true},executionAllowed:true}));const replayBody=await response.json();const malformedBody=await malformed.json();assert(response.status===409&&malformed.status===400,"replay and self-asserted fields must be rejected: replay="+JSON.stringify(replayBody)+" malformed="+JSON.stringify(malformedBody));});

Deno.test("OIDC proposal ingestion rejects missing or invalid Sigstore proof before database access",async()=>{const f=await fixture({sigstore:false});const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record:await proposalRecord(),sandboxEvidence:await sandboxEvidence(),sandboxAttestationBundle:{testFixture:true}}));const body=await response.json();assert(response.status===401&&body.error==="Cryptographic sandbox attestation rejected"&&f.calls.length===0,"unverified Sigstore evidence must fail closed before persistence");});

Deno.test("OIDC proposal ingestion rejects sandbox evidence with a changed Docker security profile before persistence",async()=>{
 const f=await fixture(),record=await proposalRecord(),evidence=await sandboxEvidence();
 evidence.inspection.HostConfig.NetworkMode="bridge";
 const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record,sandboxEvidence:evidence}));
 const body=await response.json();
 assert(response.status===401&&body.error==="Sandbox inspection evidence rejected"&&f.calls.length===0,
  "tampered network isolation evidence must be rejected before the atomic RPC");
});
Deno.test("OIDC proposal ingestion rejects sandbox evidence replayed across workflow runs",async()=>{
 const f=await fixture(),record=await proposalRecord(),evidence=await sandboxEvidence();
 evidence.runId="52550000001";
 const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record,sandboxEvidence:evidence}));
 const body=await response.json();
 assert(response.status===401&&body.error==="Sandbox inspection evidence rejected"&&f.calls.length===0,
  "sandbox evidence must be bound to the exact OIDC run identity");
});
Deno.test("OIDC proposal ingestion rejects oversized streamed envelopes before persistence",async()=>{
 const f=await fixture();
 const raw=JSON.stringify({token:f.token,record:await proposalRecord(),sandboxEvidence:await sandboxEvidence(),
  sandboxAttestationBundle:{testFixture:true},padding:"x".repeat(1_150_000)});
 const req=new Request("https://project.supabase.co/functions/v1/platform-proposal-ingest-oidc",{
  method:"POST",headers:{"Content-Type":"application/json"},body:raw});
 const response=await createOidcProposalIngestHandler(f.deps as any)(req);
 assert(response.status===400&&f.calls.length===0,
  "oversized chunked request must be rejected before database access");
});
Deno.test("OIDC proposal ingestion rejects a proposal based on a different commit than the runner token",async()=>{const f=await fixture();const record=await proposalRecord("c".repeat(40));const response=await createOidcProposalIngestHandler(f.deps as any)(request({token:f.token,record,sandboxEvidence:await sandboxEvidence()}));const body=await response.json();assert(response.status===409&&f.calls.length===0,"proposal base SHA must equal the signed runner commit: status="+response.status+" body="+JSON.stringify(body));});
