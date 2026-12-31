// The ten hidden ways to play with Line Rachel: first the engine alone with a fixed clock, then the page with a finger. Skipped where there is no Chrome
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome, inChrome } from './chrome.mjs';
import { cut, slim } from '../service/src/line-page.mjs';
import { page as whole } from '../service/src/screen.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-lp-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
let n = 0;
/* global line, go, off, fresh, drag, way, ring, heart, star, PLAYS, W, wait, until, touch, move, tap, slide, home, hers, at, still, busy, info, sent, sounds, voice, wrong, nose, numbers, sessions, mood, confirm, scene, poll, openPage */

// ---- the engine
function TOOLS() {
  window.W = 960; window.go = s => { for (let i = 0; i < s * 30; i++) line.step(1 / 30); };
  // at rest, with nothing that moves by itself; the line as it stands
  window.fresh = () => { line('rest', { working: 2, waits: 1, time: '7:14' }); line.set({ nextBlink: 1e9, nextGlance: 1e9, nextTime: 1e9 }); go(4.5); return line.pts(); };
  window.off = (a, b) => a.length !== b.length ? 999 : Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
  // the finger on a way f(0..1), so many seconds, sixty times a second. Still down at the end
  window.way = (s, f) => { for (let i = 1; i <= s * 60; i++) { line.play.move(...f(i / (s * 60))); line.step(1 / 60); } };
  window.drag = (s, a, b) => { const k = line.play.down(...a); line.step(1 / 60); way(s, u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); return k; };
  const { sin, cos, PI } = Math; window.ring = (x, y, r) => u => [x + r * sin(u * 2 * PI), y - r * cos(u * 2 * PI)];
  window.heart = (x, y, s) => u => { const a = u * 2 * PI, k = s / 16; return [x + k * 16 * sin(a) ** 3, y - k * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a))]; };
  window.star = (x, y, r) => u => { const q = u * 10, i = Math.floor(q) % 10, f = q - Math.floor(q), p = j => { const a = j / 5 * PI, k = j % 2 ? r * .42 : r; return [x + k * sin(a), y - k * cos(a)]; }, a = p(i), b = p((i + 1) % 10); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const tap = (x, y) => { line.play.down(x, y); go(.08); return line.play.up(x, y); }, draw = f => { line.play.down(...f(0)); way(1.3, f); return line.play.up(...f(1)); };
  // each play up to where it goes on by itself, and what must be seen then
  window.PLAYS = {
    pull() { drag(.5, [560, 400], [640, 190]); const near = Math.min(...line.pts().map(p => Math.hypot(p[0] - 640, p[1] - 190))); line.play.up(640, 190); return near < 6; },
    hair() { drag(.6, [408, 190], [560, 240]); const near = Math.min(...line.pts().map(p => Math.hypot(p[0] - 560, p[1] - 240))); line.play.up(560, 240); return near < 6; },
    pluck() { drag(.12, [408, 190], [60, 40]); const rings = line.play.info().rings; line.play.up(60, 40); return rings >= 2; },
    eyes() { const iris = () => { const p = line.pts(), k = line.lids, m = [...k.keys()].filter(i => k[i] === -1); return [m.filter(i => i < 700), m.filter(i => i > 700)].map(l => l.reduce((a, i) => a + p[i][0], 0) / l.length); }, a = iris(), x = line.play.nose(); line.play.down(...x); go(.55); const b = iris(); line.play.up(...x); return b[1] - b[0] < a[1] - a[0] - 10; },
    boop() { return tap(...line.play.nose()) && line.play.info().act === 'boop'; },
    stroke() { for (let i = 0; i < 2; i++) { drag(1.1, [380, 100], [392, 290]); if (!i) line.play.up(392, 290); } const a = line.play.info().act; line.play.up(392, 290); return a === 'heart'; },
    unravel() { drag(1.2, [925, 400], [430, 260]); const p = line.pts().filter(q => q[0] > 60 && q[0] < 400), flat = p.every(q => Math.abs(q[1] - (400 - 140 * q[0] / 430)) < 45); line.play.up(430, 260); return flat && line.play.info().act === 'unravel'; },
    balloon() { draw(ring(600, 250, 62)); return line.play.info().act === 'balloon'; },
    sun() { draw(ring(640, 110, 60)); return line.play.info().act === 'sun'; },
    heart() { draw(heart(620, 200, 70)); return line.play.info().act === 'beats'; },
    star() { draw(star(620, 190, 80)); return line.play.info().act === 'blown'; },
    open() { line.play.down(700, 60); way(.6, u => [700 - 60 * u, 60 + 200 * u]); line.play.up(640, 260); return line.play.info().act === null; },
    hand() { tap(620, 180); go(.1); tap(622, 182); if (line.play.info().act !== 'hand') return false; go(1); return line.play.down(580, 190) === 'hand' && (line.play.up(580, 190), true); },
    rope() { line.play.down(640, 400); line.step(1 / 60); way(2.2, u => [640, 400 - 100 * Math.abs(Math.sin(u * Math.PI * 3.5))]); const a = line.play.info().act; line.play.up(640, 400); return a === 'rope'; },
    beagle() { line.play.down(690, 402); go(2.2); const a = line.play.info().act; go(1.5); line.play.up(690, 402); return a === 'beagle'; },
  };
}
async function engine(steps) {
  const file = join(ROOT, `e${++n}.html`); writeFileSync(file, `<!doctype html><canvas id="c"></canvas><script>${slim(cut(readFileSync(new URL('../service/src/show/line.html', import.meta.url), 'utf8')))}</script><script>(${TOOLS})()</script>`);
  return inChrome(file, join(ROOT, `u${n}`), '!!window.PLAYS', steps);
}
describe('playing with Line Rachel', { concurrency: 2 }, () => {
test('each play does what it should, stays one line from edge to edge, ends by itself, and then every point is where it was', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const o = {};
    for (const k in PLAYS) {
      const a = fresh(), bad = []; let most = 0; const step = line.step; line.step = dt => { step(dt); const p = line.pts(); most = Math.max(most, p.length); if (p.some(q => !Number.isFinite(q[0] + q[1] + q[2]))) bad.push('no number'); if (p[0][0] > 0 || p.at(-1)[0] < W) bad.push(`from ${p[0][0]} to ${p.at(-1)[0]}`); for (let i = 1; i < p.length; i++) if (p[i][0] > 0 && p[i][0] < W && Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > 75) bad.push(`torn at ${p[i]}`); };
      const seen = PLAYS[k](); let t = 0; while (line.play.active() && t < 12) { go(.1); t += .1; } go(2); line.step = step; const far = off(a, line.pts());
      o[k] = [seen, t < 9, far < .5 || far, most <= 2400 && line.info().state === 'rest', [...new Set(bad)].slice(0, 3)];
    }
    return o;
  });
  assert.equal(Object.keys(got).length, 15); for (const k in got) assert.deepEqual(got[k], [true, true, true, true, []], k);
});
test('let go, cancelled or an answer in the middle of any play: no leap, at once the other mood, and home again', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const bad = [], leap = (a, b) => a.length === b.length ? Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]))) : 0, moods = ['listen', 'think', 'speak', 'waits', 'done']; let m = 0;
    for (const k in PLAYS) { const after = m % 2 ? .9 : .05;
      fresh(); PLAYS[k](); go(after); const on = line.play.active(), w = moods[m++ % moods.length]; if (!on && after < .5) bad.push(`${k} is over already`);
      line(w, {}); if (line.play.active() || line.info().state !== w) bad.push(`${k} goes on under ${w}`); go(.5); if (line.info().mixing) bad.push(`${k}: still on its way`); if (line.play.down(560, 400) !== null) bad.push(`${k}: a finger plays under ${w}`); line.play.stop(); const a = fresh();
      PLAYS[k](); go(after); line.play.stop(.35); if (line.play.active()) bad.push(`${k} does not stop`); go(2.4); if (leap(a, line.pts()) > .5) bad.push(`${k}: not home`);
    }
    const a = fresh(); for (const [s, p, q] of [['her', [318, 262], [500, 200]], ['ground', [600, 400], [640, 200]], ['end', [930, 400], [500, 300]], ['empty', [700, 60], [660, 260]]]) { const k = drag(.5, p, q); if (k !== s) bad.push(`${s} is ${k}`); line.play.up(...q, true); if (line.play.active()) bad.push(`${s}: not let go`); go(2); const d = off(a, line.pts()); if (d > .5) bad.push(`${s}: ${d} px off`); }
    // below her shoulders the line is pulled and nothing else: her face stays as it is
    { const p = line.pts(); line.play.down(385, 380); line.step(1 / 60); way(.5, u => [385 + 20 * u, 380 - 30 * u]); const q = line.pts(), k = line.lids, m = [...k.keys()].filter(i => k[i] === -1), d = Math.max(...m.map(i => Math.hypot(p[i][0] - q[i][0], p[i][1] - q[i][1]))); if (d > 1.5) bad.push(`her eyes move ${d}`); line.play.up(405, 350); } return bad;
  });
  assert.deepEqual(got, []);
});
test('a swipe over the empty part is none of its business, a round one is', { skip, timeout: 240_000 }, async () => {
  const got = await engine(function () {
    const o = []; for (const [a, b, s] of [[[800, 200], [300, 215], .2], [[800, 250], [480, 190], .5], [[500, 120], [900, 160], .25]]) { fresh(); line.play.down(...a); let mine = false; for (let i = 1; i <= s * 60; i++) { const u = i / (s * 60); mine = line.play.move(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u) || mine; line.step(1 / 60); } line.play.up(...b); o.push(mine); }
    fresh(); line.play.down(600, 190); let when = 1; for (let i = 1; i <= 60; i++) { if (line.play.move(...ring(600, 250, 60)(i / 60))) when = Math.min(when, i / 60); line.step(1 / 60); } return [...o, when < .3];
  });
  assert.deepEqual(got, [false, false, false, true]);
});

