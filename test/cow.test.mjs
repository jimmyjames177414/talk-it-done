// Just Rachel's home with the highland cows (show/herd.js with show/loops.js), in a real Chrome. Skipped where there is none. What the PC sends for it: screen.test.mjs
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome, encode } from './chrome.mjs';
import { insideOf } from './hand.mjs';
import { COATS, coatOf, pickCoat, picked } from '../service/src/assistants.mjs';
import { COW, LIGHTS, PLAYS, SCENES, cowFilms, films, timeOfDay } from '../service/src/scenes.mjs';
import { page } from '../service/src/screen.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-cow-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const run = insideOf('rachel', ROOT);
// have: these films are on the Show. hour: the PC's clock. herdNow: what stands before the fence. film: what is seen
const TOOLS = `window.have=n=>loops(n.map(name=>({name,size:7})));window.lit=c=>['day','evening','night'].map(l=>l+c);window.hour=(h,m=0)=>numbers({...GOOD,offset:180+(h-14)*60+m});window.film=async(ms=600)=>{const s=await loop(ms);return s.replace(' moves','')};
window.jobs=(...n)=>sessions(board(['working','waiting','background','idle','finished'].flatMap((state,i)=>Array.from({length:n[i]||0},(_,k)=>job(state+k,{state})))));
window.herdNow=()=>{const c=[...document.querySelectorAll('#herd i')].filter(e=>!e.gone);return{n:c.length,bells:c.filter(e=>e.bell).length,places:c.map(e=>e.style.transform),more:see($('more'))?t('more'):''}};`;
const inside = (steps, o) => run(`async function(){${TOOLS}return(${steps})()}`, o);
/* global $, t, wait, skip, see, all, pick, press, polled, taps, job, board, have, lit, hour, film, jobs, herdNow, herd, cow, loops, films, sessions, numbers, mood, say, home, touch, playAll, LOOK, GOOD, loop */

