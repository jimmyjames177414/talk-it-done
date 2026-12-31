// What the tests of the pages share: one of them in a real Chrome, with a clock that can be moved on, a finger, and made-up sessions, videos and films
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inChrome } from './chrome.mjs';
import { page } from '../service/src/screen.mjs';

export const GOOD = { sprintDay: '6 of 8', hoursLeft: '12.5', openTasks: '3', myPrs: '4', reviews: '2', nextMeeting: '3:30 PM', waiting: '3', usage: '41%', from: '8:00 AM', at: '2:00 PM', offset: 180 };           // a PC three hours ahead of UTC

// Before the page: a clock that starts at two in the afternoon there and can be moved on, and a list of what went wrong
function CLOCK() {
  window.wrong = []; addEventListener('error', e => wrong.push(String(e.message))); addEventListener('unhandledrejection', e => wrong.push(String(e.reason)));
  const start = Date.UTC(2026, 11, 30, 11, 0, 5), perf = performance.now.bind(performance), every = setInterval.bind(window), real = setTimeout.bind(window); let on = 0, id = 1; const L = new Map(), D = Date, now = () => start + perf() + on;
  window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }; performance.now = () => perf() + on;
  window.setTimeout = (f, ms = 0) => { L.set(++id, { f, at: performance.now() + ms }); return id; }; window.setInterval = (f, ms) => { L.set(++id, { f, at: performance.now() + ms, ms }); return id; }; window.clearTimeout = window.clearInterval = i => L.delete(i);
  const due = () => { for (const [i, t] of [...L].sort((a, b) => a[1].at - b[1].at)) if (t.at <= performance.now() && L.has(i)) { if (t.ms) t.at = performance.now() + t.ms; else L.delete(i); t.f(); } }; every(due, 5);
  window.wait = ms => new Promise(r => real(r, ms)); window.skip = async ms => { const end = performance.now() + ms; for (;;) { const next = Math.min(end, ...[...L.values()].map(t => t.at)); on += Math.max(0, next - performance.now()) + .01; due(); await Promise.resolve(); if (performance.now() >= end) return wait(30); } };
}
// A finger, made-up sessions, videos and requests; and films that only say what they were told, unless real ones are wanted
function HAND(GOOD, real) {
  window.GOOD = GOOD; window.$ = i => document.getElementById(i); window.t = i => $(i).textContent; window.see = e => !!e && e.getClientRects().length > 0; window.all = q => [...document.querySelectorAll(q)].filter(see).map(e => e.textContent); window.pick = (q, w) => [...document.querySelectorAll(q)].find(e => see(e) && (!w || e.textContent.includes(w)));
  window.polled = () => JSON.parse(poll()); window.at = () => polled().page; window.taps = () => polled().taps.map(({ age, ...x }) => x);
  // where the finger is counts, not which element is meant: what lies over it gets the touch
  window.touch = (kind, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(kind, { bubbles: true, isPrimary: true, pointerId: 1, clientX: x, clientY: y }));
  window.press = async (q, w, ms = 0) => { await skip(450); const e = typeof q === 'string' ? pick(q, w) : q; if (!e) throw new Error(`nothing to press: ${q} ${w || ''}`); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; touch('pointerdown', x, y); if (ms) await skip(ms); touch('pointerup', x, y); await wait(20); };
  window.swipe = async by => { await skip(450); touch('pointerdown', 480, 200); touch('pointermove', 480 + by / 2, 205); touch('pointermove', 480 + by, 205); touch('pointerup', 480 + by, 205); await wait(400); };
  // the loop that is seen behind home, and does it move
  window.loop = async (ms = 600) => { await skip(ms); const v = document.querySelector('#pHome video.on'); return v ? `${/\/(\w+)\.mp4/.exec(v.dataset.src)[1]}${v.paused ? '' : ' moves'}` : ''; };
  window.job = (id, o) => ({ id, name: `job ${id}`, state: 'idle', doing: 'does', since: Date.now() - 12 * 60_000, asked: 'asked', said: 'said', model: 'opus 5.6', effort: 'medium', used: 14, repo: 'website', branch: 'main', account: 'home', chosen: false, yours: false, held: '', tell: false, ask: null, can: ['choose', 'read', 'go'], ...o });
  window.board = (list, o) => ({ voice: true, note: null, closed: null, sessions: list, ...o }); window.film = (id, o) => ({ id, name: `film ${id}`, part: '', day: '2026-12-30', time: '5:15 AM', seconds: 186, ...o });
  window.turn = (n, state, o) => ({ n, you: `question ${n}`, word: `w${n}`, state, text: '', check: null, at: Date.now(), ...o }); window.sign = () => see($('bub')) && t('bub'); window.words = () => [t('tAsk'), t('tAns')];
  if (real) return; const P = HTMLMediaElement.prototype, S = new WeakMap(), of = v => S.get(v) || S.set(v, { paused: true, t: 0 }).get(v);
  Object.defineProperty(P, 'duration', { get: () => 12 }); Object.defineProperty(P, 'paused', { get() { return of(this).paused; } }); Object.defineProperty(P, 'currentTime', { get() { return of(this).t; }, set(x) { of(this).t = x; } }); Object.defineProperty(P, 'src', { set(x) { of(this).src = x; } }); P.getAttribute = function (n) { return n === 'src' ? of(this).src : Element.prototype.getAttribute.call(this, n); };
  P.play = function () { of(this).paused = false; this.onplay?.(); if (!window.stuck?.(this)) setTimeout(() => { const f = of(this).f; of(this).f = null; f?.(); }, 5); return Promise.resolve(); }; P.pause = function () { of(this).paused = true; this.onpause?.(); }; P.load = () => {}; HTMLVideoElement.prototype.requestVideoFrameCallback = function (f) { of(this).f = f; };
}
// steps run in the page of that assistant, and what they return comes back. dir: where the page lies, and its films, when real ones are wanted
export function insideOf(who, root) {
  let pages = 0;
  return async (steps, { flags = [], real = false, dir = root } = {}) => {
    const n = ++pages, file = join(dir, `p${n}.html`); writeFileSync(file, page(GOOD, true, who).replace('<script>', () => `<script>(${CLOCK})()</script><script>`).replace(/<\/body>(?![^]*<\/body>)/, () => `<script>(${HAND})(${JSON.stringify(GOOD)},${real});window.READY=1</script></body>`));
    const { out, wrong } = await inChrome(file, join(root, `u${n}`), 'window.READY===1', `async()=>{const out=await(${steps})();return{out,wrong}}`, ['--window-size=960,640', ...flags]); assert.deepEqual(wrong, []); return out;
  };
}
