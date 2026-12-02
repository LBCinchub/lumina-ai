import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { PROVIDER_STATE, listCalls, startOutgoingCall, deleteCall } from '../../shared/voiceCalls.ts';
import { loadCallPreferences, updateCallPreferences } from '../../shared/callPreferences.ts';

// Only the consent flag and an optional number leave the server; the stored
// record itself (ids, owner email) stays here.
const publicSettings = (s: any) => ({
  consent_to_ai_disclosure: s?.consent_to_ai_disclosure === true,
  callback_number: s?.callback_number || '',
  changed_at: s?.changed_at || null,
});

// Voice call scaffold: owner-scoped call history plus an honest attempt path.
// No telephony provider is configured, so an attempt is recorded as a failed
// call with the real reason and is never shown as connected.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const db = base44.asServiceRole;
    const action = typeof body?.action === 'string' ? body.action : 'list';

    if (action === 'list') {
      const calls = await listCalls(db, user);
      const settings = await loadCallPreferences(db, user);
      return Response.json({ calls, provider: PROVIDER_STATE, settings: publicSettings(settings) });
    }

    if (action === 'get_settings') {
      const settings = await loadCallPreferences(db, user);
      return Response.json({ settings: publicSettings(settings), provider: PROVIDER_STATE });
    }

    if (action === 'update_settings') {
      const result = await updateCallPreferences(db, user, body?.settings || {});
      if (result?.error) return Response.json({ error: result.error }, { status: 400 });
      return Response.json({ settings: publicSettings(result.settings) });
    }

    if (action === 'start') {
      if (body?.direction && body.direction !== 'outgoing') {
        return Response.json({ error: 'Incoming calls can only be created by a connected provider' }, { status: 400 });
      }
      // Consent is required before anything is dialled: every call begins with
      // a spoken AI disclosure, and the owner has to allow that first.
      const settings = await loadCallPreferences(db, user);
      if (settings.consent_to_ai_disclosure !== true) {
        return Response.json({
          ok: false,
          code: 'consent_required',
          message: 'Turn on call consent first. Every call has to start with an AI disclosure.',
          provider: PROVIDER_STATE,
          call: null,
        });
      }

      const result = await startOutgoingCall({
        db,
        user,
        conversationId: body?.conversation_id,
      });
      return Response.json({ ...result, provider: PROVIDER_STATE, call: result.call });
    }

    if (action === 'delete') {
      const removed = await deleteCall({ db, user, callId: body?.call_id });
      if (!removed) return Response.json({ error: 'Not found' }, { status: 404 });
      return Response.json({ deleted: removed });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
}