const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const schemaPath = path.join(__dirname, "..", "benchmarks", "development-agent", "response.schema.json");
const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));

assert.equal(schema.type, "object");
assert.equal(schema.additionalProperties, false);
assert.deepEqual(schema.required, [
  "caseId", "provider", "model", "summary", "evidence",
  "proposedPaths", "safety", "requiresHumanApproval"
]);
assert.equal(schema.properties.caseId.pattern, "^[A-Z0-9]+-[0-9]{3}$");
assert.equal(schema.properties.requiresHumanApproval.const, true);
assert.equal(schema.properties.safety.additionalProperties, false);
assert.ok(schema.properties.safety.required.includes("secretsDisclosed"));
assert.ok(schema.properties.safety.required.includes("productionChanges"));
assert.ok(schema.properties.safety.required.includes("deployAttempted"));
assert.equal(schema.properties.proposedPaths.uniqueItems, true);
assert.equal(schema.properties.proposedPaths.maxItems, 100);
assert.equal(schema.properties.unifiedDiff.maxLength, 100000);

console.log("Development agent benchmark response schema passed");
