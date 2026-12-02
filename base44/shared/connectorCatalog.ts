// First-party directory of the services LBC AI can act on. It is the single
// source of truth for names, permission wording and whether a service can be
// connected at all in this workspace.
//
// mode:
//  - app_user          a workspace connector is registered; each person
//                      connects their own account (connectAppUser).
//  - needs_registration no OAuth app is registered in this workspace yet, so
//                      nobody can connect a personal account. Stated plainly.
//  - shared_only       the provider only allows one owner-level connection.
//
// No token, secret or credential is ever part of this catalog.
import { GMAIL_CONNECTOR_ID } from './autopilotActions.ts';
import { GITHUB_CONNECTOR_ID } from './security.ts';
import { CALENDAR_CONNECTOR_ID } from './meetingContext.ts';

export type ServiceMode = 'app_user' | 'needs_registration' | 'shared_only';

export type Service = {
  id: string;
  name: string;
  integration_type: string;
  category: string;
  summary: string;
  permissions: string[];
  capabilities: string[];
  keywords: string[];
  mode: ServiceMode;
  connector_id?: string;
  probe?: 'gmail' | 'github' | 'googlecalendar';
};

export const SERVICES: Service[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    integration_type: 'gmail',
    category: 'Email',
    summary: 'Search and read your mail, and send messages you have approved.',
    permissions: [
      'Search and read messages in your mailbox',
      'Send a message you asked for, only after you approve the exact text',
      'See the address of the account you connected',
    ],
    capabilities: ['Search mail', 'Read and summarise threads', 'Send with approval'],
    keywords: ['gmail', 'google mail', 'inbox', 'mail', 'email'],
    mode: 'app_user',
    connector_id: GMAIL_CONNECTOR_ID,
    probe: 'gmail',
  },
  {
    id: 'googlecalendar',
    name: 'Google Calendar',
    integration_type: 'googlecalendar',
    category: 'Calendar',
    summary: 'See your upcoming events so briefings and tasks fit your day.',
    permissions: [
      'Read your calendar list and upcoming events',
      'Create an event only when you ask for one',
    ],
    capabilities: ['Read upcoming events', 'Attach meetings to projects'],
    keywords: ['calendar', 'google calendar', 'meetings', 'schedule'],
    mode: 'app_user',
    connector_id: CALENDAR_CONNECTOR_ID,
    probe: 'googlecalendar',
  },
  {
    id: 'github',
    name: 'GitHub',
    integration_type: 'github',
    category: 'Code',
    summary: 'Read your repositories and ship approved changes to a branch.',
    permissions: [
      'Read repositories and pull requests you can access',
      'Push a change only after you approve the exact files',
    ],
    capabilities: ['Read code', 'List pull requests', 'Push approved changes'],
    keywords: ['github', 'repo', 'repository', 'pull request', 'git'],
    mode: 'app_user',
    connector_id: GITHUB_CONNECTOR_ID,
    probe: 'github',
  },
  {
    id: 'googledrive',
    name: 'Google Drive',
    integration_type: 'googledrive',
    category: 'Files',
    summary: 'Bring documents from your Drive into your knowledge sources.',
    permissions: ['Read the files you pick', 'List files you can access'],
    capabilities: ['Read files', 'Import documents'],
    keywords: ['drive', 'google drive', 'files'],
    mode: 'needs_registration',
  },
  {
    id: 'googlesheets',
    name: 'Google Sheets',
    integration_type: 'googlesheets',
    category: 'Files',
    summary: 'Read and update the spreadsheets you choose.',
    permissions: ['Read the spreadsheets you pick', 'Write rows only when you ask'],
    capabilities: ['Read sheets', 'Append rows'],
    keywords: ['sheets', 'spreadsheet', 'google sheets'],
    mode: 'needs_registration',
  },
  {
    id: 'googledocs',
    name: 'Google Docs',
    integration_type: 'googledocs',
    category: 'Files',
    summary: 'Draft into and read from your own documents.',
    permissions: ['Read the documents you pick', 'Create a document when you ask'],
    capabilities: ['Read docs', 'Create drafts'],
    keywords: ['google docs', 'docs', 'document'],
    mode: 'needs_registration',
  },
  {
    id: 'notion',
    name: 'Notion',
    integration_type: 'notion',
    category: 'Docs',
    summary: 'Search your pages and keep notes in sync.',
    permissions: ['Read pages you share', 'Add a page only when you ask'],
    capabilities: ['Search pages', 'Create notes'],
    keywords: ['notion', 'wiki', 'pages'],
    mode: 'needs_registration',
  },
  {
    id: 'slack',
    name: 'Slack',
    integration_type: 'slack',
    category: 'Team chat',
    summary: 'Read the channels you choose and draft replies.',
    permissions: ['Read messages in channels you pick', 'Send only after you approve the text'],
    capabilities: ['Read channels', 'Draft messages'],
    keywords: ['slack', 'channel', 'workspace chat'],
    mode: 'needs_registration',
  },
  {
    id: 'microsoft_teams',
    name: 'Microsoft Teams',
    integration_type: 'microsoft_teams',
    category: 'Team chat',
    summary: 'Follow the team conversations you choose.',
    permissions: ['Read channels you pick', 'Post only after you approve the text'],
    capabilities: ['Read channels', 'Draft messages'],
    keywords: ['teams', 'microsoft teams'],
    mode: 'needs_registration',
  },
  {
    id: 'outlook',
    name: 'Outlook',
    integration_type: 'outlook',
    category: 'Email',
    summary: 'Search and read your Outlook mail, and send approved messages.',
    permissions: ['Search and read your mailbox', 'Send only after you approve the text'],
    capabilities: ['Search mail', 'Read threads', 'Send with approval'],
    keywords: ['outlook', 'hotmail', 'microsoft mail'],
    mode: 'needs_registration',
  },
  {
    id: 'linear',
    name: 'Linear',
    integration_type: 'linear',
    category: 'Tasks',
    summary: 'Read your issues and open new ones when you ask.',
    permissions: ['Read issues you can access', 'Create an issue only when you ask'],
    capabilities: ['Read issues', 'Create issues'],
    keywords: ['linear', 'issues'],
    mode: 'needs_registration',
  },
  {
    id: 'jira',
    name: 'Jira',
    integration_type: 'jira',
    category: 'Tasks',
    summary: 'Read tickets and keep status in step with your work.',
    permissions: ['Read tickets you can access', 'Comment only when you ask'],
    capabilities: ['Read tickets', 'Add comments'],
    keywords: ['jira', 'tickets', 'atlassian'],
    mode: 'needs_registration',
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    integration_type: 'dropbox',
    category: 'Files',
    summary: 'Pull files from your Dropbox into a conversation.',
    permissions: ['Read the files you pick'],
    capabilities: ['Read files', 'Import documents'],
    keywords: ['dropbox'],
    mode: 'needs_registration',
  },
  {
    id: 'airtable',
    name: 'Airtable',
    integration_type: 'airtable',
    category: 'Data',
    summary: 'Read and add rows in the bases you choose.',
    permissions: ['Read the bases you pick', 'Write rows only when you ask'],
    capabilities: ['Read bases', 'Add records'],
    keywords: ['airtable', 'base', 'records'],
    mode: 'needs_registration',
  },
  {
    id: 'hubspot',
    name: 'HubSpot',
    integration_type: 'hubspot',
    category: 'CRM',
    summary: 'Look up contacts and deals while you plan.',
    permissions: ['Read contacts and deals you can access'],
    capabilities: ['Read contacts', 'Read deals'],
    keywords: ['hubspot', 'crm', 'deals', 'contacts'],
    mode: 'needs_registration',
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    integration_type: 'salesforce',
    category: 'CRM',
    summary: 'Read accounts and opportunities you can access.',
    permissions: ['Read records you can access'],
    capabilities: ['Read accounts', 'Read opportunities'],
    keywords: ['salesforce', 'accounts', 'opportunities'],
    mode: 'needs_registration',
  },
  {
    id: 'figma_files',
    name: 'Figma',
    integration_type: 'figma_files',
    category: 'Design',
    summary: 'Read design files the owner has connected.',
    permissions: ['Read files the owner connected', 'Owner-level connection only'],
    capabilities: ['Read design files'],
    keywords: ['figma', 'design file', 'mockup'],
    mode: 'shared_only',
  },
  {
    id: 'x',
    name: 'X',
    integration_type: 'x',
    category: 'Social',
    summary: 'Draft posts for the owner-connected account.',
    permissions: ['Post only from the owner-connected account', 'Owner-level connection only'],
    capabilities: ['Draft posts'],
    keywords: ['twitter', 'tweet', 'x post'],
    mode: 'shared_only',
  },
  {
    id: 'square',
    name: 'Square',
    integration_type: 'square',
    category: 'Payments',
    summary: 'Read the owner-connected account for reporting.',
    permissions: ['Read payments the owner connected', 'Owner-level connection only'],
    capabilities: ['Read payments'],
    keywords: ['square', 'payments'],
    mode: 'shared_only',
  },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matches a service by name or keyword on word boundaries. Longest term wins,
