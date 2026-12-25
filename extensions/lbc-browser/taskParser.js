// Natural language -> Chrome task steps. Local, deterministic control:
// known sites open directly, sign-in/connect/check are real browser steps,
// greetings are chat, conversational questions go to the AI planner with
// page context (kind:'converse'), and ONLY an explicit search/find/google
// searches. Nothing unknown silently becomes a Google search or a refusal.
// Approval-at-end: prepare everything autonomously (navigate/click/type/
// draft/select); ONE approval only before the final irreversible action.
export const FINAL_TARGET = /^(post|publish|share now|submit|send|pay|pay now|buy|buy now|purchase|checkout|place order|confirm order|confirm|book|book now|delete|remove)$/i;
export function isFinalStep(step) {
  if (!step || (step.type !== 'click' && step.type !== 'mouseClick')) return false;
  if (step.finalSubmit) return true;
  if (step.composeOpen) return false;
  return FINAL_TARGET.test(String(step.target || '').trim());
}
export const RISKY = /\b(submit|post|publish|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order|confirm)\b/i;

export const SITES = {
  github: ['GitHub', 'https://github.com'], gmail: ['Gmail', 'https://mail.google.com'],
  mail: ['Gmail', 'https://mail.google.com'], email: ['Gmail', 'https://mail.google.com'],
  emails: ['Gmail', 'https://mail.google.com'], inbox: ['Gmail', 'https://mail.google.com'],
  youtube: ['YouTube', 'https://www.youtube.com'], google: ['Google', 'https://www.google.com'],
  lbchub: ['LBC Hub', 'https://lbchub.site'], lbc: ['LBC Hub', 'https://lbchub.site'],
  lbcultra: ['LBC Ultra', 'https://lbchub.site'], lbcai: ['LBC AI', 'https://lbchub.site'],
  lbcnetwork: ['LBC Network', 'https://lbchub.site'], lbchubsite: ['LBC Hub', 'https://lbchub.site'],
  ultra: ['LBC Ultra', 'https://lbchub.site'],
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
// Common typos / speech-to-text slips, fixed before parsing ("cab" -> "can").
const TYPOS = { cab:'can', chek:'check', checkk:'check', opem:'open', opn:'open', githb:'github',
  gitub:'github', gmal:'gmail', youtub:'youtube', facebok:'facebook', sumarize:'summarize',
  summrise:'summarize', improove:'improve', browsr:'browser', sing:'sign' };
export function fixTypos(text = '') {
  return String(text).replace(/[A-Za-z]+/g, w => TYPOS[w.toLowerCase()] || w);
}
function editDist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[a.length][b.length];
}
export function resolveSite(raw = '') {
  const q = String(raw).trim().replace(/^(the|my|to|on|in)\s+/i, '').replace(/[.!?]+$/, '').trim();
  const key = squash(q).replace(/\.(com|ca|net|org|site|io|co)$/, '');
  if (SITES[key]) return { name: SITES[key][0], url: SITES[key][1] };
  // Typo-tolerant site match: unique near-miss only ("githb", "facebok").
  if (key.length >= 5) {
    const near = Object.keys(SITES).filter(k => SITES[k] && editDist(key, k) <= 1);
    if (near.length === 1) return { name: SITES[near[0]][0], url: SITES[near[0]][1] };
  }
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

// ---- Compose / post flow -------------------------------------------------
// "post for me on facebook in the my page" must NOT become one risky click
// (approval before anything exists). It is a compose intent: ask for / take
// the draft text first, open the composer, type the draft, and ask approval
// ONLY before the final Post/Submit click. Cancel leaves the draft unposted.
export const ACCESS_GRANT = /^(i\s+)?(give|gave|grant|granted|allow|allowed)\b.*\b(access|permission)\b|^here (u|you) go[.!]*$|^(u|you) have (the )?access[.!]*$|^access granted[.!]*$/i;
export function composeSteps(content, siteName = 'this page', mediaUrl = null) {
  const text = String(content || '').trim();
  // One orchestrated draft step: background scores the element map
  // (aria-labels, professional_dashboard toolbar, already-open dialog),
  // clicks by selector+coordinates, types and VERIFIES — max 2 attempts.
  return [
    { type: 'composeDraft', value: text, mediaUrl: mediaUrl || null, compose: true, composeOpen: true, risky: false,
      label: `Draft your post on ${siteName}: “${text.slice(0, 80)}${text.length > 80 ? '…' : ''}”` },
    { type: 'click', target: 'Post', targets: ['Post', 'Publish', 'Share'], finalSubmit: true, risky: true,
      label: `Post it on ${siteName}: “${text.slice(0, 120)}${text.length > 120 ? '…' : ''}”` },
  ];
}
export function parseCompose(raw) {
  const t = String(raw || '').trim();
  let m, content = '', site = null;
  // post/write/compose ... saying|that|: "text"  (content provided inline)
  if ((m = t.match(/\b(?:post|write|compose|publish|share)\b[^"“]*?(?:saying|that says|:)\s*["“]?(.+?)["”]?$/i))) content = m[1].trim();
  else if ((m = t.match(/^(?:please\s+)?(?:post|share|publish)\s+["“](.+?)["”](?:\s+(?:on|to|in)\b.*)?$/i))) content = m[1].trim();
  const isCompose = /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:post|compose|write|create|make|draft)\b.*\b(post|on|to|for me|facebook|page|timeline|feed)\b/i.test(t)
    || /^(?:please\s+)?post\s+for\s+me\b/i.test(t)
    ;
  if (!isCompose) return null;
  if (/facebook|fb\b|my page|the page/i.test(t)) site = { name: 'Facebook', url: 'https://www.facebook.com' };
  else { const sm = t.match(/\b(?:on|to)\s+(?:my\s+|the\s+)?([a-z][a-z ]{2,20})$/i); if (sm) site = resolveSite(sm[1]); }
  // Strip a trailing site phrase accidentally captured as content.
  if (content && /^(on|to|in)\b/i.test(content)) content = '';
  return { kind: 'compose', content, site, needsContent: !content,
    steps: content ? composeSteps(content, site?.name || 'this page') : [] };
}

const note = message => ({ type: 'note', label: message });
function siteSteps(verb, site) {
  const open = { type: 'open', url: site.url, label: `Open ${site.name}` };
  if (verb === 'signin') return [open, { type: 'click', target: 'Sign in', label: `Click “Sign in” on ${site.name} (you enter your own password — I never see it)`, risky: false }];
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
  if (/\bcheck\s+(?:my\s+)?(?:browser|this page|the page|this tab)\b/i.test(p))
    return [{ type: 'read', summarize: true, label: 'Read and summarize the current tab' }];
  if ((m = p.match(/^(?:please\s+)?(?:check|look at|show me|see)\s+(?:my\s+)?(.+)$/i))) {
    if (/^(this page|the page|here|my browser|the browser|browser|this tab|my tab)$/i.test(m[1].trim()))
      return [{ type: 'read', summarize: true, label: 'Read and summarize the current tab' }];
    const s = resolveSite(m[1]); if (s) return siteSteps('check', s);
    return null;
  }
  if ((m = p.match(/^(?:please\s+)?(?:open|go to|visit|browse(?: to)?|take me to)\s+(.+)$/i))) {
    const s = resolveSite(m[1]); return s ? siteSteps('open', s) : null;
  }
  if ((m = p.match(/^(?:search|google|find|look up)(?:\s+for)?\s+(.+)$/i)))
    return [{ type: 'search', query: m[1], url: 'https://www.google.com/search?q=' + encodeURIComponent(m[1]), label: `Search Google for “${m[1]}”` }];
  if ((m = p.match(/^click(?:\s+on)?\s+["“']?(.+?)["”']?$/i)))
    return [{ type: 'click', target: m[1], label: `Click “${m[1]}”`, risky: FINAL_TARGET.test(m[1].trim()), finalSubmit: FINAL_TARGET.test(m[1].trim()) }];
  if ((m = p.match(/^type\s+["“'](.+?)["”'](?:\s+(?:in|into)\s+(.+))?$/i)))
    return [{ type: 'type', value: m[1], target: m[2] || '', label: `Type “${m[1]}”${m[2] ? ' into ' + m[2] : ''}`, risky: false }];
  if ((m = p.match(/^fill\s+(.+?)\s+with\s+["“']?(.+?)["”']?$/i)))
    return [{ type: 'fill', target: m[1], value: m[2], label: `Fill ${m[1]} with “${m[2]}”`, risky: false }];
  if (/^scroll\s+up/i.test(p)) return [{ type: 'scroll', direction: 'up', label: 'Scroll up' }];
  if (/^scroll/i.test(p)) return [{ type: 'scroll', direction: 'down', label: 'Scroll down' }];
  if (/^(read|summari[sz]e|tell me what)/i.test(p))
    return [{ type: 'read', summarize: true, label: 'Read and summarize this page' }];
  if (/^(submit|send|post|publish|buy|pay|checkout|book|order|confirm)\b/i.test(p))
    return [{ type: 'click', target: p, label: p, risky: true, finalSubmit: true }];
  // Bare known site name: "github", "GIT HUB", "my gmail"
  const bare = resolveSite(p.replace(/^my\s+/i, ''));
  if (bare && squash(p).length <= 20) return siteSteps('open', bare);
  return null;
}
export function parseIntent(text = '') {
  const raw = fixTypos(String(text).trim());
  if (!raw) return { kind: 'clarify', reply: 'Tell me what to do in your Chrome — e.g. “open GitHub” or “check my Gmail”.', steps: [] };
  for (const [re, reply] of CHAT) if (re.test(raw)) return { kind: 'chat', reply, steps: [] };
  if (ACCESS_GRANT.test(raw)) return { kind: 'access', steps: [], text: raw };
  const comp = parseCompose(raw); if (comp) return comp;
  const parts = raw.split(/\s*(?:,?\s+then\s+|;\s*|,\s+(?=(?:open|click|read|search|sign|log|connect|check|scroll|type|fill)\b)|\s+and\s+(?=(?:open|click|read|search|sign|log|connect|connected|check|scroll|type|fill|summari))|\.\s+(?=[A-Z]))/i)
    .map(s => s.trim()).filter(Boolean);
  const steps = [];
  for (const p of parts.length ? parts : [raw]) {
    const s = clauseSteps(p);
    if (!s) {
      // Safety: never guess a bank/financial site.
      if (/\bbank\b/i.test(raw)) return { kind: 'clarify', steps: [], reply: 'I will not guess your bank site. Tell me its exact name or address (e.g. “open td.com”) and I will open it — you sign in yourself, I never see your password.' };
      // Conversational question / improvement ask / anything else: answer it
      // via the AI planner with current-page context (local summary fallback
      // when signed out). Never a refusal, never a silent Google search.
      return { kind: 'converse', steps: [], text: raw, needsPage: true };
    }
    steps.push(...s);
  }
  // "open github and connected": connect-note after open is already a note; dedupe double opens.
  const dedup = steps.filter((s, i) => !(s.type === 'open' && steps.slice(0, i).some(x => x.type === 'open' && x.url === s.url)));
  return { kind: 'task', steps: dedup, deterministic: true };
}
export function parseTask(text = '') { return parseIntent(text).steps; }

// ---- AI routing -----------------------------------------------------------
// ROOT CAUSE of "agent not doing what I ask": only kind:'converse' ever
// reached the AI planner. Anything matching a local regex (open/check/
// click/post/...) ran dumb deterministic steps with no history, no page
// understanding, and no verification — so vague/exact requests felt stupid.
// Now: only truly trivial, exact, single-step commands stay local. Every
// non-trivial request goes to the real AI planner first (local parse is
// only a hint + honest fallback if AI is unavailable).
const SIMPLE_LOCAL = [
  /^(please\s+)?(open|go to|visit|browse( to)?|take me to)\s+[a-z0-9 .'-]{2,30}$/i,
  /^scroll(\s+(up|down))?$/i,
  /^(read|summari[sz]e)(\s+(this|the))?(\s+page)?$/i,
  /^(search|google|find|look up)(\s+for)?\s+.{2,80}$/i,
  /^click(\s+on)?\s+["“'][^"”']{1,60}["”']$/i,
  /^type\s+["“'][^"”']+["”'](\s+(in|into)\s+.{1,40})?$/i,
];
const VAGUE_OR_COMPLEX = /\b(this|that|it|them|those|these|exactly|important|best|cheapest|compare|fix|improve|help|reply|answer|for me|my page|anything|something|thing|talked|before|again|properly|smart|intelligent|check if|tell me if|what|why|how|should|need attention)\b/i;
export function routeRequest(text = '') {
  const intent = parseIntent(text);
  if (['chat', 'access', 'clarify'].includes(intent.kind))
    return { intent, useAI: false, reason: 'trivial-' + intent.kind };
  if (intent.kind === 'compose')
    return { intent, useAI: !!intent.needsContent, reason: intent.needsContent ? 'compose-needs-ai-draft' : 'exact-draft-local' };
  if (intent.kind === 'converse') return { intent, useAI: true, reason: 'conversational' };
  const raw = fixTypos(String(text).trim());
  const multiStep = /\b(then|and then|after that)\b|;/.test(raw) || (intent.steps?.length || 0) > 2;
  const exactRead = /^(read|summari[sz]e)(\s+(this|the))?(\s+page)?$/i.test(raw);
  if (!multiStep && SIMPLE_LOCAL.some(re => re.test(raw)) && (exactRead || !VAGUE_OR_COMPLEX.test(raw)))
    return { intent, useAI: false, reason: 'exact-simple-command' };
  return { intent, useAI: true, reason: multiStep ? 'multi-step' : 'non-trivial' };
}
export function needsAI(text = '') { return routeRequest(text).useAI; }
