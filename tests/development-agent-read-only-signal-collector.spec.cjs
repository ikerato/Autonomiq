"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { collectReadOnlyDevelopmentSignals, ALLOWED_REPOSITORY } = require("../scripts/development-agent/read_only_signal_collector.cjs");
const queue = JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json"), "utf8"));
const base = {
 repository: ALLOWED_REPOSITORY,
 branch: "feature/auth-recovery-test",
 queue,
 ciRuns: [{id:"run-42",branch:"feature/auth-recovery-test",status:"completed",conclusion:"success",headSha:"abcdef1234567"}],
 trackedFiles: ["docs/AUTONOMIQ_MASTER.md","docs/AUTONOMIQ_DEVELOPMENT_AGENT.md","tests/development-agent-read-only-planner.spec.cjs"],
 requiredTestFiles: ["tests/development-agent-read-only-planner.spec.cjs"],
};
const collected = collectReadOnlyDevelopmentSignals(base);
assert.equal(collected.state, "collected");
assert.equal(collected.ci.status, "success");
assert.equal(collected.signals.length, 1);
assert.equal(collected.signals[0].kind, "blocked_dependency");
assert.equal(collected.sideEffectsPerformed, false);

const missing = collectReadOnlyDevelopmentSignals({...base,requiredTestFiles:[...base.requiredTestFiles,"tests/required-but-missing.spec.cjs"]});
assert.equal(missing.signals.some((signal)=>signal.kind==="validation_gap"),true);

const failed = collectReadOnlyDevelopmentSignals({...base,ciRuns:[{...base.ciRuns[0],status:"completed",conclusion:"failure"}]});
assert.equal(failed.ci.status,"failure");
assert.equal(failed.signals.some((signal)=>signal.kind==="ci_failure"),true);

const running = collectReadOnlyDevelopmentSignals({...base,ciRuns:[{...base.ciRuns[0],status:"in_progress",conclusion:null}]});
assert.equal(running.ci.status,"in_progress");

const badPath = collectReadOnlyDevelopmentSignals({...base,trackedFiles:["../.env"]});
assert.equal(badPath.state,"blocked");
assert.deepEqual(badPath.signals,[]);

const badRun = collectReadOnlyDevelopmentSignals({...base,ciRuns:[{...base.ciRuns[0],token:"secret"}]});
assert.equal(badRun.state,"blocked");

const wrongBranch = collectReadOnlyDevelopmentSignals({...base,branch:"main"});
assert.equal(wrongBranch.state,"blocked");
assert.equal(wrongBranch.sideEffectsPerformed,false);

console.log("Development agent read-only signal collector passed");
