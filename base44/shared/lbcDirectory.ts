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
export type Affiliation = 'owned' | 'partner' | 'client' | 'unverified';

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

// Public identities and roadmap status supplied by the app owner in the
// chat brief. These are not independent checks of site uptime or legal title.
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    source: 'App owner’s confirmed public ecosystem directory',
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
    kind: 'unverified',
    verification: 'unconfirmed',
    source: 'App owner’s roadmap and reported public check; purpose not established',
  },
  {
    id: 'shop',
    name: 'LBCHUB.SHOP',
    domain: 'lbchub.shop',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub shop'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'unverified',
    verification: 'unconfirmed',
    source: 'App owner’s roadmap and reported public check; purpose not established',
  },
  {
    id: 'art',
    name: 'LBCHUB.ART',
    domain: 'lbchub.art',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub art'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'unverified',
    verification: 'unconfirmed',
    source: 'App owner’s roadmap and reported public check; purpose not established',
  },
  {
    id: 'ca',
    name: 'LBCHUB.CA',
    domain: 'lbchub.ca',
    url: null,
    purpose: 'Roadmap name. Public identity could not be confirmed, so its purpose is unverified.',
    aliases: ['lbchub ca'],
    affiliation: 'Planned LBC Network name (unconfirmed)',
    kind: 'unverified',
    verification: 'unconfirmed',
    source: 'App owner’s roadmap and reported public check; purpose not established',
  },
  {
    id: 'lbc-com',
    name: 'LBC.COM',
    domain: 'lbc.com',
    url: null,
    purpose: 'Roadmap name. Currently returns a hosting placeholder, so it is not a live LBC site.',
    aliases: ['lbc com'],
    affiliation: 'Not an active LBC Network site',
    kind: 'unverified',
    verification: 'placeholder',
    source: "app owner's roadmap and reported hosting placeholder", 
  },
];

// Separate businesses. Empty until an affiliation is confirmed: never infer a
// partnership from a name, a customer record or a domain that looks similar.
export const LBC_PARTNERS: DirectoryEntry[] = [];

const entries = [...LBC_DIRECTORY, ...LBC_ROADMAP, ...LBC_PARTNERS];
const hosts = (text: string) => [...new Set((text.match(/\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\b/g) || []).map(host => host.replace(/^www\./, '')))];
const link = (entry: DirectoryEntry) => entry.verification === 'confirmed' && entry.url ? `[${entry.name}](${entry.url})` : `**${entry.name}**`;
const detail = (entry: DirectoryEntry) => `${link(entry)}: ${entry.purpose}`;
const identity = 'I’m LBC AI, part of LBC Network.';
const overview = () => detail(LBC_DIRECTORY[0]);
const affiliation = /\b(own(?:ed|ership|s)?|belong(?:s)?|affiliat\w*|partner\w*|client\w*|part of|operat\w*)\b/;
const explicitLbc = /\b(lbc network|lbc ai|lbc ecosystem|lbc sites?|lbc products?|lbc auto|lbc protocol|lbc browser|lbchub)\b/;
const lookupQuestion = /^(what|which|who|where|how|is|are|does|do|tell me about|explain|and|what about|can you (?:tell|show))\b/;
const followup = /^(?:and\s+|what about\s+|how about\s+)(?:account\s+)?(?:support|help)(?:\s+though)?[?.!]*$/;

export function isSupportFollowup(message: string) {
  return followup.test(message.trim().toLowerCase());
}

