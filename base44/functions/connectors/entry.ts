import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { directory, serviceStatus, resolveService } from '../../shared/connectorStatus.ts';
import { authorizeConversation } from '../../shared/conversationAccess.ts';
import { connectFailedMessage } from '../../shared/chatConnectors.ts';

// Connected services: the caller's own connection state for each supported
// service. Read-only toward the providers, and it never returns a token, a
// secret or a scope string — only state, the provider-reported account label
// and plain-language wording.
//
// actions:
//   directory  every service with its current state
//   status     one service by id
//   confirm    after the OAuth handoff: re-probe and, when the connection is
//              verified, write the confirmation into the conversation the user
//              started from so they land back in the same chat.
export default async function (req) {
  const base44 = createClientFromRequest(req);
  let user = null;
  try {
    user = await base44.auth.me();
  } catch (_) {}
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || 'directory');

  if (action === 'directory') {
    return Response.json({ services: await directory(base44) });
  }

  if (action === 'status') {
    const service = resolveService(body?.service);
    if (!service) return Response.json({ error: 'Unknown service' }, { status: 404 });
    return Response.json({ service: await serviceStatus(base44, service) });
  }

  if (action === 'confirm') {
    const service = resolveService(body?.service);
    if (!service) return Response.json({ error: 'Unknown service' }, { status: 404 });
    const conversationId = String(body?.conversation_id || '');
    if (!conversationId) return Response.json({ error: 'Missing conversation_id' }, { status: 400 });

    const db = base44.asServiceRole;
    // Ownership is an explicit server predicate, never the id alone.
    const convo = await authorizeConversation(db, user, conversationId);
    if (!convo) return Response.json({ error: 'Not found' }, { status: 404 });

    const status = await serviceStatus(base44, service);
    if (status.state !== 'connected') {
      // The provider did not confirm the connection. Say so in the thread the
      // user came from, with the likely cause, and never imply success.
      const content = connectFailedMessage(service, status.state);
      await db.entities.Message.create({ conversation_id: conversationId, role: 'assistant', content, owner_email: user.email });
      try {
        await db.entities.Conversation.update(conversationId, { last_message_at: new Date().toISOString() });
      } catch (_) {}
      return Response.json({ state: status.state, content });
    }

    const who = status.account ? ` as ${status.account}` : '';
    const content = `${service.name} is connected${who}. You're back in the same conversation, and I can use it from here.\n\n${
      service.id === 'gmail'
        ? 'Ask me to search or read a message any time. If you want one sent, I will show you the exact text and wait for your yes before sending.'
        : 'Anything that writes or sends waits for your approval first.'
    }`;
    await db.entities.Message.create({ conversation_id: conversationId, role: 'assistant', content, owner_email: user.email });
    try {
      await db.entities.Conversation.update(conversationId, { last_message_at: new Date().toISOString() });
    } catch (_) {}

    return Response.json({ state: status.state, content });
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 });
}