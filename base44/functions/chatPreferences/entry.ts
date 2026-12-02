import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ensurePreferences, sanitizePreferences, publicPreferences } from '../../shared/chatPreferences.ts';
import { publicModes } from '../../shared/assistantModes.ts';

// Reads and updates the signed-in owner's chat preferences. One record per
// owner, always derived from the verified session, never from the payload.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const db = base44.asServiceRole;
    const modes = publicModes();

    if (body?.action !== 'update') {
      const prefs = await ensurePreferences(db, user);
      return Response.json({ preferences: publicPreferences(prefs), modes });
    }

    const patch = sanitizePreferences(body?.preferences);
    if (Object.keys(patch).length === 0) {
      return Response.json({ error: 'No valid preference fields were provided' }, { status: 400 });
    }

    const current = await ensurePreferences(db, user);
    const updated = await db.entities.ChatPreference.update(current.id, {
      ...patch,
      changed_at: new Date().toISOString(),
    });

    return Response.json({ preferences: publicPreferences(updated), modes });
  } catch (error) {
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
}