export function ecosystemReply(message: string, recent: Array<{ role: string; content?: string }> = []): string | null {
  const text = message.toLowerCase().trim().replace(/^(?:hey|hi|okay)[, ]+/, '');
  if (text.length > 450) return null;
  const domains = hosts(text);
  const matches = entries.filter(entry => domains.includes(entry.domain));
  const relevant = explicitLbc.test(text) || matches.length > 0 || domains.some(domain => /^(?:lbchub|lbc-hub|lbc)\./.test(domain)) || (affiliation.test(text) && /\blbc\b/.test(text));

  if (/^(?:who are you|what are you|who (?:made|built|created) you|introduce yourself|are you (?:part of|affiliated with|from) (?:the )?lbc(?: network)?|who are you and who are you part of)[?.!]*$/.test(text)) {
    const home = LBC_DIRECTORY.find(entry => entry.id === 'ai')!;
    return `${identity} This chat and build workspace is my home: ${link(home)}.`;
  }
  if (/^(?:what (?:is|does) lbc(?: stand for)?|who is lbc|lbc)[?.!]*$/.test(text)) {
    return `Here, LBC refers to LBC Network. ${overview()} Did you mean a different LBC?`;
  }
  if (/^(?:please\s+)?(?:list|show|give|name|what|which|full|all|complete|lbc\b|ecosystem\b)/.test(text) &&
      /\b(directory|all|every|full list|complete list)\b/.test(text) &&
      /\b(ecosystem|lbc|lbchub|(?:your|the) (?:sites|domains|products))\b/.test(text) &&
      !/\b(send|email|export|publish|draft|write|document)\b/.test(text)) {
    return `Here are the confirmed LBC sites:\n\n${LBC_DIRECTORY.map(entry => `- ${detail(entry)}`).join('\n')}\n\n**Roadmap only (not verified destinations):**\n\n${LBC_ROADMAP.map(entry => `- ${detail(entry)}`).join('\n')}${LBC_PARTNERS.length ? `\n\n**Separate partners and clients:**\n\n${LBC_PARTNERS.map(entry => `- ${detail(entry)}`).join('\n')}` : ''}`;
  }
  const domainLookup = /^(?:what (?:is|are|does)|who (?:is|runs|owns)|is|are|tell me about|explain|what about|and)\b/.test(text);
  const domainOnly = domains.length === 1 && text.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?.!]+$/, '') === domains[0];
  if (relevant && (domainOnly || domainLookup || (affiliation.test(text) && lookupQuestion.test(text)))) {
    const unknown = domains.filter(host => !entries.some(entry => entry.domain === host));
    if (unknown.length) return 'I don’t have verified information that the site you asked about is owned by, partnered with, or a client of LBC Network.';
    if (matches.length) return matches.map(entry => `${detail(entry)}${affiliation.test(text) && entry.verification === 'confirmed' ? ` ${entry.affiliation}.` : ''}`).join('\n\n');
  }
  if (isSupportFollowup(text) && recent.slice(-4).some(turn => turn.role === 'assistant' && LBC_DIRECTORY.some(entry => !!entry.url && turn.content?.includes(`](${entry.url})`)))) {
    return detail(LBC_DIRECTORY.find(entry => entry.id === 'help')!);
  }
  if (!lookupQuestion.test(text) && !relevant) return null;
  const topic = (explicitLbc.test(text) && lookupQuestion.test(text)) || /\b(?:which|what) (?:lbc )?(?:site|website|platform)\b/.test(text);
  if (!topic) return null;
  const subjects: Record<string, RegExp> = {
    auto: /\b(?:repairs?|repair shops?|auto shops?|lbc auto|shop management|mechanics?|garages?)\b/,
    help: /\b(?:support|account help|help cent(?:er|re))\b/,
  };
  const candidates = LBC_DIRECTORY.filter(entry => subjects[entry.id]?.test(text) || entry.aliases.some(alias => alias.startsWith('lbc ') && text.includes(alias)));
  if (candidates.length === 1) return detail(candidates[0]);
  if (!candidates.length && /^(?:what is|who is|tell me about|explain) (?:the )?lbc (?:network|ecosystem)[?.!]*$/.test(text)) return overview();
  if (!domains.length && relevant && affiliation.test(text) && lookupQuestion.test(text)) {
    return 'LBC Network sites and independent partner or client shops are separate. I don’t have a verified partner or client listing to share.';
  }
  return null;
}

// Ordinary conversation gets identity only. If a less literal LBC question
// reaches the model, supply the same directory, not any private knowledge.
export function ecosystemPrompt(message: string) {
  const text = message.toLowerCase();
  const mentionsLbc = explicitLbc.test(text) || hosts(text).some(host => entries.some(entry => host === entry.domain));
  if (!mentionsLbc || !lookupQuestion.test(text.trim()) || /\b(my|account settings|connect|draft|send|generate|create|build me)\b/.test(text)) return '';
  return `APPROVED PUBLIC LBC DIRECTORY:\n${entries.map(entry => `${entry.name} | ${entry.purpose} | ${entry.affiliation} | ${entry.verification} | ${entry.url || 'no verified destination'} | aliases: ${entry.aliases.join(', ')}`).join('\n')}
Answer the question first with the relevant verified domain. Use only these links for LBC destinations; never infer ownership or partnership, link to a roadmap site, bring in unrelated meanings of LBC, or give the full directory unless requested. For LBC product facts use only this public directory, never private context.`;
}