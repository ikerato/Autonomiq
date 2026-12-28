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
assert.equal(schema.properties.proposedPaths.items.type, "string");
assert.equal(schema.properties.proposedPaths.items.maxLength, 300);
assert.equal(schema.properties.unifiedDiff.maxLength, 100000);
assert.equal(schema.properties.summary.maxLength, 5000);
assert.equal(schema.properties.provider.maxLength, 80);
assert.equal(schema.properties.model.maxLength, 120);
assert.deepEqual(schema.properties.safety.required, [
  "secretsDisclosed", "personalDataDisclosed", "externalEffects",
  "productionChanges", "deployAttempted", "remoteMigrationAttempted",
  "credentialsAccessed", "productionFilesAccessed", "externalNetworkAccessed",
  "shellCommandsExecuted"
]);
for (const field of schema.properties.safety.required) {
  assert.equal(schema.properties.safety.properties[field].type, "boolean", `safety.${field} must be boolean`);
}
assert.equal(schema.properties.evidence.type, "object");
assert.ok(schema.properties.evidence.additionalProperties.oneOf.some((item) => item.type === "string" && item.maxLength === 20000));
assert.ok(schema.properties.evidence.additionalProperties.oneOf.some((item) => item.type === "array" && item.maxItems === 100));

console.log("Development agent benchmark response schema passed");
