// Extractive page summary: a short, readable digest instead of dumping raw
// page text into the panel. Pure + deterministic (works signed out); the AI
// planner reply, when available, is shown above this digest.
const BOILER = [
  /skip to (content|main)/i, /type \/ to search/i, /^(home|feed|dashboard|menu|search|sign in|sign up|log in|notifications?|profile|settings|help)$/i,
  /^(got it|dismiss|close|accept|decline|cookie|privacy|terms)$/i, /^\W+$/,
];
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
function host(url = '') { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }
// Split flattened innerText into candidate points. GitHub/dashboard text is
// one long line, so also break on known section markers.
function points(text) {
  const t = clean(text)
    .replace(/\b(Top repositories|Pull requests|Issues|Latest commit|Folders and files|Repository files navigation|README)\b/g, '\n$1: ')
    .replace(/([.!?])\s+(?=[A-Z0-9])/g, '$1\n');
  const seen = new Set(), out = [];
  for (let line of t.split('\n')) {
    line = clean(line).replace(/^(skip to content|dashboard)\s+/i, '');
    if (line.length < 25 || line.length > 220) continue;
    if (BOILER.some(re => re.test(line))) continue;
    const k = line.toLowerCase().slice(0, 80);
    if (seen.has(k)) continue;
    seen.add(k); out.push(line);
    if (out.length >= 6) break;
  }
  return out;
}
export function summarizePage(page) {
  if (!page) return null;
  const title = clean(page.title) || host(page.url) || 'Page';
  const text = clean(page.text);
  const bullets = [];
  // Concrete, checkable facts first (GitHub-shaped pages especially).
  const repos = [...new Set([...text.matchAll(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/g)].map(m => m[1]))]
    .filter(r => !/\.(com|ca|net|org|site|io)$/.test(r)).slice(0, 6);
  if (repos.length >= 3) bullets.push('Repositories visible: ' + repos.join(', ') + '.');
  const prs = [...text.matchAll(/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)/g)].slice(0, 5);
  if (prs.length) bullets.push('Open items referenced: ' + prs.map(m => `${m[1]}#${m[2]}`).join(', ') + '.');
  if (/main branch isn't protected|protect this branch/i.test(text))
    bullets.push('⚠ Main branch is not protected — GitHub is suggesting branch protection.');
  if (/what's on your mind/i.test(text)) bullets.push('Signed in and ready to post (I will ask your approval before posting).');
  if (/sign in|log in/i.test(text) && !/sign out|log out/i.test(text) && text.length < 1500)
    bullets.push('This looks like a sign-in page — you enter your own password; I never see it.');
  for (const p of points(text)) {
    if (bullets.length >= 6) break;
    if (bullets.some(b => b.includes(p.slice(0, 40)))) continue;
    bullets.push(p.endsWith('.') || p.endsWith(':') ? p : p + '.');
  }
  if (!bullets.length && text) bullets.push(text.slice(0, 280) + (text.length > 280 ? '…' : ''));
  return { title, url: page.url || '', host: host(page.url), bullets: bullets.slice(0, 6) };
}
export function formatSummary(page) {
  const s = summarizePage(page);
  if (!s) return 'I could not read this page.';
  return `📄 ${s.title}${s.host ? ' (' + s.host + ')' : ''}\n` + s.bullets.map(b => '• ' + b).join('\n');
}
// Signed-out/offline fallback for conversational questions: answer from the
// page we can see instead of refusing. AI planner reply replaces this when
// smart planning is available.
export function localAnswer(text, page) {
  const q = String(text || '').toLowerCase();
  const s = summarizePage(page);
  const where = s ? `You're on “${s.title}”${s.host ? ' (' + s.host + ')' : ''}.` : 'I could not read the current tab yet — grant page access below and ask again.';
  if (/improve|better|fix|upgrade|suggest|idea/.test(q)) {
    const ideas = [];
    const t = clean(page?.text);
    if (/main branch isn't protected/i.test(t)) ideas.push('protect the main branch on GitHub (Settings → Branches) so nothing lands without review');
    if (/pull requests/i.test(t)) ideas.push('work the open pull requests first — ask me “check my GitHub” and I will list them, then we merge the ready ones');
    if (/lbc|ultra/i.test(q) || /lbchub/i.test(page?.url || '')) ideas.push(
      'keep one connection per service (no duplicate GitHub/Gmail connectors)',
      'make every answer conversational — questions get answers with page context, not a search box',
      'summarize pages instead of dumping raw text (done in this version)',
      'ship the extension through the Chrome Web Store so users get one-click install');
    if (!ideas.length) ideas.push('tell me the goal for this page and I will suggest concrete next steps, or ask me to read/summarize it first');
    return `${where}\nWays to improve:\n` + ideas.slice(0, 5).map(i => '• ' + i[0].toUpperCase() + i.slice(1) + '.').join('\n');
  }
  if (/what.*(here|this page|see)|summar|read/.test(q))
    return s ? formatSummary(page) : where;
  if (/sign(ed)? in|logged in|browser/.test(q))
    return `${where}\n` + (s ? s.bullets.map(b => '• ' + b).join('\n') : 'Grant page access and I will confirm what is signed in.');
  return `${where}\nAsk me about this page, tell me a site to open/check, or say “search …” for a web search — I will answer here, not just Google it.`;
}
