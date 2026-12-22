// Shared plan-tier helpers for LBC AI backend functions. Server-side only.
//
// LIMITED-TIME PROMO (owner decision, 2026-12-22): every signed-in/email
// user gets full Ultra-level access free until the end of Jan 2, 2027
// (America/Toronto). After that cutoff, paid plans return: getUserPlan
// falls back to the canonical subscription record (pre-promo behavior).
// Free = basic chat only. Superagent = live web search + page reading,
// document generation, memory, automations, phone connect. Ultra = everything,
// including Deep Search, connectors, sub-agents, skills, image generation.
import { isFounderEmail } from "./security.ts";

export const PLAN_RANK = { free: 0, superagent: 1, ultra: 2 };

// End of Jan 2, 2027 in America/Toronto (EST = UTC-5).
export const PROMO_FREE_UNTIL = "2027-01-03T04:59:59.999Z";
export const PROMO_FREE_UNTIL_LABEL = "Jan 2, 2027";

export function isPromoActive(nowMs = Date.now()) {
  return nowMs <= Date.parse(PROMO_FREE_UNTIL);
}

export function planAtLeast(plan, minimum) {
  return (PLAN_RANK[plan] || 0) >= (PLAN_RANK[minimum] || 0);
}

// During the promo everyone is on the top tier, free — no subscription,
// payment, or upgrade required. After Jan 2, 2027 the canonical plan source
// applies again: the user's EARLIEST UserSubscription record (later records
// can never reset or quietly upgrade a tier). The founder session always
// previews at Ultra.
export async function getUserPlan(client, user) {
  if (isPromoActive()) return 'ultra';
  if (isFounderEmail(user?.email)) return 'ultra';
  let records = [];
  try {
    records = await client.entities.UserSubscription.filter({}, 'created_date', 10);
  } catch (_) {}
  const canonical = (records || [])[0];
  if (
    canonical &&
    typeof canonical.plan === 'string' &&
    PLAN_RANK[canonical.plan] !== undefined &&
    canonical.subscription_status === 'active' &&
    (!canonical.subscription_expires_at || new Date(canonical.subscription_expires_at).getTime() > Date.now())
  ) {
    return canonical.plan;
  }
  return 'free';
}
