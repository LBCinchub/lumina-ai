// Temporary OPEN-ENROLLMENT OVERLAY for the EXISTING Free plan (LBC AI only).
//
// What this is: a single, reversible policy block that says whether the Free
// plan is currently open to every eligible regular user without an invitation,
// a paid subscription or a payment card.
//
// What it deliberately is NOT:
// - it never unlocks a paid capability: the enrolled plan is 'free', and the
//   entitlements below are read from the constants that already enforce Free
//   (one active agent, one autopilot task, the existing daily message caps);
// - it never writes a subscription record, so there is no data backfill, no
//   record to delete at the cutoff and no charge to reverse;
// - it never touches a paying user's plan, an admin session, tenant isolation,
//   authentication or provider settings.
//
// Expiration: decided from the server clock alone. At the cutoff the overlay
// reports 'closed', which is the app's baseline (Free is the default plan and
// the existing Free limits keep applying) — nothing changes for any account.
// Reverting is this one block: change or remove it and the app is back to
// baseline with no data work.
import { isFounderEmail } from "./security.ts";
import { PLAN_RANK } from "./tiers.ts";
import { AGENT_ACTIVE_LIMIT, AGENT_TASK_ACTIVE_LIMIT } from "./userAgents.ts";

// "till 1-1-2027" = the start of 1 Jan 2027 in America/Toronto (EST, UTC-5).
export const FREE_ENROLLMENT = {
  id: 'lbc-ai-free-open-enrollment-2026',
  opens_at: '2026-12-02T00:00:00.000Z',
  closes_at: '2027-01-01T05:00:00.000Z',
  closes_label: 'December 31, 2026 at midnight (America/Toronto)',
};

// Free entitlements, taken from the constants that already enforce Free.
export const FREE_ENTITLEMENTS = [
  `${AGENT_ACTIVE_LIMIT} LBC AI Agent`,
  `${AGENT_TASK_ACTIVE_LIMIT} Autopilot Task`,
  'Everything Included Free — No Premium, No Upgrade',
];

function toMs(value) {
  if (typeof value === 'number') return value;
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function enrollmentWindow(nowMs = Date.now()) {
  const now = toMs(nowMs);
  const opens = toMs(FREE_ENROLLMENT.opens_at);
  const closes = toMs(FREE_ENROLLMENT.closes_at);
  return {
    window_id: FREE_ENROLLMENT.id,
    opens_at: FREE_ENROLLMENT.opens_at,
    closes_at: FREE_ENROLLMENT.closes_at,
    closes_label: FREE_ENROLLMENT.closes_label,
    open: Number.isFinite(now) && now >= opens && now < closes,
    ended: Number.isFinite(now) && now >= closes,
  };
}

// A canonical subscription is paid only when it is a real paid plan, active,
// and not expired — the same predicate getUserPlan already applies.
export function canonicalIsPaid(canonical, nowMs = Date.now()) {
  if (!canonical) return false;
  const rank = PLAN_RANK[canonical.plan];
  if (typeof rank !== 'number' || rank <= 0) return false;
  if (canonical.subscription_status !== 'active') return false;
  if (!canonical.subscription_expires_at) return true;
  const expires = toMs(canonical.subscription_expires_at);
  return Number.isFinite(expires) && expires > toMs(nowMs);
}

// Pure decision for one session user. Reads nothing and writes nothing, so the
// same inputs always produce the same answer and no account is ever modified.
export function resolveEnrollment({ user = null, canonical = null, nowMs = Date.now() } = {}) {
  const window = enrollmentWindow(nowMs);
  const base = {
    window_id: window.window_id,
    open: window.open,
    ended: window.ended,
    opens_at: window.opens_at,
    closes_at: window.closes_at,
    closes_label: window.closes_label,
  };

  // The owner session previews at Ultra (as getUserPlan already does) and an
  // admin session is staff: neither is enrolled, and neither is modified.
  if (isFounderEmail(user?.email)) return { ...base, state: 'staff', enrolled: false, plan: 'ultra' };
  if (user?.role === 'admin') return { ...base, state: 'staff', enrolled: false, plan: 'free' };

  // A paying user is never touched by the overlay.
  if (canonicalIsPaid(canonical, nowMs)) {
    return { ...base, state: 'paid', enrolled: false, plan: canonical.plan };
  }

  // After the cutoff the overlay is closed and the account sits at baseline:
  // an existing Free account keeps exactly the Free plan it already had.
  if (window.ended) return { ...base, state: 'closed', enrolled: false, plan: 'free' };

  if (!window.open) return { ...base, state: 'scheduled', enrolled: false, plan: 'free' };

  return { ...base, state: 'enrolled', enrolled: true, plan: 'free', entitlements: FREE_ENTITLEMENTS };
}

// Public, non-personal view of the window for the landing page. Contains no
// user data and no account state.
export function publicEnrollmentStatus(nowMs = Date.now()) {
  const window = enrollmentWindow(nowMs);
  return {
    window_id: window.window_id,
    open: window.open,
    ended: window.ended,
    opens_at: window.opens_at,
    closes_at: window.closes_at,
    closes_label: window.closes_label,
    plan: 'free',
    free_entitlements: FREE_ENTITLEMENTS,
    requires_invitation: false,
    requires_payment: false,
    requires_card: false,
  };
}