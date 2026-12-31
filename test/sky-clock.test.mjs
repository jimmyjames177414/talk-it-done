// The time in the sky of Just Rachel's home, drawn by hand, and the next meeting under it (show/clock.js), in a real Chrome. Skipped where there is none
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';
import { insideOf } from './hand.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-sky-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const run = insideOf('rachel', ROOT);
// to: the PC's clock stands at that time, five seconds in, without an animation. pics: what is drawn in each place. over: the next minute has begun, seen(ms) is what moved since. now: the time as text
const TOOLS = `window.to=async(h,m,v)=>{let on=0;const d=new Date(Date.now()+180*60000);on=(h*60+m)-(d.getUTCHours()*60+d.getUTCMinutes());numbers({...GOOD,...v,offset:180+on});await wait(60)};window.pics=()=>[...document.querySelectorAll('#now canvas')].map(c=>c.toDataURL());
window.now1=()=>$('now').dataset.time;window.over=()=>skip(60020-Date.now()%60000);window.tools=()=>[$('pencil').className,$('bluebird').className].join('|');window.ends=async()=>{for(let i=0;i<40&&tools()!=='|';i++)await skip(400)};window.meet=()=>t('mt')+(t('mh')?' '+t('mh'):'');`;
const inside = (steps, o) => run(`async function(){${TOOLS}return(${steps})()}`, o);
/* global $, t, wait, skip, to, pics, now1, over, tools, ends, meet, loops, sessions, board, job, HERD, numbers, mood, say, home, touch, openPage, at, polled, press, GOOD, films */

