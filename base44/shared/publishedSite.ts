// Shared slug rules for publish-to-subdomain hosting.
export const RESERVED_SLUGS = new Set([
  'www','api','app','admin','lbchub','mail','ftp','smtp','pop','imap','ns1','ns2',
  'cdn','static','assets','blog','support','help','billing','auth','login','signup',
  'dashboard','host','sites','site','publish','preview','staging','dev','test','lbc',
  'lumina','ultra','auto','hub','ai','build','studio','pricing','about','contact',
]);
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
export function validateSlug(raw: unknown): { ok: true; slug: string } | { ok: false; error: string } {
  const slug = String(raw || '').trim().toLowerCase();
  if (slug.length < 3 || slug.length > 32 || !SLUG_RE.test(slug) || slug.includes('--')) {
    return { ok: false, error: 'Slug must be 3-32 chars: lowercase letters, numbers, single hyphens, not starting/ending with a hyphen.' };
  }
  if (RESERVED_SLUGS.has(slug)) return { ok: false, error: `"${slug}" is reserved. Pick another name.` };
  return { ok: true, slug };
}
export function slugifyTitle(title: unknown): string {
  const s = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return s.length >= 3 ? s : '';
}
