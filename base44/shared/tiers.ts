// Shared plan-tier helpers for LBC AI backend functions. Server-side only.
// FREE FOR EVERYONE (owner decision, 2026-12-22): every signed-in user gets
// full Ultra-level access at no cost. There is no premium/upgrade gating —
// Google/Gmail/Calendar connect, live web search, document generation,
// memory, automations, Deep Search, connectors, sub-agents, skills and
// image generation are all included free. Plan names/ranks are kept only so
// existing capability metadata keeps working; getUserPlan always returns
// the top tier and never blocks a request behind a paid plan.

export const PLAN_RANK = { free: 0, superagent: 1, ultra: 2 };

export function planAtLeast(plan, minimum) {
  return (PLAN_RANK[plan] || 0) >= (PLAN_RANK[minimum] || 0);
}

// Everyone is on the top tier, free. No subscription record, payment, or
// upgrade is ever required to use a capability.
export async function getUserPlan(client, user) {
  return 'ultra';
}
