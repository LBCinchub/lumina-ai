import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { validateSlug } from '../../shared/publishedSite.ts';

// Public read for the hosting app. Returns html/title only — never owner data.
Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    let slug = url.searchParams.get('slug') || '';
    if (!slug && req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      slug = body.slug || '';
    }
    const v = validateSlug(slug);
    if (!v.ok) return Response.json({ error: 'Not found' }, { status: 404 });
    const base44 = createClientFromRequest(req);
    const sites = await base44.asServiceRole.entities.PublishedSite.filter({ slug: v.slug });
    const site = sites[0];
    if (!site) return Response.json({ error: 'Not found' }, { status: 404 });
    return Response.json({ slug: site.slug, title: site.title || site.slug, html: site.html, updated_at: site.updated_at || null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
