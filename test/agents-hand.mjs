// What the tests of the page Agents share, on top of hand.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { insideOf } from './hand.mjs';

// D(3, 2): two sessions with three and two agents. pics(): how often the page drew in so many ms. words(): what stands there
const TOOLS = `window.D=(...n)=>({agents:n.reduce((a,b)=>a+b,0),sessions:n.length,about:false,says:'So many.',list:n.map((k,s)=>({id:'s'+s,state:k?'works':'rests',agents:[...Array(k)].map((_,i)=>({id:'a'+s+'x'+i,task:'Task '+s+' '+i,minutes:3,state:'works'}))}))});
window.ag=()=>document.querySelector('.ag');window.say1=()=>[...document.querySelectorAll('.agN b')].filter(see).map(e=>e.textContent).concat(document.querySelector('.agS').textContent);window.tasks=()=>[...document.querySelectorAll('.agT.on')].map(e=>e.textContent);window.kept=()=>document.querySelectorAll('.agT').length;
{const c=CanvasRenderingContext2D.prototype,was=c.clearRect;window.drew=0;c.clearRect=function(...a){if(this.canvas.parentNode?.classList?.contains('ag'))drew++;return was.apply(this,a)}}window.pics=async ms=>{const n=drew;await wait(ms);return drew-n};
window.run=async ms=>{for(;ms>0;ms-=100)await skip(100)};window.there=async()=>{await swipe(-500);await swipe(-500);await run(700)};`;
// steps run in the page of that assistant, in a folder of its own under root
const runs = {};
export const insideAgents = root => (who, steps, o) => { if (!runs[who]) { const dir = join(root, who); mkdirSync(dir, { recursive: true }); runs[who] = insideOf(who, dir); } return runs[who](`async function(){${TOOLS}return(${steps})()}`, o); };
