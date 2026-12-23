import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Proxy to the LBC Agent Computer (headless Chromium, lbc-ai/agent-computer).
// Server-side only: AGENT_COMPUTER_URL + LBC_API_KEY from Base44 secrets
// (secrets.get first, Deno.env fallback), never in the browser. Auth required;
// owner = signed-in user, so sessions/tasks stay isolated per user.
async function secret(name: string): Promise<string> {
  try {
    const runtime: any = await import('base44:runtime');
    const v = runtime?.secrets?.get?.(name);
    if (v) return String(v).trim();
  } catch (_) { /* env fallback */ }
  try { return ((globalThis as any).Deno?.env?.get?.(name) || '').trim(); } catch (_) { return ''; }
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const base = (await secret('AGENT_COMPUTER_URL')).replace(/\/$/, '');
    if (!base) return Response.json({ connected: false, error: 'Agent computer not set up yet (AGENT_COMPUTER_URL secret missing in Base44).' }, { status: 200 });
    const key = await secret('LBC_API_KEY');
    if (!key) return Response.json({ connected: false, error: 'Agent computer not set up yet (LBC_API_KEY secret missing).' }, { status: 200 });
    const owner = String(user.email || user.id || 'owner');
    const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-LBC-Owner': owner };
    const call = async (path: string, init: any = {}) => {
      const r = await fetch(base + path, { ...init, headers, signal: AbortSignal.timeout(30000) });
      return { status: r.status, data: await r.json().catch(() => ({})) };
    };
    const action = String(body.action || 'status');
    if (action === 'status') {
      const r = await fetch(base + '/health', { signal: AbortSignal.timeout(10000) }).catch(() => null);
      const d: any = r ? await r.json().catch(() => ({})) : {};
      return Response.json({ connected: !!r?.ok && !!d.configured, health: d });
    }
    if (action === 'run') {
      let sessionId = body.sessionId;
      if (!sessionId) { const s = await call('/v1/sessions', { method: 'POST', body: '{}' }); sessionId = s.data?.id; }
      if (!sessionId) return Response.json({ error: 'Could not start agent computer session.' }, { status: 502 });
      const t = await call('/v1/tasks', { method: 'POST', body: JSON.stringify({ sessionId, steps: body.steps }) });
      return Response.json({ ...t.data, sessionId }, { status: t.status });
    }
    if (action === 'task') { const t = await call(`/v1/tasks/${encodeURIComponent(body.taskId)}`); return Response.json(t.data, { status: t.status }); }
    if (action === 'approve') { const t = await call(`/v1/tasks/${encodeURIComponent(body.taskId)}/approve`, { method: 'POST', body: JSON.stringify({ approved: body.approved !== false }) }); return Response.json(t.data, { status: t.status }); }
    if (action === 'cancel') { const t = await call(`/v1/tasks/${encodeURIComponent(body.taskId)}/cancel`, { method: 'POST', body: '{}' }); return Response.json(t.data, { status: t.status }); }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (_) {
    return Response.json({ connected: false, error: 'Agent computer unreachable.' }, { status: 502 });
  }
}
