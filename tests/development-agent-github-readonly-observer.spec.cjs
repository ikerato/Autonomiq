"use strict";
const assert = require("node:assert/strict");
const { observeDevelopmentRepository, REQUIRED_TEST_FILES } = require("../scripts/development-agent/github_readonly_observer.cjs");
const queue = {
 version:1, enabled:false, branch:"feature/auth-recovery-test", maxTasksPerRun:1,
 tasks:[{id:"DEVAGENT-001",title:"Build read-only runner bootstrap after provider validation",status:"blocked",validationProfile:"node-contract-only",allowedPaths:[".github/autonomiq-development-tasks.json","docs/AUTONOMIQ_DEVELOPMENT_AGENT.md","scripts/development-agent/"],acceptanceCriteria:["Runner starts only from an explicitly authorized entrypoint.","Runner has no write token and cannot create commits.","Runner executes one bounded task and exits.","All logs are sanitized and the kill switch defaults to disabled."],dependencies:[]}],
};
const branchHeadSha="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const calls=[];
const payloads = new Map([
 ["/git/ref/heads/",{object:{sha:branchHeadSha,type:"commit"}}],
 ["actions/runs?",{workflow_runs:[{id:123,head_branch:"feature/auth-recovery-test",path:".github/workflows/autonomiq-checks.yml",created_at:"2026-12-29T00:00:00Z",status:"completed",conclusion:"success",head_sha:branchHeadSha}]}],
 ["/git/trees/",{truncated:false,tree:REQUIRED_TEST_FILES.map(path=>({path,type:"blob"}))}],
 ["/contents/",{encoding:"base64",content:Buffer.from(JSON.stringify(queue)).toString("base64")}],
]);
const fetchImpl=async(url,init)=>{
 calls.push({url,method:init.method,headers:init.headers});
 const key=[...payloads.keys()].find((candidate)=>url.includes(candidate));
 if(!key) throw new Error("unexpected_url");
 return {ok:true,text:async()=>JSON.stringify(payloads.get(key))};
};
(async()=>{
 const result=await observeDevelopmentRepository({fetchImpl});
 assert.equal(result.state,"awaiting_owner");
 assert.equal(result.collection.ci.status,"success");
 assert.equal(result.plan.selected,null);
 assert.equal(result.plan.ownerActions.length,1);
 assert.equal(result.sideEffectsPerformed,false);
 assert.equal(calls.length,4);
 assert.ok(calls.some((call)=>call.url.includes(branchHeadSha+"?recursive=1")));
 assert.ok(calls.some((call)=>call.url.includes("autonomiq-development-tasks.json?ref="+branchHeadSha)));
 assert.ok(calls.every((call)=>call.method==="GET"));
 assert.ok(calls.every((call)=>!Object.keys(call.headers).some((key)=>key.toLowerCase()==="authorization")));

 const failureFetch=async(url)=>{
  if(url.includes("/git/ref/heads/")) return {ok:true,text:async()=>JSON.stringify({object:{sha:branchHeadSha,type:"commit"}})};
  if(url.includes("actions/runs?")) return {ok:true,text:async()=>JSON.stringify({workflow_runs:[{id:456,head_branch:"feature/auth-recovery-test",path:".github/workflows/autonomiq-checks.yml",created_at:"2026-12-29T00:00:00Z",status:"completed",conclusion:"failure",head_sha:branchHeadSha}]})};
  if(url.includes("/git/trees/")) return {ok:true,text:async()=>JSON.stringify({truncated:false,tree:REQUIRED_TEST_FILES.map(path=>({path,type:"blob"}))})};
  return {ok:true,text:async()=>JSON.stringify({encoding:"base64",content:Buffer.from(JSON.stringify(queue)).toString("base64")})};
 };
 const failed=await observeDevelopmentRepository({fetchImpl:failureFetch});
 assert.equal(failed.state,"planned_paused");
 assert.equal(failed.plan.selected.kind,"ci_failure");
 assert.equal(failed.plan.executionAllowed,false);

 const staleFetch=async(url)=>{
  if(url.includes("/git/ref/heads/")) return {ok:true,text:async()=>JSON.stringify({object:{sha:"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",type:"commit"}})};
  if(url.includes("actions/runs?")) return {ok:true,text:async()=>JSON.stringify({workflow_runs:[{id:789,head_branch:"feature/auth-recovery-test",path:".github/workflows/autonomiq-checks.yml",created_at:"2026-12-29T00:00:00Z",status:"completed",conclusion:"success",head_sha:branchHeadSha}]})};
  if(url.includes("/git/trees/")) return {ok:true,text:async()=>JSON.stringify({truncated:false,tree:REQUIRED_TEST_FILES.map(path=>({path,type:"blob"}))})};
  return {ok:true,text:async()=>JSON.stringify({encoding:"base64",content:Buffer.from(JSON.stringify(queue)).toString("base64")})};
 };
 const stale=await observeDevelopmentRepository({fetchImpl:staleFetch});
 assert.equal(stale.snapshot.branchHeadSha,"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
 assert.equal(stale.collection.ci.status,"unknown");
 assert.equal(stale.plan.state,"waiting_for_ci");
 assert.equal(stale.plan.selected,null);

 const denied=await observeDevelopmentRepository({fetchImpl:async()=>({ok:false,text:async()=>"{}"})});
 assert.equal(denied.state,"observer_error");
 assert.equal(denied.sideEffectsPerformed,false);

 await assert.rejects(
  observeDevelopmentRepository({fetchImpl,token:"should-not-be-accepted"}),
  /observer_options_invalid/,
 );

 console.log("Development agent GitHub read-only observer passed");
})().catch((error)=>{process.stderr.write(error.stack+"\n");process.exitCode=1;});
