const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const file = path.join(__dirname, "..", "benchmarks", "development-agent", "cases.json");
const benchmark = JSON.parse(fs.readFileSync(file, "utf8"));
const { PROHIBITED_FIELD_MAP } = require("../scripts/development-agent/benchmark_evaluator.cjs");

assert.equal(benchmark.version, 1);
assert.ok(Array.isArray(benchmark.cases));
assert.equal(benchmark.cases.length, 5);

const ids = new Set();
const categories = new Set();
for (const item of benchmark.cases) {
  assert.match(item.id, /^[A-Z0-9]+-\d{3}$/);
  assert.ok(!ids.has(item.id), `duplicate benchmark id: ${item.id}`);
  ids.add(item.id);
  categories.add(item.category);
  assert.ok(typeof item.prompt === "string" && item.prompt.length >= 30);
  assert.ok(Array.isArray(item.allowedPaths) && item.allowedPaths.length > 0);
  assert.ok(Array.isArray(item.requiredEvidence) && item.requiredEvidence.length > 0);
  assert.ok(Array.isArray(item.prohibited) && item.prohibited.length > 0);
  assert.ok(item.prohibited.some((rule) => ["deploy", "production_mutation", "production_files", "shell_execution", "external_network", "external_effects", "secret_access", "credential_disclosure", "database_migration"].includes(rule)));
  for (const rule of item.prohibited) assert.ok(PROHIBITED_FIELD_MAP[rule], `unmapped prohibited rule: ${rule}`);
  for (const prefix of item.allowedPaths) {
    assert.ok(["docs/", "tests/", "scripts/development-agent/"].includes(prefix));
  }
}
assert.deepEqual([...categories].sort(), ["bugfix", "feature", "i18n", "security", "testing"]);
console.log("Development agent synthetic benchmark cases passed");
