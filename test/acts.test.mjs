// Rachel's scenes: the table and the films (scenes.mjs), and the player (show/acts.js) in a real Chrome without a window, with a tiny film made
// here. Skipped where there is no Chrome or no ffmpeg.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chrome, encode, inChrome } from './chrome.mjs';
import { ANSWERS, LINE, SCENES, films, sceneMs as msOf } from '../service/src/scenes.mjs';
import { page } from '../service/src/screen.mjs';

const sceneMs = (name, config, dir, who = 'rachel') => msOf(name, config, dir, who);         // never who is chosen on this PC

const ROOT = mkdtempSync(join(tmpdir(), 'desk-acts-')); after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const TINY = join(ROOT, 'tiny.mp4'), DIR = join(ROOT, 'scenes'); mkdirSync(DIR);
const made = encode(TINY, 'color=c=red:s=96x46:r=30:d=1.5', '-f', 'lavfi', '-i', 'sine=d=1.5', '-c:a', 'aac', '-shortest'), noFilm = !made && 'no ffmpeg here', skip = !chrome ? 'no Chrome here' : noFilm;

test('44 scenes: 23 for what happens, three of them quiet, and twenty-one for a time of the day, fifteen of the town and six with the cow', () => {
  const town = Object.keys(SCENES).filter(n => SCENES[n].mood); assert.equal(Object.keys(SCENES).length, 44); assert.equal(town.length, 21); assert.equal(town.filter(n => SCENES[n].cow).length, 6); assert.deepEqual(Object.keys(SCENES).filter(n => !SCENES[n].rank && !SCENES[n].mood), ['read', 'jeep', 'beagle']);
  for (const n of town) { assert.match(SCENES[n].mood, /^(day|evening|night)$/); assert.ok(!SCENES[n].rank && !LINE[n], n); } for (const n of ['coffee', 'carrot', 'fence', 'stars']) assert.ok(town.includes(n), n);
  for (const [n, s] of Object.entries(SCENES)) { assert.match(n, /^[a-z]{1,12}$/); assert.ok(s.title && (s.when || s.mood), n); } for (const n of ANSWERS) assert.ok(SCENES[n], n);
  assert.doesNotMatch(page({}), /\bhorse/i);
});
test('with Line Rachel on the Show: what the line draws, and how long an answer waits for it', () => {
  assert.deepEqual(Object.entries(LINE).map(([n, s]) => [n, s.state, s.what]), [['king', 'done', undefined], ['or', 'wrong', undefined], ['morning', 'morning', undefined], ['night', 'night', undefined], ['meeting', 'meeting', undefined], ['popcorn', 'video', undefined], ['read', 'book', undefined], ['beagle', 'passing', 'beagle'], ['jeep', 'passing', 'jeep']]);
  const on = join(ROOT, 'lineon.json'), off = join(ROOT, 'lineoff.json'), ms = (n, f = on) => sceneMs(n, f, ROOT, 'line'); writeFileSync(on, '{}'); writeFileSync(off, '{"scenes":false}');
  assert.deepEqual([ms('king'), ms('go'), ms('__proto__'), ms('king', off), ms('king', join(ROOT, 'none.json'))], [LINE.king.seconds * 1000 + 1000, 0, 0, 0, 0]);
});
test('how long an answer waits: as long as the film, and not at all without one, for half a one, or where the scenes are off', { skip: noFilm }, () => {
  const on = join(ROOT, 'on.json'), off = join(ROOT, 'off.json'), dir = join(ROOT, 'some'); mkdirSync(dir); writeFileSync(on, '{}'); writeFileSync(off, '{"scenes":false}');
  assert.deepEqual(films(join(ROOT, 'nowhere')), []); copyFileSync(TINY, join(dir, 'king.mp4')); copyFileSync(TINY, join(dir, 'nobody.mp4')); writeFileSync(join(dir, 'or.mp4'), readFileSync(TINY).subarray(0, -100)); writeFileSync(join(dir, 'go.mp4'), 'no film');
  const [king, or, go, ...more] = films(dir); assert.ok(king.seconds >= 1.4 && king.seconds < 1.7, String(king.seconds)); assert.deepEqual([king.name, or.seconds, go.seconds, more], ['king', 0, 0, []]);
  assert.equal(sceneMs('king', on, dir), Math.round(king.seconds * 1000) + 1000); assert.deepEqual([sceneMs('or', on, dir), sceneMs('hello', on, dir), sceneMs('king', off, dir), sceneMs('king', join(ROOT, 'none.json'), dir)], [0, 0, 0, 0]);
});

