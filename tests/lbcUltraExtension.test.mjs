import test from 'node:test'; import assert from 'node:assert';
import { sanitizeSteps } from '../extensions/lbc-browser/planner.js';
test('sanitize + risky',()=>{const s=sanitizeSteps([{type:'open',url:'https://hajwheels.com',label:'open'},{type:'click',target:'Buy now',label:'click Buy'},{type:'evil'}]);assert.equal(s.length,2);assert.equal(s[1].risky,true);});