describe('the time in the sky', { concurrency: 2 }, () => {
test('right to the minute at every edge, twelve hours, and what is drawn is what would stand there without the animation', { skip, timeout: 80_000 }, async () => {
  const got = await inside(async function () {
    const o = { late: [], same: [] }; await skip(1000); o.first = now1();
    for (const [h, m, h2, m2] of [[9, 59, 10, 0], [12, 59, 13, 0], [11, 59, 12, 0], [23, 59, 0, 0], [0, 59, 1, 0], [10, 59, 11, 0], [14, 8, 14, 9], [14, 9, 14, 10]]) { await to(h, m); const a = now1(); await over(); const moves = tools(), b = now1(); await ends(); const drawn = pics(); await to(5, 55); await to(h2, m2); o.late.push([a, b, moves]); o.same.push(pics().join() === drawn.join()); }
    // its own timer, not the look of every 15 seconds: right a moment after the minute, wherever the 15 seconds stand
    o.exact = []; for (let i = 0; i < 4; i++) { await to(16, 20); await skip(3700); await skip(59_990 - Date.now() % 60000); const a = now1(); await skip(60); o.exact.push(`${a} ${now1()}`); } return o;
  });
  const P = 'on rub|', B = '|on'; assert.deepEqual(got.late.map(x => x.slice(0, 2)), [['9:59 AM', '10:00 AM'], ['12:59 PM', '1:00 PM'], ['11:59 AM', '12:00 PM'], ['11:59 PM', '12:00 AM'], ['12:59 AM', '1:00 AM'], ['10:59 AM', '11:00 AM'], ['2:08 PM', '2:09 PM'], ['2:09 PM', '2:10 PM']]);
  assert.deepEqual(got.late.map(x => x[2]), [B, B, B, B, B, B, P, P], 'the bird on the hour, the pencil on every other minute'); assert.deepEqual([got.first, got.same, got.exact], ['2:00 PM', Array(8).fill(true), Array(4).fill('4:20 PM 4:21 PM')]);
});
test('only the digit that changes is touched; an hour with a digit less or more moves the others; between two minutes nothing runs', { skip, timeout: 80_000 }, async () => {
  const got = await inside(async function () {
    const o = {}, diff = (a, b) => a.map((x, i) => x === b[i] ? '' : i).filter(x => x !== '').join(), change = async (h, m) => { await to(h, m); const a = pics(), hit = new Set(); await over(); for (let i = 0; i < 40 && tools() !== '|'; i++) { diff(a, pics()).split(',').forEach(x => x && hit.add(x)); await skip(90); } await ends(); return [[...hit].sort().join(), diff(a, pics())]; };
    o.one = await change(14, 8); o.two = await change(14, 9); o.eleven = await change(10, 59); o.noon = await change(11, 59); o.ten = await change(9, 59);
    const x = () => [...document.querySelectorAll('#now canvas')].map(c => new DOMMatrix(c.style.transform).e); await to(9, 58); const nine = x(); await to(10, 5); const ten = x(); o.shift = new Set(ten.map((v, i) => Math.round(v - nine[i])).slice(1)).size; o.right = x()[5] + 28 + 100 < 520;
    let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => { n++; return raf(f); }; await to(14, 20); await skip(20_000); o.idle = [n, getComputedStyle($('bluebird').querySelector('.wing')).animationName, document.getAnimations().filter(a => a.effect.target.closest('#now')).length]; await over(); await wait(100); o.busy = n > 0; return o;
  });
  assert.deepEqual(got, { one: ['4', '4'], two: ['3,4', '3,4'], eleven: ['1,3,4', '1,3,4'], noon: ['1,3,4,5', '1,3,4,5'], ten: ['0,1,3,4', '0,1,3,4'], shift: 1, right: true, idle: [0, 'none', 0], busy: true });
});
test('no animation while she listens or speaks, under words, on another page, in a film, in the settings, or while the page is hidden; what runs stops at once, and the time is right after it', { skip, timeout: 80_000 }, async () => {
  const got = await inside(async function () {
    const o = {}; let hidden = false; Object.defineProperty(document, 'hidden', { get: () => hidden }); const hide = x => { hidden = x; document.dispatchEvent(new Event('visibilitychange')); };
    const WAYS = { listening: [() => mood('listening'), () => mood('resting')], speaking: [() => mood('speaking'), () => mood('resting')], words: [() => say('', 'Words.', 300), () => home()], sessions: [() => openPage('sessions'), () => home()], settings: [() => press('#cog'), () => press('#setX')], hidden: [() => hide(true), () => hide(false)], film: [() => document.body.appendChild(Object.assign(document.createElement('div'), { className: 'act' })), () => document.querySelector('.act').remove()] };
    await to(17, 30); const right = pics(); await to(17, 30);
    for (const [n, [on, off]] of Object.entries(WAYS)) { await to(17, 29); await on(); await skip(500); const was = tools(); await over(); const a = [was, tools(), now1(), pics().join() === right.join()]; await off(); await skip(700); o[n] = [...a, now1(), tools()].join(' '); home(); await skip(500);
      await to(17, 29); await over(); await skip(300); await wait(40); const runs = tools() !== '|'; await on(); await wait(80); o[`${n} in between`] = [runs, tools(), pics().join() === right.join()].join(' '); await off(); home(); await skip(500); }
    // a night away, and one minute by which the page was hidden
    await to(22, 10); hide(true); await skip(9 * 3600_000 + 60_000); hide(false); await wait(30); const d = new Date(Date.now() + 180 * 60_000); o.night = now1() === '7:11 AM'; await to(5, 55);
    // the bird of a small play is on the screen: the pencil does the hour, with a digit more
    const v = Object.assign(document.createElement('video'), { className: 'on' }); v.dataset.src = 'cow/birddayginger.mp4'; $('pHome').prepend(v); await to(9, 59); await over(); await wait(40); o.bird = tools(); await ends(); const p = pics(); v.remove(); await to(5, 55); await to(10, 0); o.bird += ` ${pics().join() === p.join()}`; return o;
  });
  assert.equal(got.bird, 'on rub| true');
  for (const w of ['listening', 'speaking', 'words', 'sessions', 'settings', 'hidden', 'film']) { assert.equal(got[w], '| | 5:30 PM true 5:30 PM |', w); assert.equal(got[`${w} in between`], 'true | true', w); } assert.equal(got.night, true);
});
test('asked for less motion there is none', { skip, timeout: 80_000 }, async () => {
  assert.deepEqual(await inside(async function () { await to(9, 59); await over(); return [tools(), now1()]; }, { flags: ['--force-prefers-reduced-motion'] }), ['|', '10:00 AM']);
});
test('the next meeting: a time, near, now, none left, not known; old numbers count nothing down', { skip, timeout: 80_000 }, async () => {
  const got = await inside(async function () {
    const o = [], see1 = () => o.push(meet() + ($('meet').classList.contains('near') ? '*' : '')); for (const [h, m, nextMeeting] of [[14, 0, '3:30 PM'], [15, 19, '3:30 PM'], [15, 20, '3:30 PM'], [15, 29, '3:30 PM'], [15, 30, '3:30 PM'], [15, 34, '3:30 PM'], [15, 35, '3:30 PM'], [3, 25, '3:30 PM'], [11, 55, '12:01 PM'], [0, 1, '12:05 AM'], [17, 0, 'none left'], [17, 0, '?'], [17, 0, '<img src=x>']]) { await to(h, m, { nextMeeting }); see1(); }
    await to(15, 24, { nextMeeting: '3:30 PM' }); see1(); await over(); see1(); await skip(60_000); see1(); await to(14, 5, { nextMeeting: '3:30 PM' }); await skip(80 * 60_000); see1(); o.push(document.querySelectorAll('#meet img').length); return o;
  });
  assert.deepEqual(got, ['3:30 PM', '3:30 PM', 'in 10 min*', 'in 1 min*', 'now*', 'now*', '3:30 PM', '3:30 PM', 'in 6 min*', 'in 4 min*', 'None left', '', '', 'in 6 min*', 'in 5 min*', 'in 4 min*', '3:30 PM', 0]);
});
test('the longest words are clear of each other, of the pile of twelve, of her and of the sign, in the pasture and in the yard; a tap up there does what it did', { skip, timeout: 80_000 }, async () => {
  const got = await inside(async function () {
    const o = { bad: [], high: [] }, box = e => { const r = (typeof e === 'string' ? $(e) : e).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, n: r.width }; }, hit = (a, b) => a.n && b.n && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    // what is drawn of the time, in the page: the first and last painted dot of all places
    const ink = () => { const o = { l: 999, r: 0, t: 999, b: 0, n: 1 }; for (const c of document.querySelectorAll('#now canvas')) { const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, r = c.getBoundingClientRect(), k = r.width / c.width; for (let i = 3; i < p.length; i += 4) if (p[i] > 40) { const x = (i >> 2) % c.width * k + r.left, y = Math.floor((i >> 2) / c.width) * k + r.top; o.l = Math.min(o.l, x); o.r = Math.max(o.r, x); o.t = Math.min(o.t, y); o.b = Math.max(o.b, y); } } return o; };
    // a cow's box holds a lot of air: every painted dot of her, from the picture itself (the fifth row is the second once more, herd.js), turned and set down as the page does it
    let pic; const cell = {}, cows = () => [...document.querySelectorAll('#herd i')].map(e => { const p = e.style.backgroundPosition, [cx, cy] = p.split(' ').map(x => -parseFloat(x)); if (!cell[p]) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 168; c.height = 92; g.drawImage(pic, -cx, -(cy === 368 ? 92 : cy)); const d = g.getImageData(0, 0, 168, 92).data; cell[p] = []; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) cell[p].push({ x: (i >> 2) % 168 - 84, y: Math.floor((i >> 2) / 168) - 84 }); }
      const m = new DOMMatrix(getComputedStyle(e).transform); return cell[p].map(q => { const k = m.transformPoint(q); return [k.x + 84, k.y + 84]; }); }), under = (r, dots) => dots.some(([x, y]) => x > r.l && x < r.r && y > r.t && y < r.b);
    for (const yard of [false, true]) { loops(yard ? [] : ['day', 'evening', 'night'].map(l => ({ name: `${l}ginger`, size: 7 }))); await skip(1500); sessions(board(Array.from({ length: 15 }, (_, i) => job(`j${i}`, { state: 'working' })))); await skip(1000); await wait(1000); if (!yard) { pic = new Image(); pic.src = HERD.ginger; await pic.decode(); o.cows = cows().length; o.top = cows().some(c => c.some(d => d[1] < 209)); }
      for (const [h, m, v] of [[12, 59, { nextMeeting: '12:30 PM' }], [10, 48, { nextMeeting: 'none left' }], [12, 48, { nextMeeting: '12:58 PM' }], [20, 8, { nextMeeting: '10:00 AM' }]]) for (const sprintDay of ['1 of 10', '10 of 10']) { await to(h, m, { hoursLeft: '112.5', waiting: '12', openTasks: '138', usage: '100%', sprintDay, ...v }); const T = ink(), M = box('meet'), rest = ['moon', 'use', 'three', 'bub', 'sign', 'more', 'day', 'stamp', 'cog'], herd = cows(), w = `${yard ? 'yard' : 'cows'} ${h}:${m} ${sprintDay}`;
        for (const [n, a] of [['time', T], ['meeting', M]]) { for (const e of rest) if (hit(a, box(e))) o.bad.push(`${w}: ${n} on ${e}`); if (herd.some(c => under(a, c))) o.bad.push(`${w}: ${n} on a cow`); if (a.l < 0 || a.t < 0) o.bad.push(`${w}: ${n} out`); if (a.b > 204) o.bad.push(`${w}: ${n} on her`); } if (hit(T, M)) o.bad.push(`${w}: time on meeting`); if (!yard && T.r > 524) o.bad.push(`${w}: on the moon of the night film`); o.high.push(T.b - T.t); } }
    o.high = Math.min(...o.high) > 120; o.small = Math.min(...['#mt', '#mh', '#meet .lab'].map(q => parseFloat(getComputedStyle(document.querySelector(q)).fontSize)));
    // before: a small push that shows there is more beside it, and home again. Nothing goes to the PC
    polled(); o.taps = []; for (const [x, y] of [[200, 70], [260, 172]]) { await skip(500); touch('pointerdown', x, y); touch('pointerup', x, y); await wait(30); const pushed = document.querySelector('#track').style.transform; await skip(1000); o.taps.push([pushed, at(), polled().taps.length]); } return o;
  });
  assert.deepEqual(got, { bad: [], high: true, cows: 12, top: true, small: 28, taps: [['translate3d(110px, 0px, 0px)', 'home', 0], ['translate3d(110px, 0px, 0px)', 'home', 0]] });
});
});
