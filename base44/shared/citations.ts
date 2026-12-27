// Boundary repair for web-grounded replies. The grounded model emits numeric
// grounding markers like "[1]" or "[4, 6]", but InvokeLLM returns only the
// text, so those markers usually reference nothing the user can see.
//
// Rules (narrow by design):
// - Only marker-shaped tokens are touched: "[n]" / "[n, m]" NOT followed by
//   "(" (a markdown link) or ":" (a reference definition) and not preceded
//   by "]" or "!" / a word char (array index like a[1], links, images).
// - Code fences and inline code are never modified.
// - If the reply carries resolvable reference definitions ("[1]: url" or a
//   "[1] Title - url" source line), markers become readable named links.
//   Otherwise unresolved markers are removed (they had no destination).
// - Every other digit, bracket and character is preserved exactly.

const MARKER = /( ?)(?<![\w\[\]!\\])\[(\d{1,3}(?:\s*[,–-]\s*\d{1,3})*)\](?![(:\w\]])/g;
const DEF_LINE = /^\s*\[(\d{1,3})\]:?\s+(?:(.+?)\s+[-–:]\s+)?<?(https?:\/\/[^\s>]+)>?\s*$/;

function splitCode(text: string): { code: boolean; s: string }[] {
  const parts: { code: boolean; s: string }[] = [];
  const re = /```[\s\S]*?(?:```|$)|`[^`\n]+`/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ code: false, s: text.slice(last, m.index) });
    parts.push({ code: true, s: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ code: false, s: text.slice(last) });
  return parts;
}

function hostLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Source'; }
}

export function repairGroundingMarkers(text: string): string {
  if (typeof text !== 'string' || !text) return text;
  const refs = new Map<string, { label: string; url: string }>();
  for (const line of text.split('\n')) {
    const d = line.match(DEF_LINE);
    if (d) refs.set(d[1], { label: (d[2] || hostLabel(d[3])).trim(), url: d[3] });
  }
  return splitCode(text).map(p => {
    if (p.code) return p.s;
    return p.s.split('\n').map(line => {
      if (DEF_LINE.test(line)) return line; // keep the user-visible source list
      return line.replace(MARKER, (_all, pre, nums) => {
        const ids = String(nums).split(/\s*[,–-]\s*/);
        const links = ids.map(n => refs.get(n)).filter(Boolean)
          .map(r => `[${r!.label}](${r!.url})`);
        return links.length ? ` (${links.join(', ')})` : '';
      });
    }).join('\n');
  }).join('');
}
// Citation validation: when the real fetched sources are known, a link to
// any other URL is an invented citation — demote it to plain label text
// (bare/autolink URLs are removed). Covers inline links (incl. <url> and
// "title" / 'title' / (title) forms), images, reference links + their
// definitions, autolinks and bare URLs. Links to fetched sources pass
// through untouched. An explicitly empty source list means "search ran,
// found nothing citable": every link is invented and is stripped. Only
// null/undefined (validation not applicable) leaves the text alone.
export function normalizeCitationUrl(url: unknown): string {
  const raw = String(url || '').trim().replace(/^<|>$/g, '');
  try {
    const u = new URL(raw);
    u.hash = '';
    return u.href.replace(/\/$/, '');
  } catch {
    return raw.replace(/\/$/, '');
  }
}

export function onlyKnownSources(
  entries: Array<{ title?: string; url?: string }> | null | undefined,
  known: Array<{ title?: string; url?: string }> | null | undefined,
): Array<{ title: string; url: string }> {
  const allowed = new Map((known || []).map(s => [normalizeCitationUrl(s?.url), s]).filter(([k]) => k));
  const seen = new Set<string>();
  const out: Array<{ title: string; url: string }> = [];
  for (const e of entries || []) {
    const key = normalizeCitationUrl(e?.url);
    if (!key || seen.has(key) || !allowed.has(key)) continue;
    seen.add(key);
    const real = allowed.get(key)!;
    out.push({ title: String(real.title || e?.title || real.url || key).slice(0, 200), url: String(real.url || e?.url) });
  }
  return out;
}

const REF_DEF = /^[ \t]{0,3}\[([^\]]+)\]:[ \t]*<?(https?:\/\/[^\s>]+)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;

export function validateCitations(text: string, sources: Array<{ url?: string }> | null | undefined): string {
  if (typeof text !== 'string' || !text || sources == null) return text;
  const allowed = new Set(sources.map(s => normalizeCitationUrl(s?.url)).filter(Boolean));
  const isAllowed = (url: string) => allowed.has(normalizeCitationUrl(url));

  // Reference definitions first (outside code): remember label -> url so
  // reference/shortcut links can be judged; invented definitions are cut.
  const refs = new Map<string, string>();
  for (const part of splitCode(text)) {
    if (part.code) continue;
    for (const line of part.s.split('\n')) {
      const d = line.match(REF_DEF);
      if (d) refs.set(d[1].trim().toLowerCase(), d[2]);
    }
  }

  const cleanSegment = (seg: string): string => {
    let out = seg.split('\n').filter(line => {
      const d = line.match(REF_DEF);
      return !d || isAllowed(d[2]);
    }).join('\n');
    // Inline links/images, incl. angle-bracket destinations and titles.
    out = out.replace(/(!?)\[([^\]]*)\]\(\s*(?:<([^>\s]+)>|([^\s()]+(?:\([^\s()]*\)[^\s()]*)*))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g,
      (all, _bang, label, angleUrl, plainUrl) => {
        const url = angleUrl || plainUrl || '';
        if (!/^https?:\/\//i.test(url)) return all; // relative/app links untouched
        return isAllowed(url) ? all : label;
      });
    // Reference links [label][ref] / [label][].
    out = out.replace(/(!?)\[([^\]]+)\]\[([^\]]*)\]/g, (all, _bang, label, ref) => {
      const url = refs.get(String(ref || label).trim().toLowerCase());
      if (!url) return label; // dangling reference: no destination to trust
      return isAllowed(url) ? all : label;
    });
    // Shortcut reference links [label] with a definition (not [label](..),
    // [label][..] or a definition itself). Numeric grounding markers whose
    // definition was invented disappear entirely.
    out = out.replace(/(?<![\w[\]!\\])\[([^\]]+)\](?![(:\[])/g, (all, label) => {
      const url = refs.get(String(label).trim().toLowerCase());
      if (!url) return all;
      if (isAllowed(url)) return all;
      return /^\d{1,3}$/.test(String(label).trim()) ? '' : label;
    });
    // Autolinks <https://…>.
    out = out.replace(/<(https?:\/\/[^\s>]+)>/g, (all, url) => (isAllowed(url) ? all : ''));
    // Bare URLs (and www. hosts), keeping trailing sentence punctuation.
    out = out.replace(/\b(?:https?:\/\/|www\.)[^\s<>()[\]"']+/g, (all) => {
      const trail = all.match(/[.,;:!?]+$/)?.[0] || '';
      const url = trail ? all.slice(0, -trail.length) : all;
      const full = /^www\./i.test(url) ? `https://${url}` : url;
      return isAllowed(full) ? all : trail;
    });
    return out.split('\n').map(line => {
      const m = line.match(/^([ \t]*)(.*)$/)!;
      return m[1] + m[2].replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1');
    }).join('\n');
  };

  return splitCode(text).map(p => (p.code ? p.s : cleanSegment(p.s))).join('')
    .replace(/\n{3,}/g, '\n\n');
}
