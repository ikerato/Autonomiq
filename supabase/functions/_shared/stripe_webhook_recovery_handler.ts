export type StripeWebhookRecoveryDependencies = {
  env: (name: string) => string | undefined;
  createAdmin: (url: string, key: string, options: any) => {
    rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  fetchWebhook: typeof fetch;
};

const BATCH_SIZE = 20;
const MAX_EVENT_ID = /^evt_[A-Za-z0-9]+$/;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function createStripeWebhookRecoveryHandler(deps: StripeWebhookRecoveryDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
    }

    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = req.headers.get("authorization") || "";
    const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!serviceRoleKey || !bearer || !constantTimeEqual(bearer, serviceRoleKey)) {
      return new Response("Unauthorized", { status: 401 });
    }

    if (deps.env("STRIPE_WEBHOOK_RECOVERY_ENABLED") !== "true") {
      return new Response("Stripe webhook recovery is disabled", { status: 503 });
    }

    const supabaseUrl = deps.env("SUPABASE_URL");
    const recoverySecret = deps.env("STRIPE_WEBHOOK_RECOVERY_SECRET");
    if (!supabaseUrl || !recoverySecret) {
      return new Response("Recovery is not configured", { status: 503 });
    }

    let endpoint: URL;
    try {
      endpoint = new URL(supabaseUrl);
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
        return new Response("Invalid Supabase URL configuration", { status: 503 });
      }
    } catch {
      return new Response("Invalid Supabase URL configuration", { status: 503 });
    }

    const admin = deps.createAdmin(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const startedAt = performance.now();
    const { data, error } = await admin.rpc("list_stripe_webhook_recovery_candidates", {
      p_limit: BATCH_SIZE,
    });
    if (error || !Array.isArray(data)) {
      return new Response("Could not list Stripe recovery candidates", { status: 503 });
    }

    // Enforce the batch cap again at the Edge Function boundary. The RPC
    // should honor p_limit, but its response is still treated as untrusted input.
    const candidates = data.slice(0, BATCH_SIZE);
    let processed = 0;
    let retryable = 0;
    let invalid = 0;
    let attemptsNearCeiling = 0;
    let oldestCandidateAgeSeconds = 0;
    let nextIndex = 0;

    const processCandidate = async (candidate: unknown) => {
      if (!candidate || typeof candidate !== "object" ||
          typeof (candidate as Record<string, unknown>).stripe_event_id !== "string" ||
          !MAX_EVENT_ID.test((candidate as Record<string, unknown>).stripe_event_id as string)) {
        invalid++;
        return;
      }

      const candidateRecord = candidate as Record<string, unknown>;
      const eventId = candidateRecord.stripe_event_id as string;
      if (typeof candidateRecord.received_at === "string") {
        const receivedAtMs = Date.parse(candidateRecord.received_at);
        if (Number.isFinite(receivedAtMs)) {
          oldestCandidateAgeSeconds = Math.max(
            oldestCandidateAgeSeconds,
            Math.max(0, Math.floor((Date.now() - receivedAtMs) / 1000)),
          );
        }
      }
      // Attempt eight is the terminal ceiling. A candidate already at seven
      // attempts is about to consume its final permitted attempt.
      if (typeof candidateRecord.attempt_count === "number" &&
          Number.isInteger(candidateRecord.attempt_count) &&
          candidateRecord.attempt_count >= 7) {
        attemptsNearCeiling++;
      }
      try {
        const response = await deps.fetchWebhook(
          new URL("/functions/v1/stripe-webhook", endpoint).toString(),
          {
            method: "POST",
            headers: {
              "authorization": `Bearer ${serviceRoleKey}`,
              "apikey": serviceRoleKey,
              "content-type": "application/json",
              "x-autonomiq-stripe-recovery": recoverySecret,
            },
            body: JSON.stringify({ event_id: eventId }),
            signal: AbortSignal.timeout(15_000),
            redirect: "error",
          },
        );
        if (response.ok) processed++;
        else retryable++;
      } catch {
        retryable++;
      }
    };

    // Four concurrent requests keep a 20-event batch comfortably below the
    // Edge Function wall-clock budget while each event is independently claimed
    // by the webhook ledger before reconciliation.
    const workerCount = Math.min(4, candidates.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= candidates.length) return;
        await processCandidate(candidates[index]);
      }
    }));

    return Response.json({
      checked: candidates.length,
      processed,
      retryable,
      invalid,
      attempts_near_ceiling: attemptsNearCeiling,
      oldest_candidate_age_seconds: candidates.length > 0 ? oldestCandidateAgeSeconds : null,
      duration_ms: Math.max(0, Math.round(performance.now() - startedAt)),
      enabled: true,
    });
  };
}
