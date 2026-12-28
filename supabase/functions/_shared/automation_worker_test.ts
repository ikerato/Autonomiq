import { createAutomationWorkerHandler } from "./automation_worker.ts";
const secret="automation-worker-test-secret-with-at-least-32-bytes";
function assert(v:unknown,m:string):asserts v{if(!v)throw new Error(m);}
function deps(o:{enabled?:string;secret?:string;claim?:unknown;claimError?:unknown;complete?:unknown;completeError?:unknown}={}){
 const calls:Array<{name:string;args:Record<string,unknown>}>=[];let clients=0;
 const env=(n:string)=>({AUTOMATION_WORKER_SECRET:o.secret??secret,AUTOMATION_WORKER_ENABLED:o.enabled??"true",SUPABASE_URL:"https://test-project.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-service-role"} as Record<string,string>)[n];
 return {calls,get clients(){return clients;},handler:createAutomationWorkerHandler({env,createAdmin:()=>{clients++;return{rpc:async(name,args)=>{calls.push({name,args});if(name==="claim_automation_run")return{data:o.claim??[],error:o.claimError??null};if(name==="complete_automation_run")return{data:o.complete===undefined?"task-id":o.complete,error:o.completeError??null};if(name==="fail_automation_run")return{data:"permanent_error",error:null};return{data:null,error:new Error("unexpected_rpc")};}};}})};
}
const run=()=>({run_id:"run-1",lease_token:"lease-1",attempt_count:1,trigger_context:{service_request_id:"request-1"},action_config:{title:"Call customer",description:"Follow up about estimate",due_at:"2026-12-29T10:00:00Z"}});
const auth={authorization:`Bearer ${secret}`};
const req=(headers:Record<string,string>={},body?:string,method="POST")=>new Request("https://worker.test",{method,headers,body});
Deno.test("rejects methods other than POST",async()=>{const d=deps();assert((await d.handler(req({},undefined,"GET"))).status===405,"GET rejected");assert(d.clients===0,"no DB client");});
Deno.test("requires dedicated secret before DB access",async()=>{const d=deps();assert((await d.handler(req())).status===401,"missing secret rejected");assert(d.clients===0,"no DB client");});
Deno.test("rejects weak configured secret",async()=>{const d=deps({secret:"short"});assert((await d.handler(req(auth))).status===401,"weak secret rejected");});
Deno.test("requires exact enabled flag",async()=>{const d=deps({enabled:"TRUE"});assert((await d.handler(req(auth))).status===503,"non-exact true rejected");assert(d.calls.length===0,"no queue access");});
Deno.test("rejects request bodies",async()=>{const d=deps();assert((await d.handler(req(auth,"{}"))).status===400,"body rejected");assert(d.clients===0,"rejected before DB");});
Deno.test("returns idle when no work is available",async()=>{const d=deps();const r=await d.handler(req(auth));const b=await r.json();assert(r.status===200&&b.claimed===false,"idle is success");assert(d.calls.length===1&&d.calls[0].name==="claim_automation_run","only claim called");});
Deno.test("creates one internal task from a claimed run",async()=>{const d=deps({claim:[run()]});const r=await d.handler(req(auth));const b=await r.json();assert(r.status===200&&b.task_created===true,"task created");assert(d.calls.map(x=>x.name).join(",")==="claim_automation_run,complete_automation_run","claim then complete");assert(d.calls[1].args.p_run_id==="run-1"&&d.calls[1].args.p_lease_token==="lease-1","fencing token preserved");assert(d.calls[1].args.p_title==="Call customer","title passed");});
Deno.test("permanently fails invalid action config",async()=>{const d=deps({claim:[{...run(),action_config:{title:""}}]});assert((await d.handler(req(auth))).status===200,"invalid action handled");assert(d.calls.some(x=>x.name==="fail_automation_run"&&x.args.p_retryable===false),"invalid action not retried");});
Deno.test("reports lost lease without retrying",async()=>{const d=deps({claim:[run()],complete:null});assert((await d.handler(req(auth))).status===409,"lost lease conflict");assert(!d.calls.some(x=>x.name==="fail_automation_run"),"no stale retry");});
Deno.test("fails closed when queue RPC errors",async()=>{const d=deps({claimError:new Error("db unavailable")});assert((await d.handler(req(auth))).status===503,"queue error unavailable");});
