// Natural language -> Chrome task steps. Local, deterministic control:
// known sites open directly, sign-in/connect/check are real browser steps,
// greetings are chat, and ONLY an explicit search/find/google searches.
// Unknown requests clarify instead of silently becoming a Google search.
export const RISKY = /\b(submit|post|publish|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order|confirm)\b/i;

export const SITES = {
  github: ['GitHub', 'https://github.com'], gmail: ['Gmail', 'https://mail.google.com'],
  mail: ['Gmail', 'https://mail.google.com'], email: ['Gmail', 'https://mail.google.com'],
  emails: ['Gmail', 'https://mail.google.com'], inbox: ['Gmail', 'https://mail.google.com'],
  youtube: ['YouTube', 'https://www.youtube.com'], google: ['Google', 'https://www.google.com'],
  lbchub: ['LBC Hub', 'https://lbchub.site'], lbc: ['LBC Hub', 'https://lbchub.site'],
  x: ['X', 'https://x.com'], twitter: ['X (Twitter)', 'https://x.com'],
  facebook: ['Facebook', 'https://www.facebook.com'], instagram: ['Instagram', 'https://www.instagram.com'],
  amazon: ['Amazon', 'https://www.amazon.com'], linkedin: ['LinkedIn', 'https://www.linkedin.com'],
  reddit: ['Reddit', 'https://www.reddit.com'], whatsapp: ['WhatsApp Web', 'https://web.whatsapp.com'],
  netflix: ['Netflix', 'https://www.netflix.com'], spotify: ['Spotify', 'https://open.spotify.com'],
  chatgpt: ['ChatGPT', 'https://chatgpt.com'], wikipedia: ['Wikipedia', 'https://en.wikipedia.org'],
  maps: ['Google Maps', 'https://maps.google.com'], drive: ['Google Drive', 'https://drive.google.com'],
  calendar: ['Google Calendar', 'https://calendar.google.com'], outlook: ['Outlook', 'https://outlook.live.com'],
  yahoo: ['Yahoo', 'https://www.yahoo.com'], bing: ['Bing', 'https://www.bing.com'],
  stackoverflow: ['Stack Overflow', 'https://stackoverflow.com'], npm: ['npm', 'https://www.npmjs.com'],
  vercel: ['Vercel', 'https://vercel.com'], base44: ['Base44', 'https://base44.com'],
  twitch: ['Twitch', 'https://www.twitch.tv'], tiktok: ['TikTok', 'https://www.tiktok.com'],
  pinterest: ['Pinterest', 'https://www.pinterest.com'], ebay: ['eBay', 'https://www.ebay.com'],
  paypal: ['PayPal', 'https://www.paypal.com'], bank: null,
};
const squash = s => String(s || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
export function resolveSite(raw = '') {
  const q = String(raw).trim().replace(/^(the|my|to|on|in)\s+/i, '').replace(/[.!?]+$/, '').trim();
  const key = squash(q).replace(/\.(com|ca|net|org|site|io|co)$/, '');
  if (SITES[key]) return { name: SITES[key][0], url: SITES[key][1] };
  if (/^https?:\/\//i.test(q)) return { name: q.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: q };
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q)) return { name: q.split('/')[0], url: 'https://' + q };
  return null;
}
export function toUrl(input = '') {
  const site = resolveSite(String(input).replace(/^(open|go to|visit|browse)\s+/i, ''));
  if (site) return site.url;
  const q = String(input).trim();
  return q ? 'https://www.google.com/search?q=' + encodeURIComponent(q) : null;
}
const CHAT = [
  [/^(hi|hey|hello|yo|hiya|good (morning|afternoon|evening))\b[!. ]*$/i, "Hey! I'm LBC Ultra — I can control this Chrome for you. Try “open GitHub”, “check my Gmail”, or “sign in to YouTube”."],
  [/^(thanks|thank you|thx|great|awesome|perfect|nice)\b[!. ]*$/i, "Anytime. Tell me the next site or task and I'll do it in your Chrome."],
  [/^(bye|goodbye|see you)\b[!. ]*$/i, "Bye for now — I'll be here in the side panel when you need your browser controlled."],
  [/^(help|what can you do|how do you work)\??$/i, "I control your Chrome: open sites (“open GitHub”), sign in (“sign in to Gmail” — you approve, I never see passwords), check pages (“check my GitHub”), click/type/scroll/read, and search only when you ask to search. Risky actions always ask your approval first."],
  [/^who are you\??$/i, "I'm LBC Ultra, your browser agent from lbchub.site. I do tasks in your own Chrome, with your approval before anything risky."],
];
const note = message => ({ type: 'note', label: message });
function siteSteps(verb, site) {
  const open = { type: 'open', url: site.url, label: `Open ${site.name}` };
  if (verb === 'signin') return [open, { type: 'click', target: 'Sign in', label: `Click “Sign in” on ${site.name} (you enter your own password — I never see it)`, risky: true }];
  if (verb === 'connect') return [open, note(`Opened ${site.name}. Connecting/signing in is yours to finish in that tab — I can't enter your password or approve account access for you. Tell me “check my ${site.name}” when you're in.`)];
  if (verb === 'check') return [open, { type: 'read', label: `Read ${site.name} and report back` }];
  return [open];
}
function clauseSteps(p) {
  let m;
  if ((m = p.match(/^(?:please\s+)?(?:i\s+(?:wanna|want to|need to|would like to)\s+)?(?:sign ?in|log ?in|login)(?:\s+(?:to|on|into))?\s+(?:my\s+)?(.+)$/i))) {
    const s = resolveSite(m[1]); return s ? siteSteps('signin', s) : null;
  }
  if ((m = p.match(/^(?:please\s+)?connect(?:\s+to)?\s+(?:my\s+)?(.+)$/i)) || (m = p.match(/^connected?$/i))) {
    const s = m[1] ? resolveSite(m[1]) : null; return s ? siteSteps('connect', s) : (m[1] ? null : [note('Connecting an account is yours to finish in the tab — I opened the site; sign in/connect there, then tell me to check it.')]);
  }
  if ((m = p.match(/^(?:please\s+)?(?:check|look at|show me|see)\s+(?:my\s+)?(.+)$/i))) {
    const s = resolveSite(m[1]); if (s) return siteSteps('check', s);
    if (/^(this page|the page|here)$/i.test(m[1].trim())) return [{ type: 'read', label: 'Read this page' }];
    return null;
  }
  if ((m = p.match(/^(?:please\s+)?(?:open|go to|visit|browse(?: to)?|take me to)\s+(.+)$/i))) {
    const s = resolveSite(m[1]); return s ? siteSteps('open', s) : null;
  }
  if ((m = p.match(/^(?:search|google|find|look up)(?:\s+for)?\s+(.+)$/i)))
    return [{ type: 'search', query: m[1], url: 'https://www.google.com/search?q=' + encodeURIComponent(m[1]), label: `Search Google for “${m[1]}”` }];
  if ((m = p.match(/^click(?:\s+on)?\s+["“']?(.+?)["”']?$/i)))
    return [{ type: 'click', target: m[1], label: `Click “${m[1]}”`, risky: RISKY.test(m[1]) }];
  if ((m = p.match(/^type\s+["“'](.+?)["”'](?:\s+(?:in|into)\s+(.+))?$/i)))
    return [{ type: 'type', value: m[1], target: m[2] || '', label: `Type “${m[1]}”${m[2] ? ' into ' + m[2] : ''}`, risky: RISKY.test(m[2] || '') }];
  if ((m = p.match(/^fill\s+(.+?)\s+with\s+["“']?(.+?)["”']?$/i)))
    return [{ type: 'fill', target: m[1], value: m[2], label: `Fill ${m[1]} with “${m[2]}”`, risky: RISKY.test(m[1]) }];
  if (/^scroll\s+up/i.test(p)) return [{ type: 'scroll', direction: 'up', label: 'Scroll up' }];
  if (/^scroll/i.test(p)) return [{ type: 'scroll', direction: 'down', label: 'Scroll down' }];
  if (/^(read|summari[sz]e|tell me what)/i.test(p))
    return [{ type: 'read', summarize: /summari/i.test(p), label: /summari/i.test(p) ? 'Read and summarize this page' : 'Read this page' }];
  if (/^(submit|send|post|publish|buy|pay|checkout|book|order|confirm)\b/i.test(p))
    return [{ type: 'click', target: p, label: p, risky: true }];
  // Bare known site name: "github", "GIT HUB", "my gmail"
  const bare = resolveSite(p.replace(/^my\s+/i, ''));
  if (bare && squash(p).length <= 20) return siteSteps('open', bare);
  return null;
}
export function parseIntent(text = '') {
  const raw = String(text).trim();
  if (!raw) return { kind: 'clarify', reply: 'Tell me what to do in your Chrome — e.g. “open GitHub” or “check my Gmail”.', steps: [] };
  for (const [re, reply] of CHAT) if (re.test(raw)) return { kind: 'chat', reply, steps: [] };
  const parts = raw.split(/\s*(?:,?\s+then\s+|;\s*|,\s+(?=(?:open|click|read|search|sign|log|connect|check|scroll|type|fill)\b)|\s+and\s+(?=(?:open|click|read|search|sign|log|connect|connected|check|scroll|type|fill|summari))|\.\s+(?=[A-Z]))/i)
    .map(s => s.trim()).filter(Boolean);
  const steps = [];
  for (const p of parts.length ? parts : [raw]) {
    const s = clauseSteps(p);
    if (!s) return { kind: 'clarify', steps: [], reply: `I don't want to guess and just Google that. I can control your Chrome directly — try “open <site>”, “sign in to <site>”, “check my <site>”, “click <button>”, “read this page”, or say “search <words>” if you really want a web search. (You said: “${raw}”)` };
    steps.push(...s);
  }
  // "open github and connected": connect-note after open is already a note; dedupe double opens.
  const dedup = steps.filter((s, i) => !(s.type === 'open' && steps.slice(0, i).some(x => x.type === 'open' && x.url === s.url)));
  return { kind: 'task', steps: dedup, deterministic: true };
}
export function parseTask(text = '') { return parseIntent(text).steps; }
