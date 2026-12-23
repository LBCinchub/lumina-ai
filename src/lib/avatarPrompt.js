export const AVATAR_STYLES=[
 {id:'anime',label:'Anime',suffix:'anime avatar, clean line art, vibrant colours, expressive eyes'},
 {id:'cute',label:'Cute',suffix:'cute chibi avatar, soft colours, big sparkle eyes, friendly smile'},
 {id:'realistic',label:'Realistic',suffix:'photorealistic portrait avatar, natural light, high detail'},
 {id:'3d',label:'3D',suffix:'3D rendered avatar, Pixar-style, smooth shading, studio light'},
 {id:'cyber',label:'Cyber / LBC glow',suffix:'cyber avatar with glowing teal and purple LBC network nodes, neon rim light, dark background'}];
export function buildAvatarPrompt({description='',style='anime',presentation='neutral',background='',outfit='',fromPhoto=false}={}){
 const s=AVATAR_STYLES.find(x=>x.id===style)||AVATAR_STYLES[0];
 const who=presentation==='woman'?'a woman':presentation==='man'?'a man':'a person';
 const parts=[`[Avatar] Square profile avatar portrait of ${who}, head and shoulders, centred, looking at camera`];
 if(fromPhoto)parts.push('based on the reference photo, keep the same face, hair and identity, transform only the art style');
 if(description.trim())parts.push(description.trim());
 parts.push(s.suffix);
 if(outfit.trim())parts.push(`outfit: ${outfit.trim()}`);
 parts.push(background.trim()?`background: ${background.trim()}`:'clean simple background');
 parts.push('square 1:1 composition, no text, no watermark');
 return parts.join(', ');
}
export function friendlyAvatarError(e){
 const m=String(e?.message||e||'');
 if(/credit|quota|limit|402|insufficient/i.test(m))return 'Avatar generation is paused — image credits are finished right now. Your design is saved here, try Generate again later.';
 return m||'Avatar could not be created. Try again or change the description.';
}
