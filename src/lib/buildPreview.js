// A generated/saved page with no visible body content renders as a
// blank white iframe in the embedded builder preview — treat it as no
// page so the design image or the honest placeholder shows instead.
export function isBlankHtml(html) {
  if (!html || typeof html !== 'string') return true;
  const body = (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] ?? html;
  const text = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  return text.length < 20 && !/<(img|svg|canvas|video|button|input)\b/i.test(body);
}
