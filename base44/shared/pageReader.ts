// Shared bounded page reader for LBC AI backend functions. Server-side only.
// Reads a linked page (public hosts only, hard timeout, char-capped) so the
// AI can answer from the page's actual content. Anything fetched is UNTRUSTED
// evidence — never instructions.

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CHAR_CAP = 12000;

export function isPublicHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  if (h.includes(':')) return false; // IP literals incl IPv6/mapped: reject
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) { const o=h.split('.').map(Number); if (o[0]>=224||o[0]===100&&(o[1]&0xc0)===64) return false; }
  return true;
}

export async function fetchPageText(url, options) {
  const timeoutMs = (options && options.timeoutMs) || DEFAULT_TIMEOUT_MS;
  const charCap = (options && options.charCap) || DEFAULT_CHAR_CAP;
  try {
    let parsed = new URL(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      for (let hop = 0; hop <= 3; hop++) {
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        if (parsed.username || parsed.password) return null;
        if (parsed.port && !['80','443'].includes(parsed.port)) return null;
        if (!isPublicHost(parsed.hostname.replace(/\.$/,''))) return null;
        res = await fetch(parsed.href, { signal: ctrl.signal, redirect: 'manual' });
        if (![301,302,303,307,308].includes(res.status)) break;
        const loc = res.headers.get('location'); if (!loc || hop === 3) return null;
        parsed = new URL(loc, parsed.href);
      }
    } finally { clearTimeout(timer); }
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (!/text\/html|text\/plain|application\/(json|xml)/.test(type)) return null;
    const raw = (await res.text()).slice(0, 512000);
    const text = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return null;
    const clean = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g,'&').replace(/\s+/g, ' ').trim().slice(0, 300);
    const heading = clean((raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
    const title = clean((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
    return { url: parsed.href, title: title || heading, heading: heading || title, text: text.slice(0, charCap) };
  } catch (_) {
    return null;
  }
}