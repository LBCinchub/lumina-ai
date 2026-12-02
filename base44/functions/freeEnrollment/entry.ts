import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { publicEnrollmentStatus, resolveEnrollment } from '../../shared/enrollmentPolicy.ts';

// Free-plan open-enrollment overlay — read-only.
//
// 'status' is public (the landing page asks it) and returns only the window and
// the Free entitlements: no user data, no account state.
// 'me' requires a signed-in session and returns that user's own enrollment,
// derived from the server clock plus their canonical subscription record.
//
// Nothing here writes: no subscription record is created, changed or deleted,
// so there is no backfill at the start and nothing to reverse at the cutoff,
// and a paying user's plan is only read.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : 'status';

    if (action === 'status') {
      return Response.json(publicEnrollmentStatus());
    }

    if (action !== 'me') {
      return Response.json({ error: 'Unknown action' }, { status: 400 });
    }

    let user = null;
    try {
      user = await base44.auth.me();
    } catch (_) {}
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const db = base44.asServiceRole;
    // This account's own canonical (earliest) record. Read only.
    const records = await db.entities.UserSubscription
      .filter({ created_by: user.email }, 'created_date', 10)
      .catch(() => []);
    const canonical = (records || [])[0] || null;

    return Response.json({
      enrollment: resolveEnrollment({ user, canonical, nowMs: Date.now() }),
    });
  } catch (_) {
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
}