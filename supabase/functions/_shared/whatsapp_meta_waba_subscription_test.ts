import {
  subscribeAndVerifyWhatsAppWaba,
  type WhatsAppWabaSubscriptionConfig,
  type WhatsAppWabaSubscriptionInput,
} from "./whatsapp_meta_waba_subscription.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const input: WhatsAppWabaSubscriptionInput = {
  wabaId: "123456789012345",
  accessToken: "test-business-access-token-value",
};
const config: WhatsAppWabaSubscriptionConfig = { apiVersion: "v27.0", appId: "112233445566" };

Deno.test("subscribes only when explicitly invoked and verifies app visibility with read-after-write", async () => {
  const calls: { method: string; url: URL; authorization: string | null }[] = [];
  const result = await subscribeAndVerifyWhatsAppWaba(input, config, async (request, init) => {
    calls.push({
      method: init?.method || "GET",
      url: new URL(String(request)),
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    return calls.length === 1 ? json({ success: true }) : json({ data: [{ id: config.appId }] });
  });
  assert(result.ok && result.subscribed && result.verified, "successful subscription must be verified");
  assert(calls.length === 2, "expected exactly one POST and one GET");
  assert(calls[0].method === "POST" && calls[1].method === "GET", "must subscribe then verify");
  assert(calls.every(call => call.url.pathname === "/v27.0/123456789012345/subscribed_apps"), "WABA endpoint mismatch");
  assert(calls.every(call => call.authorization === "Bearer " + input.accessToken), "server token must be used only in authorization header");
});

Deno.test("rejects malformed configuration and input before any provider request", async () => {
  let called = false;
  const fetcher = async () => { called = true; return json({ success: true }); };
  const invalid = await subscribeAndVerifyWhatsAppWaba({ ...input, wabaId: "bad" }, config, fetcher);
  const invalidConfig = await subscribeAndVerifyWhatsAppWaba(input, { ...config, apiVersion: "latest" }, fetcher);
  assert(!invalid.ok && invalid.error === "invalid_input", "invalid WABA must be rejected");
  assert(!invalidConfig.ok && invalidConfig.error === "invalid_input", "invalid API version must be rejected");
  assert(!called, "invalid input must not make a provider request");
});

Deno.test("does not claim success when Meta rejects the subscription", async () => {
  const result = await subscribeAndVerifyWhatsAppWaba(input, config, async () =>
    json({ error: { message: "private provider detail" } }, 403));
  assert(!result.ok && result.error === "provider_rejected", "provider rejection must be generic");
  assert(!JSON.stringify(result).includes("private provider detail"), "provider details must not leak");
});

Deno.test("does not claim success when the POST response is malformed or unsuccessful", async () => {
  const malformed = await subscribeAndVerifyWhatsAppWaba(input, config, async () => json({}));
  const unsuccessful = await subscribeAndVerifyWhatsAppWaba(input, config, async () => json({ success: false }));
  assert(!malformed.ok && malformed.error === "invalid_provider_response", "malformed response must fail closed");
  assert(!unsuccessful.ok && unsuccessful.error === "invalid_provider_response", "false success must fail closed");
});

Deno.test("requires the GET response to show the AUTONOMIQ app ID", async () => {
  let calls = 0;
  const result = await subscribeAndVerifyWhatsAppWaba(input, config, async () => {
    calls++;
    return calls === 1 ? json({ success: true }) : json({ data: [{ id: "998877665544" }] });
  });
  assert(!result.ok && result.error === "subscription_not_visible", "missing app ID must not be reported as connected");
});

Deno.test("maps network and verification failures without leaking credentials", async () => {
  const network = await subscribeAndVerifyWhatsAppWaba(input, config, async () => {
    throw new Error("private network error");
  });
  assert(!network.ok && network.error === "provider_unavailable", "network error must be generic");

  let calls = 0;
  const verifyFailure = await subscribeAndVerifyWhatsAppWaba(input, config, async () => {
    calls++;
    return calls === 1 ? json({ success: true }) : json({ error: { message: "private token data" } }, 401);
  });
  assert(!verifyFailure.ok && verifyFailure.error === "provider_rejected", "verification failure must be generic");
  assert(!JSON.stringify([network, verifyFailure]).includes("private"), "provider details must not leak");
});
