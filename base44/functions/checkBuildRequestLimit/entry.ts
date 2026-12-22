import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// FREE FOR EVERYONE (owner decision, 2026-12-22): no request caps and no
// subscribe/upgrade prompts. Any signed-in user is always allowed.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({
      allowed: true,
      blocked: false,
      unlimited: true,
      requests_remaining: null,
      subscription_status: 'free',
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
