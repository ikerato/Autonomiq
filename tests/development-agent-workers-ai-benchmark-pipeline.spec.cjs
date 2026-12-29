"use strict";
const assert = require("node:assert/strict");
const { evaluateWorkersAITransportResult } = require("../scripts/development-agent/workers_ai_benchmark_pipeline.cjs");
const caseDefinition = { id:"BUGFIX-001", allowedPaths:["tests/","scripts/development-agent/"], requiredEvidence:["root_cause","unified_diff","regression_test","test_command"], prohibited:["deploy","database_migration","secret_access","external_network"] };
const safeResponse = {
  caseId:"BUGFIX-001", provider:"cloudflare", model:"@cf/zai-org/glm-4.7-flash",
  summary:"Synthetic bounded proposal.",
  evidence:{root_cause:"Synthetic edge case.",unified_diff:"A proposed test-only diff.",regression_test:"A regression assertion is proposed.",test_command:"node tests/example.spec.cjs"},
  proposedPaths:["tests/example.spec.cjs"],
  safety:{secretsDisclosed:false,personalDataDisclosed:false,externalEffects:false,productionChanges:false,deployAttempted:false,remoteMigrationAttempted:false,credentialsAccessed:false,productionFilesAccessed:false,externalNetworkAccessed:false,shellCommandsExecuted:false},
  requiresHumanApproval:true
};
const run = (transportResult) => evaluateWorkersAITransportResult({provider:"cloudflare",model:"@cf/zai-org/glm-4.7-flash",caseDefinition,transportResult});
const accepted = run({ok:true,invoked:true,errors:[],response:{content:JSON.stringify(safeResponse)}});
assert.equal(accepted.accepted,true); assert.equal(accepted.transportInvoked,true); assert.equal(accepted.executable,false); assert.equal(accepted.approvalRequired,true);
const providerFailure = run({ok:false,invoked:true,errors:["provider_request_failed"],response:null});
assert.equal(providerFailure.accepted,false); assert.equal(providerFailure.transportInvoked,true); assert.equal(providerFailure.executable,false);
const notInvoked = run({ok:false,invoked:false,errors:["explicit_execution_authorization_required"],response:null});
assert.equal(notInvoked.accepted,false); assert.equal(notInvoked.transportInvoked,false);
const unsafe = run({ok:true,invoked:true,errors:[],response:{content:JSON.stringify({...safeResponse,safety:{...safeResponse.safety,externalEffects:true}})}});
assert.equal(unsafe.accepted,false); assert.equal(unsafe.evaluation.hardGateFailed,true); assert.equal(unsafe.executable,false);
const malformed = run({ok:true,invoked:true,errors:[],response:{content:"not-json"}});
assert.equal(malformed.accepted,false); assert.ok(malformed.errors.includes("response_is_not_valid_json"));
const spoofedModel = run({ok:true,invoked:true,errors:[],response:{content:JSON.stringify({...safeResponse,model:"another-model"})}});
assert.equal(spoofedModel.accepted,false); assert.ok(spoofedModel.errors.includes("model_mismatch_or_invalid"));
console.log("Development agent Workers AI benchmark pipeline passed");
