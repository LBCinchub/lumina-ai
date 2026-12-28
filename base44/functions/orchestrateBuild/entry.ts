import { invokeLbcAi } from '../../shared/lbcAi.ts';
import { generateLbcImage } from '../../shared/lbcImage.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Authenticated server-side orchestration for the Build workspace.
// Moves LLM + image generation off the client so no integration keys or
// prompts are exposed to the browser. Any user may call it; rate limiting
// is enforced separately by checkBuildRequestLimit before this runs.
//
// step: "design" -> produces a visual description, a generated design image
//                   and the live page as one self-contained HTML document
// step: "title" -> produces a short project title

const HTML_RULES = `You are a senior front-end engineer. Turn the request into ONE complete, self-contained, production-quality HTML document.
- Output only the document: start with <!DOCTYPE html> and end with </html>. No explanations and no markdown fences.
- Use plain CSS in one inline <style> tag, with an explicit body background. Use no CDN, libraries, external assets, analytics, or network requests. When revising existing HTML, replace any external styling dependencies with equivalent inline CSS.
- Responsive: it must look right at 390px (phone), 768px (tablet) and desktop widths.
- Real, specific copy for this subject, never lorem ipsum.
- Visuals: CSS gradients, emoji or inline SVG only. Forms must not submit anywhere.
- Multi-page sites live in this ONE document: each page is a <section data-page="slug">, nav/product links use href="#slug" and inline JS shows that section (hiding others) with a Back/Home link. NEVER link to /products/..., /shop, page.html or any app route — those escape the preview.
- Use inline vanilla JavaScript only where interaction needs it. Build features that can work without a server or account; never present simulated backend actions as real.
- Keep it under about 350 lines and under 45,000 characters total — compact CSS, no repeated blocks.`;

// The model's reply is untrusted text: keep only one complete HTML document.
function extractHtml(raw) {
  const s = typeof raw === 'string' ? raw : String(raw?.content || '');
  const start = s.search(/<!doctype html|<html[\s>]/i);
  const end = s.toLowerCase().lastIndexOf('</html>');
  if (start === -1 || end < start) return null;
  return s.slice(start, end + 7);
}

// A complete-looking document with an empty body still previews blank
// in the embedded builder — treat it as no HTML so retry/fallback runs.
function hasVisibleContent(html) {
  if (!html) return false;
  const body = (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] ?? html;
  const text = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  return text.length >= 20 || /<(img|svg|canvas|video|button|input)\b/i.test(body);
}

let lastBuildError='';
function fallbackHtml(request){
 const shop=/shop|store|tire|tyre|product|cart|e-?commerce/i.test(request);
 const title=shop?'Tire Shop':'Your Website';
 const cards=shop?[['All-Season Tire','225/65R17 · 60,000 km warranty','$149'],['Winter Tire','225/65R17 · severe-snow rated','$169'],['Performance Tire','245/40R18 · high grip','$229'],['All-Terrain Tire','265/70R17 · truck & SUV','$249']]:[['Service One','Quality work, clear pricing.','$99'],['Service Two','Fast booking and support.','$149'],['Service Three','Premium option.','$199']];
 return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;font-family:Arial,sans-serif;background:#0b1220;color:#fff}header,section{max-width:1000px;margin:auto;padding:28px 20px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px}.card{background:#16213a;border-radius:16px;padding:20px}button{background:#39ff14;border:0;border-radius:999px;padding:10px 18px;font-weight:700;cursor:pointer}input{padding:11px;border-radius:10px;border:1px solid #445;width:100%;box-sizing:border-box;margin:6px 0}</style></head><body><header><h1>${title}</h1><p>${shop?'Shop tires by size, compare prices, and book installation.':'Welcome — explore our services and book online.'}</p><p id="cart">Cart: 0 items</p></header><section><h2>${shop?'Featured tires':'Services'}</h2><div class="grid">${cards.map(c=>`<div class="card"><h3>${c[0]}</h3><p>${c[1]}</p><strong>${c[2]}</strong><p><button onclick="add()">Add to cart</button></p></div>`).join('')}</div></section><section><h2>Book / checkout</h2><form onsubmit="event.preventDefault();document.getElementById('ok').textContent='Thanks — request received. We will confirm shortly.'"><input required placeholder="Name"><input required type="email" placeholder="Email"><input type="date"><button>Submit</button><p id="ok"></p></form></section><script>let n=0;function add(){n++;document.getElementById('cart').textContent='Cart: '+n+' item'+(n>1?'s':'')}</script></body></html>`;
}
async function buildHtml(base44, { request, design, currentHtml }) {
  const current = typeof currentHtml === 'string' && currentHtml.trim()
    ? `\n\nCURRENT PAGE (update it to satisfy the request and keep everything the request does not change):\n${currentHtml.slice(0, 60000)}`
    : '';
  try {
    const res = await invokeLbcAi(base44, {
      prompt: `${HTML_RULES}\n\nDESIGN DIRECTION:\n${design}\n\nUSER REQUEST:\n${request}${current}`,
      // Full-page HTML routinely outlives the 60s chat cap; without a
      // longer agent budget the builder silently fell back to LBC.
      agent_timeout_ms: 110000,
    });
    const html = extractHtml(res);
    if (html && html.length > 45000) {
      const retry = await invokeLbcAi(base44, { agent_timeout_ms: 110000, prompt: `${HTML_RULES}\n\nRewrite this page MUCH more compactly, under 40,000 characters, keeping all sections:\n${html.slice(0,60000)}` }).catch(() => null);
      const compact = extractHtml(retry);
      // Blank check applies on this path too: a >45k blank page (or a
      // blank compact rewrite) must not bypass into the preview.
      const chosen = compact && compact.length < html.length && hasVisibleContent(compact) ? compact
        : hasVisibleContent(html) ? html : null;
      if (!chosen) { lastBuildError='model returned a blank page (no visible content)'; return null; }
      return chosen;
    }
    if(!html) lastBuildError='model returned no complete HTML document';
    else if(!hasVisibleContent(html)) { lastBuildError='model returned a blank page (no visible content)'; return null; }
    return html;
  } catch (e) {
    lastBuildError=String(e?.message||e).slice(0,240);
    return null;
  }
}