// ---- the page
function PAGE() {
  window.wrong = []; addEventListener('error', e => wrong.push(String(e.message))); window.sounds = 0;
  const { oscillator, buffer } = { oscillator: 'createOscillator', buffer: 'createBufferSource' }; for (const k of [oscillator, buffer]) { const was = AudioContext.prototype[k]; AudioContext.prototype[k] = function (...a) { window.sounds++; return was.apply(this, a); }; }
  window.wait = ms => new Promise(r => setTimeout(r, ms)); window.until = async (ok, ms = 5000) => { for (let i = 0; i < ms / 20 && !ok(); i++) await wait(20); return !!ok(); };
  window.touch = (kind, x, y, o) => (document.elementFromPoint(Math.max(0, Math.min(959, x)), Math.max(0, Math.min(453, y))) || document.body).dispatchEvent(new PointerEvent(kind, { bubbles: true, isPrimary: true, pointerId: 1, clientX: x, clientY: y, ...o }));
  window.move = async (ms, f) => { const t0 = performance.now(); for (let u = 0; u < 1;) { u = Math.min(1, (performance.now() - t0) / ms); touch('pointermove', ...f(u)); await wait(12); } };
  window.slide = async (ms, a, b) => { touch('pointerdown', ...a); await move(ms, u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }; window.tap = (x, y) => { touch('pointerdown', x, y); touch('pointerup', x, y); };
  window.sent = []; window.at = () => { const p = JSON.parse(poll()); sent.push(...p.taps); return p.page; }; window.busy = () => line.play.active(); window.info = () => line.play.info(); window.nose = () => line.play.nose();
  window.still = async () => { await until(() => !busy() && line.still() > 0, 6000); await wait(60); };
  window.voice = v => sessions({ voice: v, note: null, closed: null, sessions: [] });
  // on her page, and she is at rest
  window.hers = async () => { if (at() !== 'rachel') { await wait(450); await slide(120, [300, 200], [860, 200]); touch('pointerup', 860, 200); } await until(() => at() === 'rachel' && line.info().state === 'rest' && !line.info().run && !line.info().mixing); await wait(700); line.set({ nextTime: line.info().T + 60, nextBlink: line.info().T + 60, nextGlance: line.info().T + 60 }); await wait(100); };
}
async function page(steps) {
  const file = join(ROOT, `p${++n}.html`); writeFileSync(file, whole({}, false, 'line').replace('<script>', () => `<script>(${PAGE})()</script><script>`).replace('</body>', () => `<script>numbers({sprintDay:'6 of 8',hoursLeft:'12.5',openTasks:'3',myPrs:'4',reviews:'2',nextMeeting:'3:30 PM',waiting:'1',usage:'41%',from:'8:00 AM',at:'2:00 PM',offset:0});voice(true);window.READY=1</script></body>`));
  const { out, bad } = await inChrome(file, join(ROOT, `u${n}`), 'window.READY===1', `async()=>{await wait(600);await hers();const out=await(${steps})();return{out,bad:wrong}}`, ['--window-size=960,640']); assert.deepEqual(bad, []); return out;
}
test('with a finger on the page: pull, boop, flick, five taps, a drawing, high five; it sounds only with Voice on, and nothing goes to the PC', { skip, timeout: 240_000 }, async () => {
  const got = await page(async function () {
    const o = {}, pic = () => line.canvas.style.transform; await slide(300, [560, 400], [640, 200]); o.pull = [info().pull > 150, at()]; const x = pic(); touch('pointerup', 640, 200); await still(); o.rest = [busy(), x === pic(), at()];
    o.sounds = sounds > 0; voice(false); const was = sounds; await slide(120, [408, 190], [60, 40]); touch('pointerup', 60, 40); o.pluck = info().rings >= 1; await still(); o.silent = sounds === was; voice(true);
    tap(...nose()); await wait(100); o.boop = info().act; await until(() => !busy()); await wait(2500); for (let i = 0; i < 4; i++) tap(200, 200); o.four = line.info().state; tap(200, 200); o.five = line.info().state; await until(() => line.info().state === 'rest', 6000); await hers();
    const f = u => [620 + 60 * Math.sin(u * 2 * Math.PI), 250 - 60 * Math.cos(u * 2 * Math.PI)]; touch('pointerdown', ...f(0)); await move(900, f); touch('pointerup', ...f(1)); o.draw = [info().act, at()]; await still();
    tap(620, 180); await wait(120); tap(622, 180); o.hand = info().act; await wait(900); tap(580, 190); await until(() => !busy()); await still(); line('story', { what: 'wave' }); await wait(700); tap(620, 180); await until(() => info().act, 2000); o.waves = info().act; await until(() => !busy(), 9000); at(); o.sent = sent; return o;
  });
  assert.deepEqual(got, { pull: [true, 'rachel'], rest: [false, true, 'rachel'], sounds: true, pluck: true, silent: true, boop: 'boop', four: 'rest', five: 'laugh', draw: ['balloon', 'rachel'], hand: 'hand', waves: 'hand', sent: [] });
});
test('the user can always leave: a swipe turns the page, also in the middle of a play; a word, a question, a page or a scene of the PC wins at once; a second finger, a finger that leaves the glass and a cancelled one let go', { skip, timeout: 240_000 }, async () => {
  const got = await page(async function () {
    const o = {}; await slide(140, [800, 200], [200, 210]); touch('pointerup', 200, 210); o.swipe = at(); await hers(); tap(...nose()); await wait(150); await slide(140, [800, 200], [200, 210]); touch('pointerup', 200, 210); o.inPlay = [at(), busy()]; await hers();
    const pull = () => slide(200, [560, 400], [640, 220]); await pull(); mood('listening'); o.word = [busy(), line.info().state]; touch('pointermove', 660, 100); touch('pointerup', 660, 100); o.still = [line.info().state, at()]; mood('resting'); await wait(3300); await hers();
    await pull(); confirm('Shall I?', 'q1'); o.ask = busy(); touch('pointerup', 640, 220); await wait(100); confirm(null); await wait(500); await hers(); await pull(); scene('king'); touch('pointerup', 640, 220); await until(() => line.info().state !== 'rest', 3000); o.scene = [busy(), line.info().state]; home(); await wait(600); await hers();
    await pull(); touch('pointerdown', 300, 100, { isPrimary: false, pointerId: 2 }); o.second = [busy(), at()]; touch('pointermove', 300, 220); touch('pointerup', 300, 220); await still(); o.stays = at(); await hers(); await pull(); touch('pointermove', 640, -5); o.out = busy(); touch('pointerup', 640, -5); await still(); await pull(); touch('pointercancel', 640, 220); o.cancel = busy(); await still(); await pull(); openPage('today'); o.page = busy(); touch('pointerup', 640, 220); await wait(500); o.there = at(); o.sent = sent.filter(t => t.do !== 'look'); return o;
  });
  assert.deepEqual(got, { swipe: 'home', inPlay: ['home', false], word: [false, 'listen'], still: ['listen', 'rachel'], ask: false, scene: [false, 'done'], second: [false, 'rachel'], stays: 'rachel', out: false, cancel: false, page: false, there: 'videos', sent: [] });
});
test('at rest it still draws nothing, in a play at most thirty pictures a second, sixty under their finger', { skip, timeout: 240_000 }, async () => {
  const got = await page(async function () {
    const o = {}, c = CanvasRenderingContext2D.prototype, was = c.clearRect; let n = 0; c.clearRect = function (...a) { n++; return was.apply(this, a); }; const rate = async ms => { n = 0; const t = performance.now(); await wait(ms); return n / (performance.now() - t) * 1000; };
    await still(); await wait(7000); o.rest = await rate(1500); touch('pointerdown', 690, 402); await wait(2300); touch('pointerup', 690, 402); o.act = info().act; o.play = await rate(1500); await until(() => !busy()); await still(); n = 0; const t = performance.now(); await slide(900, [560, 400], [640, 150]); o.finger = n / (performance.now() - t) * 1000; touch('pointerup', 640, 150); await until(() => !busy()); await wait(4500); o.after = await rate(1500); return o;
  });
  assert.equal(got.act, 'beagle'); assert.ok(got.rest <= 1 && got.after <= 1, `at rest ${got.rest}, afterwards ${got.after}`); assert.ok(got.play >= 12 && got.play <= 32, `in a play ${got.play}`); assert.ok(got.finger >= 15 && got.finger <= 62, `under the finger ${got.finger}`);
});
});
