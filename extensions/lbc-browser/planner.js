// LBC Ultra task planner. No API keys in extension: calls lbchub.site
// Base44 function lbcExtensionPlan (auth cookie, server secret) -> lbc-ai-api.
// Falls back to local parser if signed out / offline.
import { parseTask, RISKY } from './taskParser.js';
export const PLAN_URL = 'https://lbchub.site/functions/lbcExtensionPlan';
const TYPES = ['open','search','click','type','fill','scroll','read','wait'];
export function sanitizeSteps(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).filter(s => s && TYPES.includes(s.type)).map(s => ({
    type: s.type,
    url: typeof s.url === 'string' ? s.url.slice(0, 2000) : undefined,
    query: typeof s.query === 'string' ? s.query.slice(0, 500) : undefined,
    target: typeof s.target === 'string' ? s.target.slice(0, 300) : undefined,
    value: typeof s.value === 'string' ? s.value.slice(0, 2000) : undefined,
    direction: s.direction === 'up' ? 'up' : 'down',
    label: String(s.label || s.type).slice(0, 300),
    risky: !!s.risky || RISKY.test(String(s.label || '') + ' ' + String(s.target || '')),
  }));
}
export async function planTask(text, page) {
  try {
    const r = await fetch(PLAN_URL, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: String(text).slice(0, 4000), page: page ? { title: page.title, url: page.url, text: String(page.text || '').slice(0, 6000) } : null }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && (d.reply || d.steps)) return { reply: d.reply || '', steps: sanitizeSteps(d.steps), source: 'lbc-ai' };
    if (r.status === 401) return { reply: 'Sign in at lbchub.site for smart planning — running simple steps for now.', steps: parseTask(text), source: 'local-signed-out' };
  } catch {}
  return { reply: '', steps: parseTask(text), source: 'local' };
}
