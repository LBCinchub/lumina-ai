// Agent Web Browser helpers. Read-only open/search is free; anything that
// submits, logs in, or pays needs explicit owner approval first.
export function toBrowserUrl(input = '') {
  const q = String(input).trim().replace(/^(open|go to|browse|search( for)?)\s+/i, '');
  if (!q) return null;
  if (/^https?:\/\//i.test(q)) return q;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q)) return 'https://' + q;
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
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
