import React,{useCallback,useEffect,useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';
import {Upload,Loader2,Download,RefreshCw,Check} from 'lucide-react';
import {AVATAR_STYLES,buildAvatarPrompt,friendlyAvatarError} from '@/lib/avatarPrompt';
import {readAvatarUrl,setAvatarUrl} from '@/lib/avatarStorage';
const chip=(a)=>cn('px-3 py-1.5 rounded-full border text-xs min-h-[36px]',a?'border-foreground bg-foreground text-background':'border-border text-muted-foreground hover:text-foreground');
export default function AvatarMaker(){
 const [mode,setMode]=useState('description');
 const [description,setDescription]=useState('');
 const [style,setStyle]=useState('anime');
 const [presentation,setPresentation]=useState('neutral');
 const [background,setBackground]=useState('');
 const [outfit,setOutfit]=useState('');
 const [photoUrl,setPhotoUrl]=useState('');
 const [photoB64,setPhotoB64]=useState('');
 const [photoMime,setPhotoMime]=useState('image/png');
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState('');
 const [error,setError]=useState('');
 const [saved,setSaved]=useState([]);
 const [chosen,setChosen]=useState(()=>readAvatarUrl());
 const fileRef=useRef(null);
 const loadSaved=useCallback(async()=>{try{const r=await base44.functions.invoke('lbcTwinImage',{action:'get_saved_images'});const all=r?.data?.images||r?.images||[];setSaved(all.filter(x=>String(x.prompt||'').startsWith('[Avatar]')));}catch(_){setSaved([]);}},[]);
 useEffect(()=>{loadSaved();},[loadSaved]);
 const onFile=(e)=>{const f=e.target.files?.[0];if(!f)return;if(f.size>8*1024*1024){setError('Photo is too large — use one under 8MB.');return;}const r=new FileReader();r.onload=()=>{const url=String(r.result||'');setPhotoUrl(url);setPhotoB64(url.split(',')[1]||'');setPhotoMime(['image/png','image/jpeg','image/webp'].includes(f.type)?f.type:'image/png');setMode('photo');setError('');};r.onerror=()=>setError('Photo could not be read. Try another image.');r.readAsDataURL(f);};
 const generate=async()=>{
  if(busy)return;
  if(mode==='photo'&&!photoB64){setError('Upload your photo first, or switch to Description.');return;}
  if(mode==='description'&&!description.trim()){setError('Describe your avatar first.');return;}
  setBusy(true);setError('');
  const prompt=buildAvatarPrompt({description,style,presentation,background,outfit,fromPhoto:mode==='photo'});
  try{
   // LBC API image generation (no Base44 GenerateImage credits).
   const res=await base44.functions.invoke('lbcImage',mode==='photo'
    ?{prompt,reference_image_base64:photoB64,reference_mime:photoMime}
    :{prompt});
   const d=res?.data||res||{};const url=d.image_url;
   if(url){setResult(url);loadSaved();}else setError(friendlyAvatarError(d.error||'Avatar could not be created.'));
  }catch(e){setError(friendlyAvatarError(e));}finally{setBusy(false);}
 };
 const useAvatar=(url)=>{setChosen(url);setAvatarUrl(url);}; // saves + notifies top-middle header immediately
 return(<div className="space-y-4">
  <p className="text-sm text-muted-foreground">Create your avatar from your photo or a description. Private to your account — nothing is shared publicly.</p>
  <div className="flex gap-2" role="group" aria-label="Avatar source">
   <button type="button" className={chip(mode==='photo')} onClick={()=>setMode('photo')}>From my photo</button>
   <button type="button" className={chip(mode==='description')} onClick={()=>setMode('description')}>From description</button>
  </div>
  {mode==='photo'&&(<div className="space-y-2">
   <button type="button" onClick={()=>fileRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm min-h-[44px]"><Upload className="w-4 h-4"/>{photoUrl?'Photo added — tap to change':'Upload your photo'}</button>
   <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="hidden"/>
   {photoUrl&&<img src={photoUrl} alt="Your uploaded reference" className="w-28 h-28 object-cover rounded-full border border-border"/>}
   <p className="text-[12px] text-muted-foreground">Your photo is used only to create your avatar.</p>
  </div>)}
  <textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3} placeholder={mode==='photo'?'Optional: change hair, smile, vibe…':'Describe you: hair, eyes, smile, vibe…'} className="w-full px-3 py-2 rounded-md border border-input bg-transparent text-sm resize-none"/>
  <div className="flex flex-wrap gap-2" role="group" aria-label="Avatar style">{AVATAR_STYLES.map(s=><button key={s.id} type="button" className={chip(style===s.id)} onClick={()=>setStyle(s.id)}>{s.label}</button>)}</div>
  <div className="flex flex-wrap gap-2" role="group" aria-label="Presentation">{[['woman','Woman'],['man','Man'],['neutral','Neutral']].map(([id,l])=><button key={id} type="button" className={chip(presentation===id)} onClick={()=>setPresentation(id)}>{l}</button>)}</div>
  <div className="grid sm:grid-cols-2 gap-2">
   <input value={outfit} onChange={e=>setOutfit(e.target.value)} placeholder="Outfit vibe (optional)" className="px-3 py-2 rounded-md border border-input bg-transparent text-sm min-h-[44px]"/>
   <input value={background} onChange={e=>setBackground(e.target.value)} placeholder="Background (optional)" className="px-3 py-2 rounded-md border border-input bg-transparent text-sm min-h-[44px]"/>
  </div>
  <Button onClick={generate} disabled={busy} className="w-full min-h-[44px]">{busy?<><Loader2 className="w-4 h-4 mr-1.5 animate-spin"/>Creating your avatar…</>:result?'Regenerate Avatar':'Create Avatar'}</Button>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {result&&(<div className="text-center space-y-3">
   <img src={result} alt="Your new avatar" className="w-56 h-56 object-cover rounded-full border-4 border-border mx-auto"/>
   <div className="flex justify-center gap-2 flex-wrap">
    <a href={result} target="_blank" rel="noreferrer" download className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm min-h-[44px]"><Download className="w-4 h-4"/>Download</a>
    <button type="button" onClick={generate} className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm min-h-[44px]"><RefreshCw className="w-4 h-4"/>Regenerate</button>
    <button type="button" onClick={()=>useAvatar(result)} className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm min-h-[44px]">{chosen===result?<><Check className="w-4 h-4"/>My Avatar</>:'Use as My Avatar'}</button>
   </div></div>)}
  {saved.length>0&&(<div><h3 className="text-sm font-medium mb-2">My Avatars</h3><div className="grid grid-cols-3 sm:grid-cols-4 gap-3">{saved.map(s=>(<button key={s.id} type="button" onClick={()=>{setResult(s.image_url);}} className="rounded-full overflow-hidden border border-border"><img src={s.image_url} alt="Saved avatar" className="w-full aspect-square object-cover"/></button>))}</div></div>)}
 </div>);
}
