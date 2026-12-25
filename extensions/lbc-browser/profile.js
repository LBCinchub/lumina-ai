// Persistent LBC business profile (chrome.storage.local in panel). So Ultra
// stops asking what the business does every time: products/services/brand
// voice are remembered, editable by chat, and sent to the planner.
export const PROFILE_KEY = 'lbcBusinessProfile';
export function parseProfileCommand(text = '') {
  const t = String(text).trim();
  if (/^(show|what is|what's) (my )?(business )?profile/i.test(t)) return { action: 'show' };
  if (/^(forget|delete|clear) (my )?(business )?profile/i.test(t)) return { action: 'forget' };
  let m = t.match(/^(?:remember|save|update)(?: my)?(?: business| profile| products?| services?)?[:\s]+(.+)$/i)
    || t.match(/^my (?:business|products?|services?|brand voice) (?:is|are)[:\s]+(.+)$/i);
  if (m && /business|product|service|brand|profile|remember|save/i.test(t))
    return { action: 'save', text: m[1].trim() };
  return null;
}
export function mergeProfile(oldProfile, text) {
  const p = { ...(oldProfile || {}), notes: String(text || '').slice(0, 2000), updatedAt: new Date().toISOString() };
  const grab = (re) => { const m = String(text).match(re); return m ? m[1].trim().slice(0, 500) : undefined; };
  p.name = grab(/(?:business|company|name)(?: is|:)\s*([^.;]+)/i) || p.name;
  p.products = grab(/products?(?: are| is|:)\s*([^.;]+)/i) || p.products;
  p.services = grab(/services?(?: are| is|:)\s*([^.;]+)/i) || p.services;
  p.brandVoice = grab(/(?:brand voice|tone|voice)(?: is|:)\s*([^.;]+)/i) || p.brandVoice;
  p.audience = grab(/(?:audience|customers?)(?: are| is|:)\s*([^.;]+)/i) || p.audience;
  return p;
}
export function formatProfile(p) {
  if (!p?.notes && !p?.name) return 'No business profile saved yet. Tell me once: “remember my business: name…, products…, services…, brand voice…” and I’ll use it for every post.';
  return ['🏢 Business profile (saved in this Chrome):',
    p.name && 'Name: ' + p.name, p.products && 'Products: ' + p.products,
    p.services && 'Services: ' + p.services, p.brandVoice && 'Brand voice: ' + p.brandVoice,
    p.audience && 'Audience: ' + p.audience, p.notes && 'Notes: ' + p.notes,
    'Say “remember my business: …” to update, “forget my business profile” to delete.'].filter(Boolean).join('\n');
}
export function detectMediaPost(text = '') {
  const t = String(text);
  const media = /\bvideo|clip|reel\b/i.test(t) ? 'video'
    : /\b(picture|image|photo|graphic|poster)\b/i.test(t) ? 'image' : null;
  const post = /\b(post|publish|share|update)\b/i.test(t);
  const businessUpdate = /\bpost\b.*\b(update|about)\b.*\b(product|service|business|offer|promo)/i.test(t)
    || /\b(new update|post an update)\b/i.test(t);
  if ((media && post) || businessUpdate) return { media: media || 'image', businessUpdate };
  if (media && /\b(make|generate|create)\b/i.test(t)) return { media, businessUpdate: false };
  return null;
}
