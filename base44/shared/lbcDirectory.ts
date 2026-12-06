// Canonical, public directory of the LBC ecosystem.
//
// One server-side source of truth for how LBC AI talks about LBC's own sites:
// name, purpose, canonical URL, aliases, affiliation, and verification
// status/source for each entry. Nothing here is private: no account data, no
// memories, no cross-app permissions, no credentials.
//
// Rules this file encodes:
//  - Only a CONFIRMED entry has a canonical URL and may be offered as a link.
//  - ROADMAP entries are planned, not live. They are never presented as a
//    destination, and their purpose is not invented.
//  - Partner/client businesses are separate companies, never described as
//    LBC-owned.
//  - Adding a site is a one-line change here; the chat prompt is generated
//    from this list, so the answer and the directory can never drift apart.

export type Verification = 'confirmed' | 'unconfirmed' | 'placeholder';
export type Affiliation = 'owned' | 'partner' | 'client';

export interface DirectoryEntry {
  id: string;
  name: string;
  domain: string;
  /** Canonical URL. Only set when the identity is confirmed and the site is live. */
  url: string | null;
  purpose: string;
  aliases: string[];
  affiliation: string;
  kind: Affiliation;
  verification: Verification;
  source: string;
}

// Confirmed public identity (owner-verified ecosystem check, Dec 2026).
export const LBC_DIRECTORY: DirectoryEntry[] = [
  {
    id: 'network',
    name: 'LBC.NETWORK',
    domain: 'lbc.network',
    url: 'https://lbc.network',
    purpose: 'LBC Network company site: who LBC is and an overview of the whole ecosystem.',
    aliases: ['lbc network', 'network site', 'company site', 'company', 'ecosystem overview'],
    affiliation: 'Company site for the LBC Network',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'protocol',
    name: 'LBCHUB.IO',
    domain: 'lbchub.io',
    url: 'https://lbchub.io',
    purpose: 'The LBC Protocol.',
    aliases: ['lbc protocol', 'protocol', 'hub io'],
    affiliation: 'LBC Network protocol site',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'community',
    name: 'LBC-HUB.COM',
    domain: 'lbc-hub.com',
    url: 'https://lbc-hub.com',
    purpose: 'Community, marketplace and ecosystem gateway.',
    aliases: ['the hub', 'hub', 'community', 'marketplace', 'gateway', 'community site'],
    affiliation: 'LBC Network community and marketplace gateway',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'ai',
    name: 'LBCHUB.SITE',
    domain: 'lbchub.site',
    url: 'https://lbchub.site',
    purpose: 'LBC AI chat and build workspace, and the home of LBC AI. This is the site you are on.',
    aliases: ['lbc ai', 'lbc ai ultra', 'the ai', 'chat', 'build', 'this site', 'here', 'ai workspace'],
    affiliation: 'LBC Network AI workspace; the home of LBC AI',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'auto',
    name: 'LBCHUB.TECH',
    domain: 'lbchub.tech',
    url: 'https://lbchub.tech',
    purpose: 'LBC Auto: shop management for auto repair shops.',
    aliases: ['lbc auto', 'auto', 'shop management', 'repairs', 'repair shop', 'car', 'vehicle', 'garage', 'mechanic', 'workshop'],
    affiliation: 'LBC Network product for auto repair shops',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'live',
    name: 'LBCHUB.LIVE',
    domain: 'lbchub.live',
    url: 'https://lbchub.live',
    purpose: 'Creator livestreaming.',
    aliases: ['live', 'livestream', 'livestreaming', 'streaming', 'broadcast', 'creators', 'creator'],
    affiliation: 'LBC Network livestreaming site for creators',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'give',
    name: 'LBCHUB.ORG',
    domain: 'lbchub.org',
    url: 'https://lbchub.org',
    purpose: 'Direct-support directory that connects donors to organizations.',
    aliases: ['direct support', 'donate', 'donation', 'donations', 'donors', 'giving', 'charity', 'organizations'],
    affiliation: 'LBC Network giving directory',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'browser',
    name: 'LBC.INK',
    domain: 'lbc.ink',
    url: 'https://lbc.ink',
    purpose: 'LBC Browser workspace.',
    aliases: ['lbc browser', 'browser', 'ink', 'browser workspace'],
    affiliation: 'LBC Network browser workspace',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
  {
    id: 'help',
    name: 'LBCHUB.SUPPORT',
    domain: 'lbchub.support',
    url: 'https://lbchub.support',
    purpose: 'Account and ecosystem help.',
    aliases: ['support', 'help', 'help center', 'account help', 'customer support', 'get help'],
    affiliation: 'LBC Network help site',
    kind: 'owned',
    verification: 'confirmed',
    source: 'owner-verified ecosystem check (Dec 2026)',
  },
];

// Roadmap: planned ecosystem names that are NOT publicly confirmed. No URL is
// offered for any of them, and no purpose is invented beyond the check result.
export const LBC_ROADMAP: DirectoryEntry[] = [
  {
    id: 'app',
    name: 'LBCHUB.APP',
    domain: 'lbchub.app',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub app'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'owned',
    verification: 'unconfirmed',
    source: 'public check could not confirm (Dec 2026)',
  },
  {
    id: 'shop',
    name: 'LBCHUB.SHOP',
    domain: 'lbchub.shop',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub shop'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'owned',
    verification: 'unconfirmed',
    source: 'public check could not confirm (Dec 2026)',
  },
  {
    id: 'art',
    name: 'LBCHUB.ART',
    domain: 'lbchub.art',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub art'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'owned',
    verification: 'unconfirmed',
    source: 'public check could not confirm (Dec 2026)',
  },
  {
    id: 'ca',
    name: 'LBCHUB.CA',
    domain: 'lbchub.ca',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub ca'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'owned',
    verification: 'unconfirmed',
    source: 'public check could not confirm (Dec 2026)',
  },
  {
    id: 'lbc-com',
    name: 'LBC.COM',
    domain: 'lbc.com',
    url: null,
    purpose: 'Roadmap name. Currently returns a hosting placeholder, so it is not a live LBC site.',
    aliases: ['lbc com'],
    affiliation: 'Not an active LBC Network site',
    kind: 'owned',
    verification: 'placeholder',
    source: 'returns a hosting placeholder (Dec 2026)',
  },
];

// Separate businesses. Empty until an affiliation is confirmed: never infer a
// partnership from a name, a customer record or a domain that looks similar.
export const LBC_PARTNERS: DirectoryEntry[] = [];

const ALL_ENTRIES = () => [...LBC_DIRECTORY, ...LBC_ROADMAP, ...LBC_PARTNERS];

// Canonical lookup by domain or alias. Returns only confirmed live entries, so
// callers can never surface an unverified site as a destination.
export function findConfirmedEntry(query: string): DirectoryEntry | null {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return null;
  return (
    LBC_DIRECTORY.find(e => q === e.domain || q.includes(e.domain) || e.aliases.includes(q)) || null
  );
}

// True when the message (or the recent thread it continues) is about LBC's own
// sites. Domain names and ecosystem words match on their own; capability words
// ("repairs", "support") only count alongside an ecosystem cue, so ordinary
// chat is never turned into a directory answer.
const ECOSYSTEM_CUE = /\b(lbc|lbc[- ]?hub|lbchub|ecosystem|your (site|sites|platform|product|products|apps?|network)|this site|which site|what sites?|all (your|the) sites|who are you|what are you|who (made|built|owns?) (you|lbc)|part of lbc)\b/i;

const DOMAIN_HINT = /\b(lbc\.network|lbchub\.(io|site|tech|live|org|support|app|shop|art|ca)|lbc[-.]hub\.com|lbc\.ink|lbc\.com)\b/i;

const TOPIC_HINT = /\b(repairs?|repair shop|auto shop|shop management|garage|mechanic|livestream|live stream|streaming|creators?|donate|donation|donors?|charity|browser|protocol|marketplace|community|help center|account help|direct support)\b/i;

export function isEcosystemQuestion(message: string, historyText = ''): boolean {
  const msg = String(message || '');
  if (DOMAIN_HINT.test(msg) || ECOSYSTEM_CUE.test(msg)) return true;
  if (TOPIC_HINT.test(msg)) return true;
  // A follow-up ("what about support?") inherits the topic of the thread.
  const recent = String(historyText || '').slice(-2000);
  return DOMAIN_HINT.test(recent) || ECOSYSTEM_CUE.test(recent);
}

const siteLine = (e: DirectoryEntry) =>
  `- ${e.name} — ${e.url} — ${e.purpose}`;

const roadmapLine = (e: DirectoryEntry) =>
  `- ${e.name} — no link — ${e.purpose}`;

const detailLine = (e: DirectoryEntry) =>
  `- ${e.name} | ${e.url ? e.url : 'no verified link'} | ${e.purpose} | affiliation: ${e.affiliation} | also called: ${e.aliases.join(', ')} | verification: ${e.verification} (${e.source})`;

// Always-on brief: identity, the verified sites with their purposes and links,
// and the answering rules. Small enough to sit in every turn so identity and
// "which site does X?" are right even without keyword detection.
export function ecosystemBrief(): string {
  return `LBC ECOSYSTEM (canonical, maintained server-side — the only verified source about LBC's own sites):
You are LBC AI, part of the LBC Network. If asked who you are or whether you are connected to LBC, say so plainly: "I'm LBC AI, part of the LBC Network." You are not an unaffiliated generic assistant.
${LBC_DIRECTORY.map(siteLine).join('\n')}

HOW TO ANSWER ABOUT LBC
- Answer the specific question first: name the one site that fits and give its link in the first sentence, then one line on why. Do not list the directory unless the user asks for the full list or all the sites.
- For clear questions about our ecosystem, answer from this list. Do not web-search the "LBC" acronym and do not bring in other organizations that share those letters.
- Only these domains are verified as LBC's. For any other domain, say you have no verified information that it belongs to LBC.
- Planned names (LBCHUB.APP, LBCHUB.SHOP, LBCHUB.ART, LBCHUB.CA, LBC.COM) are not live: say they are planned and unconfirmed, never offer them as a link or a place to go.
- Partner and client businesses are separate companies, never LBC-owned. No partner or client affiliation is confirmed.
- Never include the user's private context, memories, account data or connections in an answer about LBC.`;
}

// Full directory, used when the question is about the ecosystem or asks for the
// full list: adds aliases, affiliation and the verification trail per entry.
export function ecosystemDirectory(): string {
  return `LBC ECOSYSTEM DIRECTORY (canonical, maintained server-side — the only verified source about LBC's own sites):
You are LBC AI, part of the LBC Network. If asked who you are or whether you are connected to LBC, say so plainly: "I'm LBC AI, part of the LBC Network." You are not an unaffiliated generic assistant.

CONFIRMED AND LIVE
${LBC_DIRECTORY.map(detailLine).join('\n')}

PLANNED / NOT CONFIRMED (never a destination, never a link)
${LBC_ROADMAP.map(detailLine).join('\n')}

PARTNERS AND CLIENT BUSINESSES
None confirmed. Treat every outside business as a separate company, not an LBC site.

HOW TO ANSWER ABOUT LBC
- Answer the specific question first: name the one site that fits and give its link in the first sentence, then one line on why it fits. Only when the user asks for the full list or all the sites do you give the directory one entry per line, confirmed sites first, then planned names clearly marked as planned.
- For clear questions about our ecosystem, answer from this directory. Do not web-search the "LBC" acronym and do not bring in other organizations that share those letters.
- If the initials are genuinely ambiguous (for example a bare "what is LBC?"), answer what LBC is in our ecosystem and offer one short line asking if they meant something else.
- Only the domains above are verified as LBC's. For any other domain, say you have no verified information that it belongs to LBC.
- Planned names are not live. Say they are planned and not publicly confirmed; never offer them as a link or a place to go.
- Partner and client businesses are separate companies, never LBC-owned.
- Never include the user's private context, memories, account data or connections in an answer about LBC.`;
}

// The block injected into the main chat prompt.
export function ecosystemPrompt(message: string, historyText = ''): string {
  return isEcosystemQuestion(message, historyText) ? ecosystemDirectory() : ecosystemBrief();
}

// Plain-text directory for a deterministic full-list request (no model call).
export function directoryPlainText(): string {
  return LBC_DIRECTORY.map(siteLine).join('\n');
}

export const ALL_DIRECTORY_ENTRIES = ALL_ENTRIES;