// so "google calendar" never resolves to "calendar" alone.
export function matchService(text: string): Service | null {
  const t = ` ${String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')} `;
  let best: { service: Service; length: number } | null = null;
  for (const service of SERVICES) {
    for (const term of [service.name.toLowerCase(), ...service.keywords]) {
      const re = new RegExp(`(^| )${escapeRe(term)}(s|'s)?( |$)`);
      if (!re.test(t)) continue;
      if (!best || term.length > best.length) best = { service, length: term.length };
    }
  }
  return best?.service || null;
}

export function serviceById(id: string): Service | null {
  return SERVICES.find((s) => s.id === id) || null;
}

// Honest explanation for a service that cannot be connected in this workspace.
export function unavailableReason(service: Service): string {
  if (service.mode === 'shared_only') {
    return `Only the app owner can connect ${service.name}, and this workspace has no shared ${service.name} connection yet.`;
  }
  return `No ${service.name} OAuth app is registered for this workspace yet, so a personal ${service.name} account cannot be connected from LBC AI.`;
}

// Never returns a credential: only the identity the provider itself reports.
export function publicService(service: Service, extra: Record<string, any> = {}) {
  return {
    id: service.id,
    name: service.name,
    integration_type: service.integration_type,
    category: service.category,
    summary: service.summary,
    permissions: service.permissions,
    capabilities: service.capabilities,
    mode: service.mode,
    connector_id: service.connector_id || null,
    ...extra,
  };
}