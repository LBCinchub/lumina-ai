import test from 'node:test';import assert from 'node:assert';
import {buildAvatarPrompt,friendlyAvatarError,AVATAR_STYLES} from '../src/lib/avatarPrompt.js';
test('styles',()=>assert.equal(AVATAR_STYLES.length,5));
test('photo prompt keeps identity',()=>{const p=buildAvatarPrompt({fromPhoto:true,style:'cute',presentation:'woman',outfit:'gold jacket'});assert.match(p,/same face/);assert.match(p,/chibi/);assert.match(p,/gold jacket/);assert.match(p,/Square/);});
test('description prompt',()=>assert.match(buildAvatarPrompt({description:'curly hair, glasses'}),/curly hair/));
test('credit error friendly',()=>assert.match(friendlyAvatarError(new Error('402 credits') ),/paused/));
