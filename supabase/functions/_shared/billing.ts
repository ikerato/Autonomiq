export type BillingStatus =
  | "not_started"
  | "trialing"
  | "active"
  | "past_due"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "canceled"
  | "paused";

export type BillingAccess = "full" | "grace" | "limited" | "none";

export interface BillingSnapshot {
  status: BillingStatus;
  trialEndsAt?: string | null;
  pastDueSince?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
}

const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

function timestamp(value?: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Pure access policy. The caller must pass trusted server/database state. */
export function getBillingAccess(snapshot: BillingSnapshot, now = Date.now()): BillingAccess {
  switch (snapshot.status) {
    case "trialing": {
      const trialEnd = timestamp(snapshot.trialEndsAt);
      return trialEnd !== null && now < trialEnd ? "full" : "none";
    }
    case "active":
      return "full";
    case "past_due": {
      const since = timestamp(snapshot.pastDueSince);
      if (since === null) return "limited";
      return now < since + PAST_DUE_GRACE_MS ? "grace" : "limited";
    }
    case "canceled": {
      const periodEnd = timestamp(snapshot.currentPeriodEnd);
      return snapshot.cancelAtPeriodEnd === true && periodEnd !== null && now < periodEnd
        ? "full"
        : "none";
    }
    case "not_started":
    case "unpaid":
    case "incomplete":
    case "incomplete_expired":
    case "paused":
      return "none";
  }
}
