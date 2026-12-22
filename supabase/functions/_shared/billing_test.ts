import { getBillingAccess, type BillingSnapshot } from "./billing.ts";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${expected}, received ${actual}`);
}

const now = Date.parse("2026-12-22T12:00:00.000Z");

Deno.test("trial grants access only before its recorded end", () => {
  const snapshot: BillingSnapshot = { status: "trialing", trialEndsAt: "2026-12-23T12:00:00.000Z" };
  assertEqual(getBillingAccess(snapshot, now), "full", "active trial");
  assertEqual(getBillingAccess(snapshot, Date.parse("2026-12-23T12:00:00.000Z")), "none", "expired trial");
  assertEqual(getBillingAccess({ status: "trialing" }, now), "none", "missing trial end fails closed");
});

Deno.test("active subscriptions grant full access", () => {
  assertEqual(getBillingAccess({ status: "active" }, now), "full", "active subscription");
});

Deno.test("past due subscriptions receive exactly seven days of grace", () => {
  const snapshot: BillingSnapshot = { status: "past_due", pastDueSince: "2026-12-20T12:00:00.000Z" };
  assertEqual(getBillingAccess(snapshot, now), "grace", "inside grace");
  assertEqual(getBillingAccess(snapshot, Date.parse("2026-12-27T12:00:00.000Z")), "limited", "grace boundary");
  assertEqual(getBillingAccess({ status: "past_due" }, now), "limited", "missing start fails closed");
});

Deno.test("cancellation at period end preserves access only until period end", () => {
  const snapshot: BillingSnapshot = {
    status: "canceled",
    cancelAtPeriodEnd: true,
    currentPeriodEnd: "2026-12-23T12:00:00.000Z",
  };
  assertEqual(getBillingAccess(snapshot, now), "full", "paid period remains");
  assertEqual(getBillingAccess(snapshot, Date.parse("2026-12-23T12:00:00.000Z")), "none", "period ended");
  assertEqual(getBillingAccess({ ...snapshot, cancelAtPeriodEnd: false }, now), "none", "immediate cancellation");
});

Deno.test("unpaid, incomplete, paused and not-started states fail closed", () => {
  for (const status of ["not_started", "unpaid", "incomplete", "incomplete_expired", "paused"] as const) {
    assertEqual(getBillingAccess({ status }, now), "none", status);
  }
});
