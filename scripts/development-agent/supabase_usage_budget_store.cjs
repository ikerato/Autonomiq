"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapPolicy(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("usage_policy_row_missing");
  return {
    provider: row.provider,
    enabled: row.enabled,
    plan: row.plan_status,
    billingEnabled: row.billing_enabled,
    ownerVerified: row.owner_verified,
    verifiedAt: row.verified_at === null ? null : Date.parse(row.verified_at),
    dailyCallLimit: row.daily_call_limit,
    maxPromptChars: row.max_prompt_chars,
    maxOutputTokens: row.max_output_tokens,
    allowedModels: row.allowed_models,
  };
}

function createSupabaseUsageBudgetStore({ client, randomUUID = () => require("node:crypto").randomUUID(), now = Date.now } = {}) {
  if (!client || typeof client.from !== "function" || typeof client.rpc !== "function") {
    throw new TypeError("supabase_client_required");
  }
  if (typeof randomUUID !== "function" || typeof now !== "function") throw new TypeError("store_dependencies_invalid");

  return {
    async readPolicy() {
      const { data, error } = await client
        .from("platform_ai_usage_policy")
        .select("provider,enabled,plan_status,billing_enabled,owner_verified,verified_at,daily_call_limit,max_prompt_chars,max_output_tokens,allowed_models")
        .eq("singleton", true)
        .maybeSingle();
      if (error || !data) throw new Error("usage_policy_read_failed");
      return mapPolicy(data);
    },

    async reserveAtomically(request) {
      if (!request || request.dataClass !== "synthetic" ||
          typeof request.model !== "string" ||
          !Number.isInteger(request.promptChars) ||
          !Number.isInteger(request.maxOutputTokens)) return null;
      const reservationId = randomUUID();
      if (typeof reservationId !== "string" || !UUID_RE.test(reservationId)) {
        throw new Error("usage_reservation_id_invalid");
      }
      const expiresAt = now() + 30000;
      const { data, error } = await client.rpc("reserve_platform_ai_usage", {
        p_reservation_id: reservationId,
        p_model: request.model,
        p_prompt_chars: request.promptChars,
        p_max_output_tokens: request.maxOutputTokens,
        p_data_class: request.dataClass,
        p_expires_at: new Date(expiresAt).toISOString(),
      });
      if (error) throw new Error("usage_reservation_rpc_failed");
      return data && data.ok === true ? {
        ok: true,
        reservationId: data.reservationId,
        model: data.model,
        maxPromptChars: data.maxPromptChars,
        maxOutputTokens: data.maxOutputTokens,
        expiresAt: data.expiresAt,
      } : null;
    },

    async settleAtomically(entry) {
      if (!entry || typeof entry !== "object" || !UUID_RE.test(entry.reservationId ?? "")) {
        throw new TypeError("usage_settlement_id_invalid");
      }
      const reported = entry.reportedTokens ?? {};
      const { data, error } = await client.rpc("settle_platform_ai_usage", {
        p_reservation_id: entry.reservationId,
        p_outcome: entry.outcome,
        p_http_status: entry.httpStatus ?? null,
        p_reported_prompt_tokens: Number.isSafeInteger(reported.promptTokens) ? reported.promptTokens : null,
        p_reported_completion_tokens: Number.isSafeInteger(reported.completionTokens) ? reported.completionTokens : null,
        p_completed_at: new Date(Number.isFinite(entry.completedAt) ? entry.completedAt : now()).toISOString(),
      });
      if (error || data !== true) throw new Error("usage_settlement_rpc_failed");
    },
  };
}

module.exports = { UUID_RE, mapPolicy, createSupabaseUsageBudgetStore };
