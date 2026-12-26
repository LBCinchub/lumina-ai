import React from 'react';
import { Loader } from 'lucide-react';
import LuminaMark from '@/components/layout/LuminaMark';
import { cn } from '@/lib/utils';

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
    var a=e.target.closest&&e.target.closest('a[href]'); if(!a)return;
    var href=a.getAttribute('href')||'';
    if(/^(mailto:|tel:)/i.test(href))return;
    e.preventDefault();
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
  document.addEventListener('submit',function(e){e.preventDefault()},true);
})();
<\/script>`;
export function withPreviewNavGuard(html) {
  if (!html || html.includes('lbc-preview-detail')) return html;
  return html.includes('</body>') ? html.replace('</body>', NAV_GUARD + '</body>') : html + NAV_GUARD;
}

export default function PreviewPane({ html, imageUrl, loading, deviceMode, refreshKey }) {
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
          className={cn('flex-1 w-full border-0', framed && 'rounded-lg shadow-xl')}
          style={{ maxWidth: WIDTH[deviceMode] || '100%' }}
        />
      ) : (
        <img src={imageUrl} alt="Design" className="m-auto max-w-full h-auto rounded-lg shadow-lg" />
      )}
    </div>
  );
}