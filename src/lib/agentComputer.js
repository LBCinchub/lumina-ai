import { base44 } from '@/api/base44Client';

// Agent Computer (headless Chromium service in lbc-ai/agent-computer).
// Frontend NEVER holds LBC_API_KEY or the service URL secret: all calls go
// through the Base44 lbcAgentComputer proxy (auth + secrets server-side).
export async function agentComputer(action, payload = {}) {
  const res = await base44.functions.invoke('lbcAgentComputer', { action, ...payload });
  return res?.data || res || {};
}
export const agentComputerStatus = () => agentComputer('status');
export const agentComputerRun = (steps, sessionId) => agentComputer('run', { steps, sessionId });
export const agentComputerTask = (taskId) => agentComputer('task', { taskId });
export const agentComputerApprove = (taskId, approved) => agentComputer('approve', { taskId, approved });

// Tiny natural-language planner for the panel: "open hajwheels.com, then read"
// -> steps the service executes. Risky words are flagged server-side too.
export function planSteps(text = '') {
  const parts = String(text).split(/\bthen\b|,/i).map(s => s.trim()).filter(Boolean);
  const steps = [];
  for (const p of parts) {
    const url = p.match(/([a-z0-9-]+\.[a-z]{2,}(?:\/\S*)?)/i)?.[1];
    if (/^search/i.test(p)) steps.push({ action: 'search', query: p.replace(/^search( the web)?( for)?/i, '').trim() });
    else if (/screenshot/i.test(p)) steps.push({ action: 'screenshot' });
    else if (/read|summar/i.test(p)) steps.push({ action: 'read' });
    else if (/scroll/i.test(p)) steps.push({ action: 'scroll' });
    else if (/click/i.test(p)) steps.push({ action: 'click', label: p.replace(/.*click( on)?/i, '').trim() });
    else if (url) steps.push({ action: 'open', url: url.startsWith('http') ? url : 'https://' + url });
  }
  if (!steps.length && text.trim()) steps.push({ action: 'search', query: text.trim() });
  if (!steps.some(s => s.action === 'read' || s.action === 'screenshot')) steps.push({ action: 'read' });
  return steps.slice(0, 20);
}
export const AGENT_COMPUTER_SETUP = [
  'Deploy lbc-ai/agent-computer (Docker) on a small server or Fly/Railway/Render — not Vercel.',
  'Set LBC_API_KEY on that service (same key as the LBC API).',
  'In Base44 secrets set AGENT_COMPUTER_URL to its https address.',
  'Refresh lbchub.site — status below turns connected.',
];
