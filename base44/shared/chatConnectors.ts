// Chat intent for connecting a service. Recognition is deterministic: a verb
// plus a service name from the server directory. Nothing here connects, and no
// token, scope string or credential is ever produced or shown — the reply
// explains the access in plain language and hands off to the real OAuth flow
// behind a button the user presses.
import { directiveText } from './actionIntent.ts';
import { matchService, unavailableReason } from './connectorCatalog.ts';
import { serviceStatus } from './connectorStatus.ts';

export const CONNECT_MARKER = '__CONNECT__';

const CONNECT_VERB = /\b(connect|reconnect|link|integrate|authori[sz]e|sign ?in to|log ?in to)\b/;
const DISCONNECT_VERB = /\b(disconnect|unlink|revoke|remove (my |the )?(access|connection))\b/;

export function detectConnectorIntent(message: string) {
  const t = directiveText(message).toLowerCase().trim();
  if (!t || t.length > 240) return null;
  if (!CONNECT_VERB.test(t) && !DISCONNECT_VERB.test(t)) return null;

  const service = matchService(t);
  if (service) {
    if (DISCONNECT_VERB.test(t)) return { kind: 'disconnect', service };
    if (/\breconnect\b/.test(t) || /\bconnect\b[^.]{0,30}\bagain\b/.test(t)) return { kind: 'reconnect', service };
    return { kind: 'connect', service };
  }

  // "connect my bank account" — a connect request with no service we support.
  if (CONNECT_VERB.test(t) && /\b(account|app|service|integration|tool)\b/.test(t)) return { kind: 'unknown' };
  return null;
}

const ACCESS_INTRO: Record<string, string> = {
  gmail: 'Connecting Gmail lets LBC AI work inside your own mailbox:',
  googlecalendar: 'Connecting Google Calendar lets LBC AI work with your own calendar:',
  github: 'Connecting GitHub lets LBC AI work with your own repositories:',
};

function permissionsBlock(name: string, permissions: string[]) {
  const intro = ACCESS_INTRO[name.toLowerCase()] || `Connecting ${name} lets LBC AI:`;
  return `${intro}\n\n${permissions.map((p) => `- ${p}`).join('\n')}`;
}

const marker = (id: string) => `\n\n${CONNECT_MARKER}${id}__`;

// Written when the user comes back from the provider without a verified
// connection. It never claims success, and it names the likely cause instead
// of asking them to "try again".
export function connectFailedMessage(service: any, state: string) {
  const isGoogle = ['gmail', 'googlecalendar', 'googledrive', 'googlesheets', 'googledocs'].includes(service.id);
  const opening =
    state === 'needs_reconnect'
      ? `${service.name} still needs to be reconnected: the provider rejected the saved connection.`
      : `${service.name} was not connected. The authorization did not complete, so nothing changed on your account.`;

  if (!isGoogle) {
    return `${opening}\n\nYou can start it again whenever you're ready.${marker(service.id)}`;
  }

  return `${opening}\n\nGoogle refused the authorization itself, which is not a password problem. The usual reasons are:\n\n- The Google consent screen for this app is still in testing and your address is not on its test-user list.\n- The Gmail read and send permissions have not been approved for the app yet.\n- A Workspace admin policy blocks apps that have not completed Google verification.\n\nAn owner can check those on the OAuth client behind this workspace's ${service.name} connection in Dashboard → Integrations. Once they are set, retry here.${marker(
    service.id
  )}`;
}

export async function handleConnectorIntent(intent: any, { base44 }: any) {
  if (intent.kind === 'unknown') {
    return {
      content:
        "I couldn't match that to a service I can connect. The directory lists what is available for this workspace: [Connected services](/services). Nothing was connected.",
      service: null,
    };
  }

  const service = intent.service;
  const status = await serviceStatus(base44, service);
  const name = service.name;

  if (intent.kind === 'disconnect') {
    return {
      content: `I won't disconnect ${name} from here, because removing access is not something I do on a guess. Open [Connected services](/services), find ${name} and use Disconnect there. Nothing was changed.`,
      service: service.id,
    };
  }

  if (status.state === 'unavailable') {
    return {
      content: `I can't connect ${name} to your account yet. ${unavailableReason(service)} Nothing was connected.\n\n[Connected services](/services) shows what is available today, and an owner or workspace admin can add ${name} for the workspace.`,
      service: service.id,
    };
  }

  if (status.state === 'connected') {
    const who = status.account ? ` as ${status.account}` : '';
    return {
      content: `${name} is already connected${who}. I checked with the provider just now.\n\n${
        service.id === 'gmail'
          ? 'Ask me to find or read a message any time. If you want one sent, I will show you the exact text and wait for your yes before sending.'
          : 'Ask me to use it whenever it helps, and anything that writes or sends waits for your approval.'
      }\n\n[Manage in Connected services](/services)`,
      service: service.id,
    };
  }

  if (status.state === 'needs_reconnect') {
    return {
      content: `${name} needs to be reconnected: the provider rejected the saved connection, which usually means it expired or was revoked.\n\n${permissionsBlock(
        name,
        service.permissions
      )}\n\nReconnecting opens the provider's own consent screen. Nothing is connected until you approve it there.${marker(service.id)}`,
      service: service.id,
    };
  }

  if (status.state === 'unknown') {
    return {
      content: `I couldn't verify your ${name} connection just now, so I won't claim it is connected. Try again in a moment, or reconnect from [Connected services](/services). Nothing was changed.`,
      service: service.id,
    };
  }

  return {
    content: `${name} isn't connected to your LBC AI account yet.\n\n${permissionsBlock(
      name,
      service.permissions
    )}\n\nThe provider shows its own consent screen and you can revoke access at any time. LBC AI never sees your password and never displays or stores the provider's tokens. Nothing is connected until you press the button below and finish on the provider's page.${marker(
      service.id
    )}`,
    service: service.id,
  };
}