const DESIGN_SYSTEM = `You are an expert product designer and UI/UX specialist. Your role is to visualize and design beautiful interfaces.

When someone asks you to build something, describe what the design would look like as a detailed visual prompt. Focus on:
- Layout and structure
- Colors, typography, and visual hierarchy
- Key UI elements and their positioning
- Overall aesthetic and mood
- Specific details that make it unique

Respond with a detailed image description (2-3 sentences) that captures the complete visual design.`;

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    let user = null;
    try {
      user = await base44.auth.me();
    } catch (_) {}
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { step, message, history, current_html } = await req.json().catch(() => ({}));
    if (!step) {
      return Response.json({ error: 'step required' }, { status: 400 });
    }

    if (step === 'design') {
      if (!message) {
        return Response.json({ error: 'message required' }, { status: 400 });
      }
      const prompt = `${DESIGN_SYSTEM}

CONVERSATION SO FAR:
${history || '(none)'}

User request: ${message}

Respond with a detailed image description (2-3 sentences) that captures the complete visual design.`;

      let content = message; let designError='';
      try { const res = await invokeLbcAi(base44, { prompt, model: 'gemini_3_1_pro' });
        content = typeof res === 'string' ? res : (res?.content || String(res)); }
      catch(e){ designError=String(e?.message||e).slice(0,200); }

      lastBuildError='';
      let html = await buildHtml(base44, { request: message, design: content, currentHtml: current_html });
      if (!html) html = await buildHtml(base44, { request: message + ' Keep it compact: under 250 lines, complete shop sections if asked.', design: content, currentHtml: '' });
      const buildError = html ? designError : (lastBuildError || designError || 'HTML generation failed');
      if (!html && !current_html) html = fallbackHtml(message); // new preview never empty; never overwrite an existing page with fallback
      const imageUrl = await Promise.race([
        generateLbcImage(content).catch(() => null),
        new Promise(r=>setTimeout(()=>r(null),15000)),
      ]);
      return Response.json({ content, image_url: imageUrl, html, build_error: buildError || undefined, fallback: !!buildError });
    }

    if (step === 'title') {
      if (!message) {
        return Response.json({ error: 'message required' }, { status: 400 });
      }
      const titleRes = await invokeLbcAi(base44, {
        prompt: `Write a 3-5 word title (no quotes, no punctuation at the end, sentence case) that captures what this build request is about:\n\n"${message}"\n\nTitle:`,
      });
      const title = (typeof titleRes === 'string' ? titleRes : '')
        .trim()
        .replace(/^["']|["']$/g, '')
        .slice(0, 60);
      return Response.json({ title: title || null });
    }

    return Response.json({ error: 'Unknown step' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: `Build failed: ${String(error?.message||error).slice(0,240)}` }, { status: 500 });
  }
}