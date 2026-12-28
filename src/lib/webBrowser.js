// Agent Web Browser helpers. Read-only open/search is free; anything that
// submits, logs in, or pays needs explicit owner approval first.
export function toBrowserUrl(input = '') {
  const q = String(input).trim().replace(/^(open|go to|browse|search( for)?)\s+/i, '');
  if (!q) return null;
  if (/^https?:\/\//i.test(q)) return q;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q)) return 'https://' + q;
  return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q);
}
export const needsApproval = (text = '') =>
  /\b(submit|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order)\b/i.test(String(text));
export function parseVoiceCommand(text = '') {
  const t = String(text).trim();
  const build = t.match(/^(build|make|create)( me)? (a |my )?(website|site|page)?\s*(for\s+)?(.*)$/i);
  if (/^(build|make|create)\b/i.test(t) && /(website|site|page|landing)/i.test(t))
    return { kind: 'build', prompt: t, path: '/build?prompt=' + encodeURIComponent(t) };
  if (/^(open|go to|browse|search)\b/i.test(t) || /browser/i.test(t))
    return { kind: 'browser', query: t.replace(/.*browser\s*/i, ''), url: toBrowserUrl(t), approval: needsApproval(t), path: '/browser?q=' + encodeURIComponent(t) };
  return { kind: 'chat', text: t };
}

// Chat browser intent: "open your browser", "open hajwheels.com",
// "search the web for tire prices" open the embedded browser panel in
// chat. The agent HAS a browser — it must never say it can't open one.
export const DEFAULT_BROWSER_URL = 'https://lbchub.site';
export function parseBrowserIntent(text = '') {
  const t = String(text).trim().replace(/\s+/g, ' ');
  if (!t) return null;
  const clean = (s) => s.replace(/^[^:]{0,40}test:\s*/i,'').replace(/^(please\s+|can you\s+|could you\s+|i want you to\s+|i want u to\s+|u\s+)/i, '').replace(/^(open\s+)+(?=open\b)/i, '').trim();
  const c = clean(t);
  const urlIn = (s) => (s.match(/https?:\/\/\S+|[\w-]+(\.[\w-]+)+(\/\S*)?/) || [])[0]?.replace(/[.,!?)]$/, '');
  // open [your/the/ur] browser [and go to X | X]
  let m = c.match(/^(open|launch|start|show|use)\s+(your\s+|ur\s+|the\s+|a\s+)?browser\b\s*(.*)$/i)
       || c.match(/^browser\b\s*(.*)$/i);
  if (m) {
    const rest = (m[m.length - 1] || '').replace(/^(and\s+)?(go to|open|search( for)?|to)\s+/i, '').trim();
    const url = rest ? (urlIn(rest) ? toBrowserUrl(urlIn(rest)) : toBrowserUrl(rest)) : DEFAULT_BROWSER_URL;
    return { kind: 'browser', url, query: rest || 'lbchub.site', approval: needsApproval(t) };
  }
  // bare domain / url alone, or read/open two sites
  const urls = [...c.matchAll(/https?:\/\/\S+|(?:[\w-]+\.)+[a-zA-Z]{2,}(?:\/\S*)?/g)].map(x=>x[0].replace(/[.,!?)]$/,'')).filter(u=>!/\.(pdf|docx?|xlsx?|png|jpe?g)$/i.test(u));
  if (urls.length && /^(open|go to|visit|browse|load|read|check|compare)\b/i.test(c))
    return { kind:'browser', url: toBrowserUrl(urls[0]), urls: urls.map(toBrowserUrl), query: urls.join(' '), approval: needsApproval(t) };
  if (/^(?:[\w-]+\.)+[a-zA-Z]{2,}(?:\/\S*)?$/.test(c) && !/\.(pdf|docx?|xlsx?|png|jpe?g)$/i.test(c) || /^https?:\/\/\S+$/.test(c))
    return { kind:'browser', url: toBrowserUrl(c), urls:[toBrowserUrl(c)], query:c, approval:false };
  // open / go to / browse <url-or-domain>
  m = c.match(/^(?:open|go to|visit|browse(?: to)?|load)\s+(.+)$/i);
  if (m && urlIn(m[1])) return { kind: 'browser', url: toBrowserUrl(urlIn(m[1])), query: urlIn(m[1]), approval: needsApproval(t) };
  // search the web / online / google for X ; look up X online
  const si = parseSearchIntent(c);
  if (si) return { kind: 'browser', url: si.url, query: si.query, approval: needsApproval(t) };
  m = c.match(/\b(open|go to|visit|browse|load|read)\b[^.]*?(https?:\/\/\S+|(?:[\w-]+\.)+[a-zA-Z]{2,}(?:\/\S*)?)/i);
  if (m && !/\.(pdf|docx?|xlsx?|png|jpe?g)$/i.test(m[2])) { const u=m[2].replace(/[.,!?)]$/,''); return { kind:'browser', url:toBrowserUrl(u), urls:[toBrowserUrl(u)], query:u, approval:needsApproval(t) }; }
  return null;
}

