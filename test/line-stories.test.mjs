// The little stories of Line Rachel (show/line.html), in the engine alone, with a fixed clock. Skipped where there is no Chrome
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome, inChrome } from './chrome.mjs';
import { cut, slim } from '../service/src/line-page.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-ls-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const KEYS = ['butterfly', 'campfire', 'coffee', 'dance', 'fishing', 'jeep', 'kiss', 'kite', 'leash', 'movie', 'rope', 'selfie', 'star', 'umbrella', 'wave'];
let n = 0;
async function engine(steps) {
  const file = join(ROOT, `e${++n}.html`); writeFileSync(file, `<!doctype html><canvas id="c"></canvas><script>${slim(cut(readFileSync(new URL('../service/src/show/line.html', import.meta.url), 'utf8')))}</script><script>${TOOLS}</script>`);
  return inChrome(file, join(ROOT, `u${n}`), '!!window.far', steps);
}
/* global line, far, go, W */
// far: the farthest a point of a is from the line b, on the screen
const TOOLS = `window.W=960;window.go=s=>{for(let i=0;i<s*60;i++)line.step(1/60)};
window.far=(a,b)=>{let m=0;for(let i=0;i<a.length;i+=5){const[x,y]=a[i];if(x<0||x>W||y<0||y>454)continue;let d=1e9;for(let j=0;j<b.length-1;j++){const[u,v]=b[j],X=b[j+1][0]-u,Y=b[j+1][1]-v,L=X*X+Y*Y,t=L?Math.max(0,Math.min(1,((x-u)*X+(y-v)*Y)/L)):0,e=(u+t*X-x)**2+(v+t*Y-y)**2;if(e<d)d=e}if(d>m)m=d}return Math.sqrt(m)};line('rest',{working:2,waits:1,time:'7:14'});go(2)`;

test('fifteen stories, at least six with the family, and nobody has a name in them', () => {
  const e = readFileSync(new URL('../service/src/show/line.html', import.meta.url), 'utf8');
  assert.deepEqual([...e.matchAll(/^story\(\{key:'(\w+)'/gm)].map(m => m[1]), KEYS); assert.ok([...e.matchAll(/^story\(\{key:.*?who:\[([^\]]*)\]/gm)].filter(m => /'p\d'/.test(m[1])).length >= 6);
});
test('each story from rest and back to it: one line from edge to edge, never more points than there is room for, and it is over when it says', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const o = { keys: line.stories.map(s => s.key), bad: [] };
    for (const s of line.stories) {
      if (!line('story', { what: s.key })) o.bad.push(`${s.key} does not begin`); let most = 0; const say = w => { if (o.bad.length < 20) o.bad.push(`${s.key} ${line.info().storyT.toFixed(1)}: ${w}`); };
      for (let i = 0; i < s.seconds * 30 - 2; i++) {
        line.step(1 / 30); const p = line.pts(), a = line.info(); most = Math.max(most, p.length); if (a.story !== s.key) { say('ended too early'); break; }
        if (p.some(q => !Number.isFinite(q[0] + q[1] + q[2]))) { say('no number'); break; }
        if (p[0][0] > 0) say(`begins at ${p[0][0]}`); if (p.at(-1)[0] < W) say(`ends at ${p.at(-1)[0]}`);
      }
      if (most > 2400 || line.info().full) say(`${most} points`); go(.2); if (line.info().state !== 'rest' || line.info().story) say('does not end'); go(1.5);
    }
    return o;
  });
  assert.deepEqual(got, { keys: KEYS, bad: [] });
});
test('broken off at any moment by any mood: no leap, and in half a second it is over', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const bad = []; let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, moods = ['listen', 'think', 'speak', 'waits', 'done', 'rest', 'time'];
    for (let k = 0; k < 45; k++) {
      const s = line.stories[k % line.stories.length], m = moods[k % moods.length]; line('story', { what: s.key }); const at = rnd() * (s.seconds - .2); for (let i = 0; i < at * 30; i++) line.step(1 / 30);
      const a = line.pts(); line(m, {}); line.step(1e-4); const b = line.pts(), d = far(a, b); if (d > 6) bad.push(`${s.key} ${at.toFixed(1)} > ${m}: ${d.toFixed(0)} px`);
      if (line.info().story) bad.push(`${s.key} goes on`); go(.5); if (line.info().mixing) bad.push(`${s.key} > ${m}: still on the way`); line('rest', {}); go(3); const i = line.info(); if (i.state !== 'rest' || i.run || i.n > 1300) bad.push(`${s.key} > ${m}: not at rest`);
    }
    return bad;
  });
  assert.deepEqual(got, []);
});
test('one story after another, an unknown one, and she is herself again afterwards', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const o = {}; o.unknown = line('story', { what: 'nope' }); o.proto = line('story', { what: '__proto__' }); o.none = line.info().story; line('story', { what: 'jeep' }); go(5); line('story', { what: 'star' }); o.next = line.info().story; go(16);
    line('rest', {}); go(4); line.set({ nextTime: 1e9, phase: 0 }); const m = line.info(); o.after = [m.state, m.n < 1300]; return o;
  });
  assert.deepEqual(got, { unknown: false, proto: false, none: null, next: 'star', after: ['rest', true] });
});
test('the eyes have their colours, on her and on the family, at rest nothing else does, and a shut eye is a white line; an open one has a white, a pupil and a light in it', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    // the colours on the glass, as brown, gray and blue, counted in points of the picture
    const count = () => { const c = line.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, o = { brown: 0, gray: 0, blue: 0 }, is = (i, r, g, b) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 12;
      for (let i = 0; i < d.length; i += 4) if (is(i, 138, 74, 32)) o.brown++; else if (is(i, 143, 176, 198)) o.gray++; else if (is(i, 85, 165, 234)) o.blue++; return Object.keys(o).filter(k => o[k] > 25).join(' '); };
    const at = (what, t) => { line('rest', {}); go(2); line('story', { what }); go(t); return count(); }, o = {}; go(3); line.set({ nextBlink: 1e9 }); line.step(1 / 60); go(.3); o.rest = count();
    // her eye: black in its middle, white beside it, the iris between them
    { const p = line.pts(), k = line.lids, m = [...p.keys()].filter(i => k[i] === -1 && p[i][0] > 250).map(i => p[i]), at = (x, y) => [...line.canvas.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3), xs = m.map(q => q[0]), ys = m.map(q => q[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2 + 2; o.eye = [at(x, y)[0] < 30, at(x + 11, y)[0] > at(x + 11, y)[2] + 50, at(x - 1, y + 24)[2] > 200]; }
    line('night', {}); go(3); o.night = count(); o.kiss = at('kiss', 1.5); o.selfie = at('selfie', 5.5); o.kite = at('kite', 4.6); o.wave = at('wave', 8.2); return o;
  });
  assert.deepEqual(got, { rest: 'brown', eye: [true, true, true], night: '', kiss: 'brown gray', selfie: 'brown blue', kite: 'brown', wave: 'brown gray blue' });
});
