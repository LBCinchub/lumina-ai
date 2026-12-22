import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { validateSlug } from '../../shared/publishedSite.ts';

const MAX_HTML_BYTES = 2 * 1024 * 1024;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    let user = null;
    try { user = await base44.auth.me(); } catch { /* unauthenticated */ }
    if (!user?.email) return Response.json({ error: 'Sign in to publish.' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const v = validateSlug(body.slug);
    if (!v.ok) return Response.json({ error: v.error }, { status: 400 });
    const html = typeof body.html === 'string' ? body.html : '';
    if (!html.trim()) return Response.json({ error: 'Nothing to publish yet — build a page first.' }, { status: 400 });
    if (new TextEncoder().encode(html).length > MAX_HTML_BYTES) {
      return Response.json({ error: 'Site is too large to publish (2MB limit).' }, { status: 413 });
    }
    const title = String(body.title || v.slug).slice(0, 120);
    const now = new Date().toISOString();
    const db = base44.asServiceRole;
    const existing = await db.entities.PublishedSite.filter({ slug: v.slug });
    const site = existing[0];
    if (site && site.owner_email !== user.email) {
      return Response.json({ error: `"${v.slug}.lbchub.site" is already taken.` }, { status: 409 });
    }
    if (site) {
      await db.entities.PublishedSite.update(site.id, { title, html, project_id: body.project_id || site.project_id || '', updated_at: now });
    } else {
      await db.entities.PublishedSite.create({
        slug: v.slug, title, html, owner_email: user.email,
        project_id: body.project_id || '', published_at: now, updated_at: now,
      });
    }
    return Response.json({
      ok: true, slug: v.slug,
      url: `https://${v.slug}.lbchub.site`,
      fallback_url: `https://lbc-host-sandy.vercel.app/s/${v.slug}`,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
