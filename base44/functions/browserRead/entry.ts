import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { fetchPageText, isPublicHost } from '../../shared/pageReader.ts';
// Server-side read fallback when iframe preview is blocked / extension absent.
// Auth required, public hosts only (pageReader SSRF guard), text capped.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { url } = await req.json();
    let parsed; try { parsed = new URL(String(url || '')); } catch { return Response.json({ error: 'Invalid URL' }, { status: 400 }); }
    if (!['http:', 'https:'].includes(parsed.protocol) || !isPublicHost(parsed.hostname))
      return Response.json({ error: 'Only public http(s) pages can be read.' }, { status: 400 });
    const page = await fetchPageText(parsed.href, { charCap: 8000 });
    if (!page) return Response.json({ error: 'Could not read that page (blocked, empty, or not text). Try New tab.' }, { status: 502 });
    return Response.json({ url: page.url, title: page.title || page.text.slice(0, 120), heading: page.heading || page.title || '', text: page.text });
  } catch { return Response.json({ error: 'Read failed' }, { status: 500 }); }
}
