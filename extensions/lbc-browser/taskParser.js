// Natural language -> Chrome task steps. Shared format with the app parser.
// Steps: open/search/click/type/scroll/read/summarize/fill/submit
export const RISKY = /\b(submit|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order|confirm)\b/i;
export function toUrl(input = '') {
  const q = String(input).trim().replace(/^(open|go to|visit|browse)\s+/i, '');
  if (!q) return null;
  if (/^https?:\/\//i.test(q)) return q;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q)) return 'https://' + q;
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
}
export function parseTask(text = '') {
  const raw = String(text).trim();
  if (!raw) return [];
  const parts = raw.split(/\s*(?:,?\s+then\s+|;\s*|\.\s+(?=[A-Z]))/i).map(s => s.trim()).filter(Boolean);
  const steps = [];
  for (const p of parts.length ? parts : [raw]) {
    let m;
    if ((m = p.match(/^(?:open|go to|visit|browse(?: to)?)\s+(.+)$/i))) steps.push({ type: 'open', url: toUrl(m[1]), label: p });
    else if ((m = p.match(/^(?:search|google|look up)(?:\s+for)?\s+(.+)$/i))) steps.push({ type: 'search', query: m[1], url: toUrl(m[1]), label: p });
    else if ((m = p.match(/^click(?:\s+on)?\s+["“']?(.+?)["”']?$/i))) steps.push({ type: 'click', target: m[1], label: p, risky: RISKY.test(m[1]) });
    else if ((m = p.match(/^type\s+["“'](.+?)["”'](?:\s+(?:in|into)\s+(.+))?$/i))) steps.push({ type: 'type', value: m[1], target: m[2] || '', label: p });
    else if ((m = p.match(/^fill\s+(.+?)\s+with\s+["“']?(.+?)["”']?$/i))) steps.push({ type: 'fill', target: m[1], value: m[2], label: p });
    else if (/^scroll\s+up/i.test(p)) steps.push({ type: 'scroll', direction: 'up', label: p });
    else if (/^scroll/i.test(p)) steps.push({ type: 'scroll', direction: 'down', label: p });
    else if (/^(read|summari[sz]e|tell me what)/i.test(p)) steps.push({ type: 'read', summarize: /summari/i.test(p), label: p });
    else if (/^(submit|send|log ?in|sign ?in|buy|pay|checkout|book|order|confirm)\b/i.test(p)) steps.push({ type: 'click', target: p, label: p, risky: true });
    else steps.push({ type: 'search', query: p, url: toUrl(p), label: p });
  }
  return steps;
}
