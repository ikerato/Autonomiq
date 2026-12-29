"use strict";

const EXECUTION_HARD_LOCKED = true;
const MAX_DAILY_MODEL_CALLS = 3;

const POLICY_KEYS = new Set([
  "enabled", "provider", "plan", "billingEnabled", "ownerVerified",
  "verifiedAt", "dailyCallLimit", "maxPromptChars", "maxOutputTokens",
  "allowedModels",
]);

function validateAuthoritativePolicy(policy) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy) ||
      Object.keys(policy).some((key) => !POLICY_KEYS.has(key))) return ["usage_policy_invalid"];
  const errors = [];
  if (policy.enabled !== false) errors.push("usage_policy_must_remain_disabled");
  if (policy.provider !== "cloudflare_workers_ai") errors.push("usage_provider_invalid");
  if (policy.plan !== "unverified") errors.push("provider_plan_must_remain_unverified");
  if (policy.billingEnabled !== null) errors.push("billing_state_must_remain_unverified");
  if (policy.ownerVerified !== false) errors.push("owner_verification_not_available");
  if (policy.verifiedAt !== null) errors.push("verification_timestamp_must_be_empty");
  if (!Number.isInteger(policy.dailyCallLimit) ||
      policy.dailyCallLimit < 1 || policy.dailyCallLimit > MAX_DAILY_MODEL_CALLS) {
    errors.push("daily_call_limit_invalid");
  }
  if (!Number.isInteger(policy.maxPromptChars) || policy.maxPromptChars < 1 || policy.maxPromptChars > 16000) {
    errors.push("daily_prompt_limit_invalid");
  }
  if (!Number.isInteger(policy.maxOutputTokens) || policy.maxOutputTokens < 1 || policy.maxOutputTokens > 2048) {
    errors.push("daily_output_limit_invalid");
  }
  if (!Array.isArray(policy.allowedModels) || policy.allowedModels.length < 1 ||
      policy.allowedModels.length > 2 || !policy.allowedModels.every((item) => typeof item === "string")) {
    errors.push("allowed_models_invalid");
  }
  return errors;
}

function createUsageBudgetController({ store, now = Date.now } = {}) {
  const validStore = store && typeof store === "object" &&
    typeof store.readPolicy === "function" &&
    typeof store.reserveAtomically === "function" &&
    typeof store.settleAtomically === "function";

  return {
    async reserve(request) {
      if (!validStore) return { ok: false, reason: "durable_usage_store_required" };
      if (!request || request.dataClass !== "synthetic" ||
          typeof request.model !== "string" ||
          !Number.isInteger(request.promptChars) || request.promptChars < 1 ||
          !Number.isInteger(request.maxOutputTokens) || request.maxOutputTokens < 1) {
        return { ok: false, reason: "usage_request_invalid" };
      }
      let policy;
      try {
        policy = await store.readPolicy();
      } catch {
        return { ok: false, reason: "usage_policy_unavailable" };
      }
      const errors = validateAuthoritativePolicy(policy, now());
      if (errors.length) return { ok: false, reason: "usage_policy_not_verified", errors };
      if (!policy.allowedModels.includes(request.model)) return { ok: false, reason: "usage_model_not_allowlisted" };
      if (request.promptChars > policy.maxPromptChars) return { ok: false, reason: "usage_prompt_limit_exceeded" };
      if (request.maxOutputTokens > policy.maxOutputTokens) return { ok: false, reason: "usage_output_limit_exceeded" };
      if (EXECUTION_HARD_LOCKED) return { ok: false, reason: "model_execution_hard_locked" };
      return { ok: false, reason: "model_execution_not_enabled" };
    },

    async settle(entry) {
      if (!validStore) throw new Error("durable_usage_store_required");
      if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
          typeof entry.reservationId !== "string" ||
          !/^[a-zA-Z0-9_-]{16,128}$/.test(entry.reservationId) ||
          !["success", "quota_or_rate_limited", "provider_error", "invalid_response", "timeout", "network_error"].includes(entry.outcome)) {
        throw new TypeError("usage_settlement_invalid");
      }
      await store.settleAtomically({
        reservationId: entry.reservationId,
        outcome: entry.outcome,
        httpStatus: Number.isInteger(entry.httpStatus) ? entry.httpStatus : null,
        reportedTokens: entry.reportedTokens && typeof entry.reportedTokens === "object"
          ? {
              promptTokens: Number.isSafeInteger(entry.reportedTokens.promptTokens) ? entry.reportedTokens.promptTokens : null,
              completionTokens: Number.isSafeInteger(entry.reportedTokens.completionTokens) ? entry.reportedTokens.completionTokens : null,
            }
          : null,
        completedAt: Number.isFinite(entry.completedAt) ? entry.completedAt : now(),
      });
    },
  };
}

module.exports = {
  EXECUTION_HARD_LOCKED,
  MAX_DAILY_MODEL_CALLS,
  validateAuthoritativePolicy,
  createUsageBudgetController,
};