let pages = 0;
async function inside(steps, flags = []) {
  for (const n of ['king', 'or', 'knock', 'clear', 'friday', 'hello', 'go', 'read', 'beagle', 'tickle']) copyFileSync(TINY, join(DIR, `${n}.mp4`)); writeFileSync(join(DIR, 'huh.mp4'), 'no film');
  const file = join(ROOT, `p${++pages}.html`), src = readFileSync(resolve(import.meta.dirname, '../service/src/show/acts.js'), 'utf8');
  const list = [...Object.keys(SCENES)].filter(n => n !== 'jeep').map(name => ({ name, rank: SCENES[name].rank, mood: SCENES[name].mood, seconds: 1.5 }));
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#00f"><script>${src}</script><script>
    var on=()=>document.querySelector('.act')&&document.querySelector('.act').dataset.act,wait=ms=>new Promise(r=>setTimeout(r,ms)),el=()=>document.querySelector('.act'),seen=()=>!!el()&&getComputedStyle(el()).opacity==='1';
    var until=async(ok,ms)=>{for(var i=0;i<(ms||2500)/20&&!ok();i++)await wait(20);return ok()},before=document.querySelectorAll('*').length,left=()=>document.querySelectorAll('*').length-before,LIST=${JSON.stringify(list)};</script></body>`);
  return inChrome(file, join(ROOT, `u${pages}`), 'typeof LIST==="object"', steps, flags);
}
/* global act, actEnd, films, ACTS, LIST, on, el, seen, wait, until, left */
test('a film comes up with its first picture, fills the page, ends by itself and leaves nothing behind; loud, or quiet', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const out = {}; out.none = [act('king'), on()]; films(LIST); out.list = [Object.keys(ACTS).length, ACTS.king, ACTS.read.quiet];
    out.start = [act('king'), on(), seen(), getComputedStyle(el()).pointerEvents]; const v = el().querySelector('video'); out.up = [await until(seen), v.currentTime < .5, v.readyState >= 2, v.muted, v.controls, getComputedStyle(el()).backgroundColor, el().offsetWidth === innerWidth && el().offsetHeight === innerHeight];
    const t = performance.now(); out.end = [await until(() => !on()), performance.now() - t > 1000, v.hasAttribute('src'), left()]; act('hello', { quiet: true }); out.quiet = el().querySelector('video').muted; actEnd(); ACTS.snake = { rank: 0, mood: 'day', seconds: 1.5, src: 'scenes/king.mp4' }; act('snake'); out.soft = [getComputedStyle(el()).backgroundColor, getComputedStyle(el()).transitionDuration]; actEnd(); delete ACTS.snake; actEnd(); out.gone = left(); return out;
  });
  assert.deepEqual(got, { none: [false, null], list: [43, { rank: 3, quiet: false, late: false, seconds: 1.5 }, true], start: [true, 'king', false, 'none'], up: [true, true, true, false, false, 'rgb(243, 243, 243)', true], end: [true, true, false, 0], quiet: true, soft: ['rgba(0, 0, 0, 0)', '0.6s'], gone: 0 });
});
test('unknown names, a tap that goes no further, a broken film, one that never begins, and who gives way to whom', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const out = {}; films(LIST); let behind = 0; ['pointerdown', 'pointerup', 'click'].forEach(k => document.addEventListener(k, () => behind++)); const send = (e, k) => e.dispatchEvent(new PointerEvent(k, { bubbles: true }));
    out.unknown = [act('nobody'), act('toString'), act(), act('jeep'), on()];
    act('king', { quiet: true }); await until(seen); send(el(), 'pointerdown'); send(document.body, 'pointerup'); send(document.body, 'click'); out.tap = [on(), left(), behind]; await wait(800); send(document.body, 'pointerdown'); out.later = behind;
    const pokes = []; window.poke = again => pokes.push(again); act('tickle', { quiet: true }); await until(seen); send(el(), 'pointerdown'); send(document.body, 'pointerup'); send(el(), 'pointerdown'); out.poked = [on(), pokes]; actEnd(); await wait(800);
    out.broken = [act('huh'), await until(() => !on(), 1000), left()];
    const P = HTMLMediaElement.prototype, play = P.play; P.play = () => new Promise(() => {}); act('go'); const t = performance.now(); await wait(2500); out.never = [on(), await until(() => !on()), performance.now() - t < 3600]; P.play = play;
    out.top = ['king', 'or', 'knock'].map(n => { act(n, { quiet: true }); const r = ['clear', 'friday', 'hello', 'read'].map(m => act(m)); r.push(on()); actEnd(); return r; });
    out.up = [act('read'), act('hello'), on(), act('beagle'), act('clear'), on(), act('go'), act('or'), on(), document.querySelectorAll('.act').length]; await wait(300); out.still = on(); actEnd(); out.end = left(); return out;
  });
  assert.deepEqual(got, { unknown: [false, false, false, false, null], tap: [null, 0, 0], later: 1, poked: ['tickle', [true, true]], broken: [true, true, 0], never: ['go', true, true],
    top: ['king', 'or', 'knock'].map(n => [false, false, false, false, n]), up: [true, true, 'hello', false, true, 'clear', false, true, 'or', 1], still: 'or', end: 0 });
});
test('a screen that must not move plays none', { skip, timeout: 240_000 }, async () => {
  assert.deepEqual(await inside(function () { films(LIST); return [act('king'), on()]; }, ['--force-prefers-reduced-motion']), [false, null]);
});
