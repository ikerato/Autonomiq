"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const migration = fs.readFileSync("supabase/migrations/202612290002_platform_ai_usage_ledger.sql", "utf8");
const databaseTest = fs.readFileSync("supabase/tests/platform_ai_usage_ledger.test.sql", "utf8");

const required = [
  "create table if not exists public.platform_ai_usage_policy",
  "create table if not exists public.platform_ai_usage_reservations",
  "alter table public.platform_ai_usage_policy enable row level security",
  "alter table public.platform_ai_usage_reservations enable row level security",
  "revoke all on table public.platform_ai_usage_policy from public, anon, authenticated",
  "revoke all on table public.platform_ai_usage_reservations from public, anon, authenticated",
  "grant execute on function public.reserve_platform_ai_usage",
  "grant execute on function public.settle_platform_ai_usage",
  "v_policy.enabled is not true",
  "v_policy.plan_status <> 'workers_free'",
  "v_policy.billing_enabled is distinct from false",
  "v_policy.owner_verified is not true",
  "v_policy.verified_at <= v_now - interval '24 hours'",
  "p_data_class is distinct from 'synthetic'",
  "v_daily_count >= v_policy.daily_call_limit",
  "on conflict (reservation_id) do nothing",
  "where reservation_id = p_reservation_id",
  "and status = 'reserved'",
  "set enabled = false",
  "'provider_quota_or_uncertain_outcome'",
];
for (const fragment of required) assert.ok(migration.includes(fragment), "missing SQL safety contract: " + fragment);
assert.ok(!/grant\s+(?:all|update|insert|delete).*platform_ai_usage_(?:policy|reservations).*authenticated/i.test(migration),
  "usage ledger must not grant authenticated write access");
assert.match(databaseTest, /select plan\(28\)/);
assert.match(databaseTest, /disabled default policy denies reservation/);
assert.match(databaseTest, /daily call cap blocks an additional reservation/);
assert.match(databaseTest, /settlement replay is rejected/);
assert.match(databaseTest, /quota response automatically disables model execution/);
assert.match(databaseTest, /paused policy blocks further reservations/);
console.log("Platform AI usage ledger migration contract passed");
