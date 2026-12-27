import React from 'react';
import { Loader } from 'lucide-react';
import LuminaMark from '@/components/layout/LuminaMark';
import { cn } from '@/lib/utils';
import { isBlankHtml } from '@/lib/buildPreview';
export { isBlankHtml };

const WIDTH = { desktop: '100%', tablet: '768px', mobile: '390px' };

// Live preview of the generated page. The HTML runs in a sandboxed iframe with
// an opaque origin (scripts only), so it can never reach this app's session.
// The design image is shown only until a live page exists.

// Preview-only navigation guard: generated pages link to /products/... or
// page.html, which inside srcDoc resolves against the app origin and lands
// on blank app routes/sitemap. Intercept clicks, keep navigation inside the
// iframe: show the matching data-page/id section, else build a detail page
// from the clicked card with a Back button. Published HTML is untouched.
const NAV_GUARD = `<script>
(function(){
  function slug(t){return String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}
  function show(el){document.querySelectorAll('[data-page]').forEach(function(s){s.style.display=(s===el?'':'none')});el.scrollIntoView();window.scrollTo(0,0)}
  function detail(title,body){
    var old=document.getElementById('lbc-preview-detail'); if(old)old.remove();
    var d=document.createElement('div'); d.id='lbc-preview-detail';
    d.style.cssText='position:fixed;inset:0;overflow:auto;background:#0b1220;color:#fff;padding:28px 20px;z-index:99999;font-family:Arial,sans-serif';
    var back=document.createElement('button'); back.textContent='← Back';
    back.style.cssText='background:#39ff14;border:0;border-radius:999px;padding:10px 18px;font-weight:700;cursor:pointer';
    back.onclick=function(){d.remove();window.scrollTo(0,0)};
    var h=document.createElement('h1'); h.textContent=title||'Product';
    var p=document.createElement('p'); p.style.whiteSpace='pre-line'; p.textContent=body||'';
    d.append(back,h,p); document.body.appendChild(d); window.scrollTo(0,0);
  }
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a[href]');
    if(!a){
      // Old pages also navigate from buttons/cards: onclick="location.href=…"
      // or data-href/data-url/data-route. Keep those inside the preview too;
      // plain buttons (cart, menu) are left alone.
      var nav=e.target.closest&&e.target.closest('[data-href],[data-url],[data-route],[onclick*="location"],[onclick*="window.open"]');
      if(!nav)return;
      var oc=nav.getAttribute('onclick')||'';
      var m=oc.match(/(?:location(?:\.href)?\s*=|location\.(?:assign|replace)\(|window\.open\()\s*['"]([^'"]+)['"]/);
      var dest=nav.getAttribute('data-href')||nav.getAttribute('data-url')||nav.getAttribute('data-route')||(m&&m[1])||'';
      if(/^(mailto:|tel:|javascript:)/i.test(dest))return; // unparseable location dest still stopped below
      e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
      var card2=nav.closest('article,li,div');
      var title2=((card2&&card2.querySelector('h1,h2,h3,h4'))||nav).textContent.trim();
      detail(title2,(card2?card2.innerText:nav.textContent).trim());
      return;
    }
    var href=a.getAttribute('href')||'';
    if(/^(mailto:|tel:)/i.test(href))return;
    // Capture phase + stopImmediatePropagation: old generated pages carry
    // their own click handlers (onclick / addEventListener) that set
    // location.href='/products/...' — preventDefault alone does not stop
    // them, and the preview escaped to the app sitemap.
    e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
    var hash=href.startsWith('#')?href.slice(1):'';
    var path=href.replace(/^https?:\/\/[^/]+/i,'').replace(/^\.?\//,'').replace(/\.html?$/i,'');
    var key=slug(hash||path.split('/').filter(Boolean).pop()||a.textContent);
    var el=(hash&&document.getElementById(hash))
      ||document.querySelector('[data-page="'+key+'"]')
      ||document.getElementById(key)
      ||document.querySelector('[data-route="'+path+'"],[data-page="'+path+'"]');
    if(el){ if(el.hasAttribute('data-page'))show(el); else el.scrollIntoView({behavior:'smooth'}); return; }
    if(/^https?:\/\//i.test(href)&&!href.includes(location.host)){detail(a.textContent.trim()||'External link','External links are disabled in preview: '+href);return;}
    var card=a.closest('article,li,div');
    var title=(card&&card.querySelector('h1,h2,h3,h4')||a).textContent.trim();
    detail(title,(card?card.innerText:a.textContent).trim());
  },true);
  document.addEventListener('submit',function(e){e.preventDefault();e.stopImmediatePropagation()},true);
  // Generated multi-page sites sometimes hide every [data-page] section
  // and rely on their own JS to show home; if that JS errors the
  // embedded preview is blank. Guarantee one section is visible.
  function ensureVisible(){
    var pages=document.querySelectorAll('[data-page]');
    if(!pages.length)return;
    var any=[].some.call(pages,function(s){return s.style.display!=='none'&&getComputedStyle(s).display!=='none'});
    if(!any)show(pages[0]);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensureVisible);else ensureVisible();
  setTimeout(ensureVisible,600);
  try{window.open=function(){return null};HTMLFormElement.prototype.submit=function(){}}catch(_){}
})();
<\/script>`;
export function withPreviewNavGuard(html) {
  if (!html || html.includes('lbc-preview-detail')) return html;
  // Old saved pages may carry <base href>, target=_top/_blank links, or a
  // meta refresh that resolves against the app origin — neutralize those in
  // the preview copy only (published HTML untouched). Inject the guard as
  // early as possible so it registers before page scripts run.
  const cleaned = html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/\s+target\s*=\s*["']?_(?:top|parent|blank)["']?/gi, '');
  if (/<head\b[^>]*>/i.test(cleaned)) return cleaned.replace(/<head\b[^>]*>/i, (m) => m + NAV_GUARD);
  if (/<body\b[^>]*>/i.test(cleaned)) return cleaned.replace(/<body\b[^>]*>/i, (m) => m + NAV_GUARD);
  return NAV_GUARD + cleaned;
}

export default function PreviewPane({ html: rawHtml, imageUrl, loading, deviceMode, refreshKey }) {
  const html = isBlankHtml(rawHtml) ? null : rawHtml;
  const framed = deviceMode !== 'desktop';

  if (!html && !imageUrl) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground/60 text-sm">
        {loading
          ? <Loader className="w-6 h-6 mb-4 animate-spin text-primary" />
          : <LuminaMark size={48} className="mb-4 opacity-40" />}
        <p>{loading ? 'Designing And Building Your Page…' : 'Your app will appear here'}</p>
      </div>
    );
  }

  return (
    <div className={cn('flex-1 min-h-0 flex flex-col items-center relative overflow-auto', framed && 'bg-muted/20 p-4')}>
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm text-sm text-muted-foreground">
          <Loader className="w-6 h-6 animate-spin text-primary" />
          Updating Your Page…
        </div>
      )}
      {html ? (
        <iframe
          key={refreshKey}
          srcDoc={withPreviewNavGuard(html)}
          title="Live preview"
          sandbox="allow-scripts"
          className={cn('flex-1 w-full min-h-[320px] border-0 bg-white', framed && 'rounded-lg shadow-xl')}
          style={{ maxWidth: WIDTH[deviceMode] || '100%' }}
        />
      ) : (
        <img src={imageUrl} alt="Design" className="m-auto max-w-full h-auto rounded-lg shadow-lg" />
      )}
    </div>
  );
}