test('the films: a loop for each light and colour, four plays in each, six more over the whole page; the light is that of the other films', () => {
  assert.deepEqual([COW.loops.length, COW.plays.length, COW.over.length], [9, 36, 12]); assert.ok(COW.loops.includes('dayginger') && COW.plays.includes('scratcheveningblack') && COW.over.includes('flickblack')); for (const n of [...COW.loops, ...COW.plays, ...COW.over]) assert.match(n, /^[a-z]+$/);
  assert.deepEqual(Object.entries(SCENES).filter(([, s]) => s.cow).map(([n, s]) => [n, s.mood]), [['flick', 'day'], ['flower', 'day'], ['street', 'day'], ['apple', 'day'], ['book', 'evening'], ['call', 'day']]); assert.deepEqual([cowFilms(join(ROOT, 'none')), films(join(ROOT, 'none'))], [[], []]); assert.deepEqual(PLAYS, ['scratch', 'fringe', 'shoulder', 'bird']);
});
test('the colour is kept in a file, what is odd in it is ginger, and "every day" goes through all three', () => {
  const f = join(ROOT, 'deep/cow.json'); assert.equal(picked(f), 'ginger'); assert.equal(pickCoat('cream', f), true); assert.equal(picked(f), 'cream'); assert.equal(pickCoat('blue', f), false); assert.equal(pickCoat(undefined, f), false); assert.equal(picked(f), 'cream'); assert.equal(coatOf('black'), 'black');
  assert.deepEqual([...new Set([1, 2, 3].map(d => coatOf('daily', new Date(2027, 0, d))))].sort(), [...COATS].sort()); assert.equal(coatOf('daily', new Date(2027, 0, 1, 0, 1)), coatOf('daily', new Date(2027, 0, 1, 23, 59)));
});
test('the page has the herd in it, in one piece', () => { const p = page({}); assert.doesNotMatch(p, /\{\{/); assert.ok(p.length < 600_000, String(p.length)); assert.equal(p.match(/<script>/g).length, p.match(/<\/script>/g).length); });

describe('the home with the cows', { concurrency: 2 }, () => {
test('without a film the yard stays; the loop of the hour comes by the clock of the PC, a missing one leaves the yard, and the other yard things go', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = {}, is = () => [document.body.classList.contains('cow'), see($('walker')) && getComputedStyle($('walker')).visibility, see(document.querySelector('#pHome .sky')), see($('fence')), see($('herd'))]; jobs(2, 1); await film(); o.yard = [await film(), ...is(), herdNow().n]; have(lit('ginger')); o.cow = [await film(), ...is(), herdNow().n];
    o.lights = []; for (const [h, m] of [[6, 58], [7, 1], [16, 28], [16, 31], [19, 28], [19, 31], [0, 0]]) { hour(h, m); await skip(16_000); o.lights.push(await film()); }
    have(['dayginger', 'nightginger']); hour(18); await skip(16_000); o.missing = [await film(), ...is(), herdNow().n]; hour(14); await skip(16_000); o.back = await film(); loops([]); o.gone = [await film(), ...is()]; return o;
  });
  const YARD = [false, 'visible', true, true, false], COWS = [true, 'hidden', false, false, true];
  assert.deepEqual(got, { yard: ['', ...YARD, 0], cow: ['dayginger', ...COWS, 3], lights: ['nightginger', 'dayginger', 'dayginger', 'eveningginger', 'eveningginger', 'nightginger', 'nightginger'], missing: ['', ...YARD, 0], back: 'dayginger', gone: ['', ...YARD] });
  for (const [h, m] of [[6, 58], [7, 1], [16, 28], [16, 31], [19, 28], [19, 31], [0, 0]]) assert.equal(timeOfDay(new Date(2026, 11, 30, h, m)) + 'ginger', got.lights[[6, 7, 16, 16, 19, 19, 0].findIndex((x, i) => x === h && [58, 1, 28, 31, 28, 31, 0][i] === m)]); assert.equal(LIGHTS.length, 3);
});
test('one cow for each session at work, the pile from eight, a sign from thirteen, a bell for each that waits; idle and finished ones are not there, and no name is', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = { herds: [] }; have(lit('ginger')); await film(); for (const n of [[0], [0, 0, 0, 4, 2], [1], [2, 1, 1, 3], [7], [6, 2], [12], [10, 3, 2], [0, 9], [2]]) { jobs(...n); await wait(30); const h = herdNow(); o.herds.push([h.n, h.bells, h.more]); }
    jobs(3); await skip(1000); const three = herdNow().places; jobs(5); await skip(1000); o.stay = herdNow().places.slice(0, 3).join() === three.join(); jobs(7); const seven = herdNow().places; o.row = new Set(seven.map(p => /px, (.*?)px/.exec(p)[1])).size; jobs(12); const y = herdNow().places.map(p => +/px, (.*?)px/.exec(p)[1]); o.pile = new Set(y).size; o.high = Math.min(...y) < 160; await wait(1100);
    const r = [...document.querySelectorAll('#herd i')].map(e => e.getBoundingClientRect()); o.in = r.every(b => b.left > 300 && b.right < 780 && b.bottom < 366); o.text = t('herd'); jobs(1); o.fade = [...document.querySelectorAll('#herd i')].filter(e => e.gone && e.style.opacity === '0').length; await skip(1000); o.left = document.querySelectorAll('#herd i').length; return o;
  });
  assert.deepEqual(got.herds, [[0, 0, ''], [0, 0, ''], [1, 0, ''], [4, 1, ''], [7, 0, ''], [8, 2, ''], [12, 0, ''], [12, 3, 'and 3 more'], [9, 6, ''], [2, 0, '']]); assert.deepEqual({ ...got, herds: 0 }, { herds: 0, stay: true, row: 1, pile: 7, high: true, in: true, text: '', fade: 11, left: 1 });
});
// The fence in the film: its posts end on the grass at 341, the board of the sign begins at 726. What is painted is read from the picture the page wears: under her hooves (solid) comes her shadow (see-through)
test('the lowest row stands on the grass this side of the fence, hooves below the foot of the posts, each on her shadow, nothing of a fence over them; those in the pile have no shadow', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const POSTS = 341, SIGN = 726, o = {}; have(lit('ginger')); await film();
    for (const [name, hour_, coat] of [['day', 14, 'ginger'], ['evening', 18, 'black'], ['night', 22, 'cream']]) { cow({ pick: coat, want: coat, coat }); have(lit(coat)); hour(hour_); await skip(30_000); await film(); await wait(300);
      const url = /url\("(.*?)"\)/.exec(getComputedStyle($('herd')).getPropertyValue('--herd').replace(/url\(([^"].*?)\)/, 'url("$1")'))[1], pic = new Image(); pic.src = url; await pic.decode(); const v = document.createElement('canvas'), x = v.getContext('2d'); v.width = pic.width; v.height = pic.height; x.drawImage(pic, 0, 0); const bad = [];
      for (const n of [1, 2, 3, 7, 8, 12]) { jobs(n - 1, 1); await skip(1000); await wait(20); [...document.querySelectorAll('#herd i')].filter(e => !e.gone).forEach((e, i) => {
        const [cx, cy] = e.style.backgroundPosition.split(' ').map(q => -parseFloat(q)), d = x.getImageData(cx, cy, 168, 92).data, a = (px, py) => d[(py * 168 + px) * 4 + 3], [, left, top] = /translate\((.*?)px, (.*?)px\)/.exec(e.style.transform).map(Number), row = i < (n < 8 ? 7 : 6); let foot = 0, right = 0, soft = 0;
        // from 98 to 120 of a cell are her hind hooves: no beard hangs there
        for (let py = 0; py < 92; py++) for (let px = 0; px < 168; px++) { const k = a(px, py); if (k > 230) { right = Math.max(right, px); if (px >= 98 && px <= 120) foot = Math.max(foot, py); } } for (let px = 60; px < 116; px++) if (a(px, 87) > 40 && a(px, 87) < 230) soft++;
        if (row && (top + foot <= POSTS + 4 || top + foot > POSTS + 14)) bad.push([n, i, 'hooves at', top + foot]); if (row && left + right >= SIGN) bad.push([n, i, 'on the sign', left + right]); if (row !== soft > 30) bad.push([n, i, 'shadow', soft]); }); }
      const h = $('herd').getBoundingClientRect(), over = [...$('herd').parentElement.children].slice([...$('herd').parentElement.children].indexOf($('herd')) + 1).filter(e => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).backgroundImage !== 'none' && b.top < 350 && b.bottom > 300 && b.left < 700 && b.right > 400; }).map(e => e.id); o[name] = [document.body.dataset.light, bad, over, h.height]; } return o;
  });
  assert.deepEqual(got, { day: ['day', [], [], 0], evening: ['evening', [], [], 0], night: ['night', [], [], 0] });
});
test('small life: a cow blinks and a bell rings now and then, and nothing moves under spoken words', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () { const o = {}, look = () => [...document.querySelectorAll('#herd i')].map(e => e.style.backgroundPosition).join(), count = async ms => { let was = look(), n = 0; for (let i = 0; i < ms / 100; i++) { await skip(100); if (look() !== was) { n++; was = look(); } } return n; }; have(lit('ginger')); await film(); jobs(4, 1); o.lives = await count(20_000) > 15; await wait(100); o.dressed = getComputedStyle(document.querySelector('#herd i')).backgroundImage.startsWith('url("blob:'); say('', 'Words.', 30); await skip(2000); o.still = await count(9000); return o; });
  assert.deepEqual(got, { lives: true, dressed: true, still: 0 });
});
test('the words stay and keep to their places: on the sign, over the grass, and no two on each other', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = { bad: [] }, box = i => (typeof i === 'string' ? $(i) : i).getBoundingClientRect(), hit = (a, b) => a.width && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; have(lit('ginger')); await film(); jobs(9, 7); await skip(1000);
    for (const v of [{}, { nextMeeting: '12:30 PM', hoursLeft: '112.5', openTasks: '138', waiting: '12' }, { nextMeeting: 'none left', waiting: '0', hoursLeft: '0' }, { usage: '' }]) { numbers({ ...GOOD, ...v }); const h = box('hrs'), l = ['mt', 'mh', 'moon', 'use', 'three', 'bub', 'sign', 'more', 'day', 'stamp', 'cog'], ink = document.createRange(); if ($('hrs').scrollWidth > $('hrs').clientWidth || h.left < 734 || h.right > 930) o.bad.push(['sign', v]);
      ink.selectNodeContents($('day')); if (hit(ink.getBoundingClientRect(), box('stamp')) || hit(box('bub'), box('stamp')) || hit(box('bub'), box('sign')) || hit(box('bub'), ink.getBoundingClientRect()) || box('bub').top < 341 || box('bub').bottom > 408 || hit(box('more'), box('three')) || hit(box('more'), box('sign'))) o.bad.push(['on each other', v]); for (const i of l) { const b = box(i); if (b.width && (b.left < 0 || b.right > 960 || b.bottom > 455)) o.bad.push([i, v]); } }
    numbers(GOOD); o.words = [t('mt'), t('mh'), t('hrs'), t('day'), t('bub'), t('stamp')]; await press('#bub'); await wait(400); o.leads = polled().page; home(); await wait(400); films([{ name: 'tickle', rank: 1, seconds: 4 }]); await skip(500); const r = [58, 300]; touch('pointerdown', ...r); touch('pointerup', ...r); await wait(50); o.her = document.querySelector('.act')?.dataset.act; return o;
  });
  assert.deepEqual(got, { bad: [], words: ['3:30', 'PM', '12.5 h left', 'Sprint day 6 of 8', '3 wait for you', 'Updated 2:00 PM. Your day from 8:00 AM.'], leads: 'sessions', her: 'tickle' });
});
test('without hours the sign says how many sessions work, with them it says the hours, and in the yard it is not there', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = [], none = { ...GOOD, hoursLeft: '' }, is = () => o.push(see($('sign')) ? t('hrs') : ''); numbers(none); jobs(2, 1); await film(); is(); have(lit('ginger')); await film(); is();
    jobs(12, 3); is(); jobs(0, 2); is(); numbers(none); is(); numbers(GOOD); is(); numbers(none); loops([]); await film(); is(); return o;
  });
  assert.deepEqual(got, ['', '2 at work', '12 at work', 'All quiet', 'All quiet', '12.5 h left', '']);
});
test('a play comes every few minutes while the page rests, each in its turn, begins at a seam, and the loop is back after it; none after a finger, none in another light', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = {}, P = ['scratch', 'fringe', 'shoulder', 'bird']; have([...lit('ginger'), ...P.map(p => `${p}dayginger`), 'birdnightginger']); const now = () => /\/(\w+)\.mp4/.exec(document.querySelector('#pHome video.on')?.dataset.src || '/yard.mp4')[1];
    // a pretend film never moves on by itself: this clock does
    const D = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'), at0 = new WeakMap(); Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { get() { return this.paused ? 0 : Math.min(12, (performance.now() - (at0.get(this) || 0)) / 1000); }, set(x) { at0.set(this, performance.now()); D.set.call(this, x); } }); const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (this.paused) at0.set(this, performance.now()); return play.call(this); };
    // pos: how far the film on the screen was a second before; a change in the middle of one is a cut
    let was = '', pos = 0, cut = 0; const go = async ms => { const list = []; for (let i = 0; i < ms / 1000; i++) { await skip(1000); const n = now(); if (n !== was) { if (was && was !== 'yard' && pos < 9.5) cut++; list.push([n, performance.now()]); was = n; } pos = document.querySelector('#pHome video.on')?.currentTime || 0; } return list; };
    await go(3000); Math.random = () => .4; const l = await go(19 * 60_000), p = l.filter(x => x[0] !== 'dayginger'); o.first = new Set(p.slice(0, 4).map(x => x[0])).size; o.many = p.length >= 4 && p.length <= 6; o.gaps = p.slice(1).every((x, i) => x[1] - p[i][1] > 170_000 && x[1] - p[i][1] < 390_000); o.twice = p.slice(1).some((x, i) => x[0] === p[i][0]); o.back = l.every((x, i) => i % 2 === (l[0][0] === 'dayginger' ? 0 : 1) ? x[0] === 'dayginger' : x[0] !== 'dayginger'); o.cut = cut;
    touch('pointerdown', 300, 300); touch('pointerup', 300, 300); await go(25_000);          // one that was picked before the finger came may still play
    let none = 0; for (let i = 0; i < 6; i++) { touch('pointerdown', 300, 300); touch('pointerup', 300, 300); none += (await go(40_000)).filter(x => x[0] !== 'dayginger').length; } o.finger = none; return o;
  });
  assert.deepEqual(got, { first: 4, many: true, gaps: true, twice: false, back: true, cut: 0, finger: 0 });
});
test('the colour, under the cog: none in the yard, else four choices, one tap goes out, the PC changes the home, and without an answer the wish goes', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = {}, on = () => all('.tile.on').join(), W = { pick: 'ginger', want: 'ginger', coat: 'ginger' }; cow(W); await press('#cog'); await skip(500); o.yard = all('.tile').length; await press('#setX'); have(lit('ginger')); await film(); taps(); await press('#cog'); await skip(500); o.tiles = all('.tile'); o.on = [on()]; const r = [...document.querySelectorAll('.tile')].map(e => e.getBoundingClientRect()); o.size = r.every(b => b.height >= 72 && b.width >= 72 && b.bottom <= 455 && b.right <= 960);
    await press('.tile', 'Black'); o.tap = [taps(), on()]; await press('.tile', 'Black'); o.once = taps(); await skip(12_100); o.late = on(); await press('.tile', 'Black'); taps(); cow({ pick: 'black', want: 'black', coat: 'black' }); have(lit('black')); await skip(13_000); o.black = [on()]; await press('#rWho'); o.drop = all('.tile').length; await press('#setX'); o.black.push(await film());
    cow({ pick: 'cream', want: 'cream', coat: 'ginger' }); have(lit('ginger')); await press('#cog'); await skip(500); o.waits = [on()]; await press('#setX'); o.waits.push(await film()); return o;
  });
  assert.deepEqual(got, { yard: 0, tiles: ['Ginger', 'Black', 'Cream', 'A new one every day'], on: ['Ginger'], size: true, tap: [[{ do: 'cow', n: 'black' }], 'Black'], once: [], late: 'Ginger', black: ['Black', 'dayblack'], drop: 0, waits: ['Cream, not here yet', 'dayginger'] });
});
test('Play everything: the home by day, evening and night, each play once, then her films, and the loop of the hour again', { skip, timeout: 240_000 }, async () => {
  const got = await inside(async function () {
    const o = { seen: [] }, L = ['day', 'evening', 'night']; have([...lit('ginger'), ...L.flatMap(l => ['scratch', 'bird'].map(p => `${p}${l}ginger`)), 'fringenightginger']); films([{ name: 'flick', mood: 'day', seconds: 2 }]); jobs(2); await film(); o.list = playAll.of.list().map(s => s.film); playAll.start();
    for (let i = 0; i < 900 && playAll.on(); i++) { const v = document.querySelector('.act video') || document.querySelector('#pHome video.on'), n = v && !v.paused ? /(\w+)\.mp4/.exec(v.getAttribute('src'))[1] : ''; if (n && playAll.at()[0] < 9 && o.seen.at(-1) !== n) o.seen.push(n); if (n === 'nightginger') o.light = document.body.dataset.light; await skip(300); } await skip(1000); o.after = [await film(), playAll.on(), document.body.dataset.light]; return o;
  });
  const home = ['dayginger', 'eveningginger', 'nightginger', 'scratchdayginger', 'birdeveningginger', 'fringenightginger', 'flick']; assert.deepEqual(got, { list: [...home, 'listening', 'thinking', 'speaking', 'needsyou', 'agents'], seen: home, light: 'night', after: ['dayginger', false, 'day'] });
});
test('real films: from the loop into a play and back there is always a picture, and at most two players', { skip: skip || !encode(join(ROOT, 'probe.mp4'), 'color=c=red:s=96x46:r=30:d=1') && 'no ffmpeg here', timeout: 240_000 }, async () => {
  const dir = join(ROOT, 'real'); mkdirSync(join(dir, 'cow'), { recursive: true }); for (const [n, c] of [['dayginger', 'green'], ['scratchdayginger', 'blue'], ['eveningginger', 'red'], ['nightginger', 'black']]) encode(join(dir, `cow/${n}.mp4`), `color=c=${c}:s=960x454:r=30:d=2`);
  const got = await inside(async function () {
    const o = { empty: 0, white: 0, seen: [] }, now = () => document.querySelector('#pHome video.on'); have(['dayginger', 'scratchdayginger', 'eveningginger', 'nightginger']); for (let i = 0; i < 60 && !now(); i++) await wait(50); const turn = LOOK.turn; let k = 0; LOOK.turn = () => ++k % 2 ? 'scratchdayginger' : 'dayginger';
    for (let i = 0; i < 400; i++) { const v = now(); if (!v) o.empty++; else { if (v.readyState < 2) o.white++; const n = /(\w+)\.mp4/.exec(v.dataset.src)[1]; if (o.seen.at(-1) !== n) o.seen.push(n); } await wait(20); } LOOK.turn = turn; o.players = document.querySelectorAll('video').length; o.turned = o.seen.length >= 3 && o.seen.includes('scratchdayginger'); delete o.seen; return o;
  }, { real: true, dir });
  assert.deepEqual(got, { empty: 0, white: 0, players: 2, turned: true });
});
});
