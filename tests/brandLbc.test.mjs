import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const files=['src/pages/Insights.jsx','src/pages/VPS.jsx','src/lib/threadPdf.js','src/components/context/DocumentLibrary.jsx','base44/agents/lumina.jsonc'];
test('user-visible brand is LBC, Lumina only token/internal',()=>{for(const f of files){const t=fs.readFileSync(f,'utf8');assert(!/Lumina(?!State)/.test(t.replace(/lumina\.jsonc/g,'')),f+' still shows Lumina');}});
