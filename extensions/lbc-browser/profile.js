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

// ---- Fallback caption generation (planner unavailable) -------------------
// v2.5.0 failure: fallback asked "What should the post say?", user answered
// "tell me the new update we did today" (an INSTRUCTION), and that exact
// sentence was typed into Facebook 5x. An instruction/question is NEVER
// draft text: generate a real caption from the saved business profile +
// recent LBC Ultra release context instead.
export const LBC_ULTRA_UPDATE = {
  version: '2.9.2',
  points: [
    'plain-chat side panel that stays with you on any tab',
    'AI-first planning that understands vague requests exactly',
    'opt-in tab vision so it can see the page it is working on',
    'it prepares everything to a ready preview and asks approval only before the final post',
    'human-paced browsing in your real Chrome',
    'business memory + picture/video post drafting',
    'Facebook composer drafting with verified text, typed once',
    'autonomous goal loop: give one goal and it keeps working until done',
    'organized task brain: understands the goal, checklist, constraints and success criteria before acting',
    'visible LBC mouse cursor inside Chrome pages: move, hover, click, drag and scroll',
    'tab discipline: work tab stays pinned, research in its own tab, prices carried back, mouse stays visible',
  ],
};
const INSTRUCTION_RE = /^(please\s+)?(tell me|show me|write|draft|compose|create|make|generate|post|publish|share|give me|say|announce|describe|explain|what|how|why|when|who|can you|could you|do it|go ahead)\b/i;
export function isInstructionOrQuestion(text = '') {
  const t = String(text).trim();
  if (!t) return true;
  if (/^(exactly|say exactly|post exactly|use exactly)[:\s]/i.test(t)) return false; // explicit verbatim
  if (INSTRUCTION_RE.test(t)) return true;
  if (/\?\s*$/.test(t)) return true;
  if (/\b(new update|update we did|what('s| is) new|about (the|our|my)? ?(new )?update|about lbc ultra)\b/i.test(t)) return true;
  return false;
}
export function verbatimContent(text = '') {
  const t = String(text).trim();
  const m = t.match(/^(?:exactly|say exactly|post exactly|use exactly)[:\s]+["“]?(.+?)["”]?$/i)
    || t.match(/^["“](.+)["”]$/);
  return m ? m[1].trim() : null;
}
export function fallbackCaption({ profile = null, topic = '', history = [], page = null } = {}) {
  const topicText = [topic, ...(history || []).map(h => h?.text || ''), page?.title || ''].join(' ');
  const name = profile?.name || 'LBC Network';
  const offer = [profile?.products && `Products: ${profile.products}`,
    profile?.services && `Services: ${profile.services}`].filter(Boolean).join(' · ');
  if (/lbc\s*ultra|browser agent|side ?panel|chrome extension/i.test(topicText)) {
    const pts = LBC_ULTRA_UPDATE.points.slice(0, 4).map(p => '• ' + p[0].toUpperCase() + p.slice(1)).join('\n');
    return `LBC Ultra v${LBC_ULTRA_UPDATE.version} is here! 🚀\n\n` +
      `Your AI browser agent, right inside Chrome:\n${pts}\n\n` +
      `Tell LBC Ultra what to do — open, check, read, click, type, or post — and you keep the final say before anything is published.\n\n` +
      `Try it at https://lbchub.site/browser — what's the first thing you'd ask LBC Ultra to handle?`;
  }
  if (offer || profile?.notes) {
    return `New update from ${name}! 🚀\n\n${offer || profile.notes}\n\n` +
      `Message us to learn more — we'd love to help.`;
  }
  return `New update from ${name}! 🚀\n\nWe're building and improving every day for our community. ` +
    `Stay tuned — more is coming. Visit https://lbchub.site to see what's new.`;
}
// Resolve what actually gets typed: explicit verbatim only when the user
// clearly dictated exact text; instructions/questions become a generated
// caption, never the instruction itself.
export function resolveDraftContent(text, ctx = {}) {
  const verbatim = verbatimContent(text);
  if (verbatim) return { content: verbatim, generated: false };
  if (isInstructionOrQuestion(text))
    return { content: fallbackCaption({ ...ctx, topic: [ctx.topic, text].filter(Boolean).join(' ') }), generated: true };
  return { content: String(text).trim(), generated: false };
}
