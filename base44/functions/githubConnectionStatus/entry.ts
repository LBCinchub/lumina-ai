import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { probeConnection } from '../../shared/connectionProbe.ts';

// Status of the CALLER's own GitHub connection. connected=true ONLY when
// GitHub confirmed the account — same truth as githubOverview, so /github
// and /browser can never disagree. Unverified stored grants report
// needs_reconnect/unknown with connected=false. Safe metadata only.
export default async function (req) {
  const base44 = createClientFromRequest(req);
  let user = null;
  try { user = await base44.auth.me(); } catch (_) {}
  if (!user) return Response.json({ connected: false, state: 'signed_out', error: 'Unauthorized' }, { status: 401 });

  const p = await probeConnection(base44, 'github', 10000);
  return Response.json({
    connected: p.state === 'connected',
    verified: p.state === 'connected',
    state: p.state,
    reason: p.reason || null,
    login: p.login || null,
  });
}