// Live-search intent: answer in chat with real web search + citations
// (server live_search), panel opens small alongside as the visual.
// Natural phrasings count too — live test: "search tire prices in
// Toronto" / "what are tire prices in Ottawa? cite sources" matched
// nothing (only "search the web for …" / "… online" did), so chat
// answered unsearched. Personal/local scopes ("search my notes") and
// build requests stay out.
export function parseSearchIntent(text = '') {
  const t = String(text).trim().replace(/\s+/g, ' ').replace(/^live search test:\s*/i, 'live search for ')
    .replace(/^(please\s+|can you\s+|could you\s+|i want you to\s+|i want u to\s+)/i, '');
  if (/^(build|make|create|design)\b/i.test(t)) return null;
  if (/\b(my|our)\s+(notes?|files?|documents?|docs?|emails?|messages?|conversations?|chats?|calendar|contacts?)\b/i.test(t)) return null;
  // Bare search/find/google only hijacks chat when the topic plainly
  // needs the live web (prices, near/local, buy/shop, reviews, news,
  // weather, hours, tickets…) or names a place — "find my keys",
  // "search for meaning", "google how to…" stay ordinary chat.
  const SIGNAL = /\b(prices?|costs?|rates?|buy|shop|store|near|nearby|reviews?|news|weather|forecast|hours|for sale|cheap|deals?|market|stocks?|score|tickets?|hotels?|flights?|restaurants?)\b/i;
  const bare = t.match(/^(?:search|google|look up|find)\s+(?:for\s+|me\s+)?(.+)$/i);
  const m = t.match(/^(search|google|look up|find)\s+(the\s+)?(web|internet|online|google)\s*(for\s+)?(.+)$/i)
         || t.match(/^(?:search|google|look up)\s+(?:for\s+)?(.+?)\s+(?:online|on the web|on google)$/i)
         || t.match(/\blive search\s*(?:for|about|:)?\s+(.+)$/i)
         || (bare && (SIGNAL.test(bare[1]) || /\b(?:in|near)\s+[A-Z]/.test(bare[1])) ? bare : null)
         || (/\b(?:prices?|costs?|rates?)\b/i.test(t) && /\b(?:cite|sources?|today|current|latest|online|market|in\s+[A-Z])\b/.test(t) ? [null, t] : null)
         || (/\b(?:check|search|look up)\b.*\b(?:market price|price)\b.*\bonline\b/i.test(t) ? [null, t] : null)
         || (/\b(estimate|invoice|quote)\b/i.test(t) && /\b(online|market)\b/i.test(t) ? [null, t] : null);
  if (!m) return null;
  const q = m[m.length - 1].trim().replace(/[.?!]+$/, '');
  // Bare verb with no topic ("search", "find it") is not a web search.
  if (!q || /^(it|this|that|them|one)$/i.test(q)) return null;
  return { kind: 'search', query: q, url: toBrowserUrl(q) };
}

// Search engines and major social sites send X-Frame-Options /
// frame-ancestors, so iframing them in the embedded panel renders a
// blank white box (live test). The panel must server-read these and
// show the text/results instead of a blank iframe.
export function isFrameBlockedUrl(value = '') {
  try {
    const u = new URL(String(value));
    const h = u.hostname.replace(/^www\./, '').toLowerCase();
    if (/(^|\.)(google\.[a-z.]+|duckduckgo\.com|bing\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|linkedin\.com)$/.test(h)) return true;
    if (h === 'youtube.com' && !u.pathname.startsWith('/embed/')) return true;
    return false;
  } catch { return false; }
}
