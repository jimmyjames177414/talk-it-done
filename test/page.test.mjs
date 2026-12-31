// The page on the Show and its player, in a real Chrome without a window. Skipped where there is none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { page } from '../service/src/screen.mjs';

const chrome = ['google-chrome', 'chromium'].find(c => spawnSync('which', [c]).status === 0);
const GOOD = { sprintDay: '6 of 8', hoursLeft: '12.5', openTasks: '3', myPrs: '4', reviews: '2', nextMeeting: '3:30 PM', waiting: '3', usage: '41%', from: '8:00 AM', at: '2:00 PM', offset: -420 };
// A finger, made-up sessions and videos, and a pretend player: this Chrome may have no way to play one
function HAND() {
  window.$ = i => document.getElementById(i); window.t = i => $(i).textContent; window.all = q => [...document.querySelectorAll(q)].map(e => e.textContent);
  window.wait = ms => new Promise(r => setTimeout(r, ms)); window.polled = () => JSON.parse(poll()); window.taps = () => polled().taps.map(({ age, ...x }) => x);
  const middle = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  window.put = (kind, e, [x, y] = middle(e)) => e.dispatchEvent(new PointerEvent(kind, { bubbles: true, isPrimary: true, pointerId: 1, clientX: x, clientY: y }));
  window.pick = (q, word) => [...document.querySelectorAll(q)].find(e => !word || e.textContent.includes(word));
  window.press = async (q, word, ms = 0) => { const e = pick(q, word); put('pointerdown', e); if (ms) await wait(ms); put('pointerup', e.isConnected ? e : document.body, ms ? [5, 5] : middle(e)); };
  window.swipe = by => { const e = document.body; put('pointerdown', e, [480, 200]); put('pointermove', e, [480 + by / 2, 205]); put('pointermove', e, [480 + by, 205]); put('pointerup', e, [480 + by, 205]); };
  window.job = (id, o) => ({ id, name: `job ${id}`, state: 'idle', doing: '', since: Date.now() - 12 * 60_000, asked: 'asked', said: 'said', model: 'opus 5.6', effort: 'medium', used: 14, repo: 'website', branch: 'main', account: 'home', chosen: false, yours: false, held: '', tell: false, ask: null, can: ['choose', 'read', 'go', 'where', 'need'], ...o });
  window.board = (jobs, o) => ({ voice: true, note: null, sessions: jobs, closed: null, ...o });
  const day = n => { const d = new Date(Date.now() - 7 * 3_600_000 - n * 86_400_000); return d.toISOString().slice(0, 10); };
  window.film = (id, ago, o) => ({ id, name: `film ${id}`, part: '', day: day(ago), time: '5:15 AM', seconds: 200, ...o });
  window.reel = { t: 0, paused: true }; const P = HTMLMediaElement.prototype;
  Object.defineProperty(P, 'duration', { get: () => 186 }); Object.defineProperty(P, 'paused', { get: () => reel.paused }); Object.defineProperty(P, 'currentTime', { get: () => reel.t, set: x => { reel.t = x; } });
  P.play = function () { reel.paused = false; this.onplay && this.onplay(); return Promise.resolve(); }; P.pause = function () { reel.paused = true; this.onpause && this.onpause(); }; P.load = () => {}; Object.defineProperty(P, 'src', { set(x) { reel.src = x; } });
}
function inside(steps, ms = 9000, change = html => html) {   // runs in the page, for ms of its own time; what it returns comes back
  const dir = mkdtempSync(join(tmpdir(), 'desk-page-')), file = join(dir, 'p.html');
  try {
    writeFileSync(file, change(page(GOOD)).replace('</body>', () => `<pre id="out"></pre><style>*{transition:none!important}</style><script>var GOOD=${JSON.stringify(GOOD)},NAMES=${JSON.stringify(ASSISTANTS.map(a => a.name))};(${HAND})();Promise.resolve((${steps})()).then(function(x){document.getElementById('out').textContent=JSON.stringify(x)},function(e){document.getElementById('out').textContent=JSON.stringify({error:String(e.stack)})})</script></body>`));
    const r = spawnSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${join(dir, 'u')}`, '--window-size=960,454', `--virtual-time-budget=${ms}`, '--dump-dom', `file://${file}`], { encoding: 'utf8', timeout: 40_000, maxBuffer: 1 << 24 });
    const got = JSON.parse(/<pre id="out">(.*?)<\/pre>/s.exec(r.stdout)[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')); if (got.error) throw new Error(got.error); return got;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('the page: numbers, what Rachel says, answers as plain text, the question, and nothing cut off', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(function () {
    const $ = i => document.getElementById(i), out = {}, t = i => $(i).textContent, wide = () => [...document.querySelectorAll('#pHome .lab,#mt,#hrs,#stamp,#bub')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map(e => e.id);
    const box = i => $(i).getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    out.first = [t('mt'), t('mh'), t('hrs'), t('day'), t('bub'), t('stamp'), document.body.classList.contains('needs')];
    out.sides = ['1 of 10', '3 of 7', '7 of 7', '10 of 10', undefined].map(sprintDay => { numbers({ ...GOOD, sprintDay, nextMeeting: '12:30 PM', hoursLeft: '112.5', openTasks: '138', usage: '100%', waiting: '12' }); return [sprintDay, hit(box('bub'), box('sign')), hit(box('bub'), box('mt')), hit(document.querySelector('#walker .fr').getBoundingClientRect(), box('sign')), box('bub').left >= 0]; });
    numbers({}); out.unknown = [$('now').dataset.time.includes(':') && /^\w+day, \w+ \d+$/.test(t('ml')) && !t('mt') && !t('mh'), ...['sign', 'use', 'fence', 'bub'].map(i => box(i).width), document.getElementById('pHome').innerText.includes('?')]; numbers({ ...GOOD, waiting: '0', nextMeeting: 'none left', video: true }); out.none = [t('mt'), t('mh'), t('bub'), t('stamp')];
    mood('thinking', true); out.aside = [t('bub'), $('track').style.transform]; mood('listening'); out.in = $('track').style.transform; mood('resting');
    out.text = [say('what <b>is</b>', '<img src=x onerror=alert(1)> "x" \\ done', 9), t('you'), t('txt'), $('txt').children.length, $('say').classList.contains('on')];
    confirm('Website. Delete <i>it</i>?'); out.ask = [t('q'), $('ask').classList.contains('on')]; confirm(null); out.after = $('ask').classList.contains('on');
    out.cut = wide(); out.pictures = [...document.querySelectorAll('#say .fr i')].map(i => getComputedStyle(i).backgroundImage.slice(0, 20)); return out;
  });
  assert.deepEqual(got.first, ['3:30', 'PM', '12.5 h left', 'Sprint day 6 of 8', '3 wait for you', 'Updated 2:00 PM. Your day from 8:00 AM.', true]);
  assert.deepEqual(got.sides, ['1 of 10', '3 of 7', '7 of 7', '10 of 10', null].map(d => [d, false, false, false, true]));
  assert.deepEqual(got.unknown, [true, 0, 0, 0, 0, false]); assert.deepEqual(got.none, ['None left', '', 'Nobody waits', 'New video. Say "Computer, play the video".']);
  assert.deepEqual(got.aside, ['Working on it', 'translate3d(0px, 0px, 0px)']); assert.equal(got.in, 'translate3d(960px, 0px, 0px)');
  assert.deepEqual(got.text, [true, 'You: what <b>is</b>', '<img src=x onerror=alert(1)> "x" \\ done', 0, true]); assert.deepEqual(got.ask, ['Website. Delete <i>it</i>?', true]); assert.equal(got.after, false);
  assert.deepEqual(got.cut, []); assert.deepEqual(got.pictures, Array(4).fill('url("data:image/webp'));
});
test('the player: a tap shows the controls, and the buttons, the bar, pause, hold and close do what they say', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = []; setInterval(poll, 500); player('video.mp4?1'); const v = $('v'), at = () => [Math.round(reel.t), v.state(), v.className], tap = s => { v.querySelector(s).dispatchEvent(new MouseEvent('click', { bubbles: true })); out.push([s, ...at()]); };
    let moved = 0; document.addEventListener('pointerdown', () => moved++);
    tap('video'); tap('.w'); tap('.w'); tap('.r'); tap('.p'); tap('.p'); tap('video');
    const b = v.querySelector('.bar'), r = b.getBoundingClientRect(), o = { bubbles: true, pointerId: 1, clientX: r.left + r.width / 2, clientY: r.top + 30 }; b.dispatchEvent(new PointerEvent('pointerdown', o)); b.dispatchEvent(new PointerEvent('pointerup', o)); out.push(['bar', ...at()]);
    const cmd = (...x) => { v.cmd(...x); out.push([x[0], reel.paused, v.state()]); };
    cmd('hold'); cmd('play'); cmd('release'); cmd('pause'); cmd('hold'); cmd('release'); cmd('over'); cmd('ahead', 93); cmd('hold'); await wait(61_000); out.push(['a minute', v.state()]);
    v.cmd('back', 60); out.push(['back', ...at()]); tap('.x'); await wait(301_000); out.push([$('v') === null, window.videoAt['video.mp4?1'], moved]); return out;
  }, 400_000);
  assert.deepEqual(got, [['video', 0, 'on', 'on'], ['.w', 10, 'on', 'on'], ['.w', 20, 'on', 'on'], ['.r', 10, 'on', 'on'], ['.p', 10, 'paused', 'on'], ['.p', 10, 'on', 'on'], ['video', 10, 'on', ''], ['bar', 93, 'on', 'on'],
    ['hold', true, 'held'], ['play', true, 'held'], ['release', false, 'on'], ['pause', true, 'paused'], ['hold', true, 'paused'], ['release', true, 'paused'], ['over', false, 'on'], ['ahead', false, 'on'], ['hold', true, 'held'], ['a minute', 'on'],
    ['back', 33, 'on', 'on'], ['.x', 33, 'paused', 'on'], [true, 33, 0]]);
});
test('the sessions: the order, the pages, one in full, and taps that come back once with their age', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, names = () => all('.job .n');
    out.before = t('nos'); sessions(board([])); out.none = t('nos'); await press('#bub'); out.page = polled(); out.polledAgain = taps();
    sessions(board([job('a'), job('b', { state: 'working' }), job('c', { state: 'waiting' }), job('d', { ask: { n: 'q1', text: 'Delete it?' }, held: 'more', chosen: true })])); await wait(2100);
    out.four = [names(), all('.job .s'), [...pick('.job', 'job d').querySelectorAll('u')].map(u => u.className)];
    sessions(board(Array.from({ length: 14 }, (_, i) => job(String(i))))); out.many = [names().length, t('sPage')]; await press('[data-turn="1"]'); await press('[data-turn="1"]'); await press('[data-turn="1"]'); out.last = [names(), t('sPage')];
    // a new board under the user's finger moves nothing until two seconds after it
    put('pointerdown', pick('.job')); sessions(board([job('z', { state: 'waiting' }), job('0')])); await wait(3000); out.under = names(); put('pointercancel', document.body); await wait(1000); out.after1 = names(); await wait(1500); out.after2 = names();
    taps(); await press('.job', 'job z'); out.one = [t('sName'), t('sNow').replace(/\d+:\d\d [AP]M/, 'TIME'), t('flow'), t('fM'), t('fP'), t('fR'), t('fA'), all('#sDo .do'), t('note')]; out.early = await press('.do', 'Carry on').then(taps);
    await wait(500); await press('.do', 'Carry on'); await wait(300); out.sending = pick('.do.go').textContent; const p = polled(); out.tap = [p.taps.length, p.taps[0].do, p.taps[0].id, p.taps[0].age >= 300 && p.taps[0].age < 400]; await press('.do.go'); out.twice = taps();
    await wait(4000); out.back = pick('.do.go').textContent; sessions(board([job('z', { chosen: true, can: ['read'] })])); out.chosen = [all('#sDo .do'), t('note')];
    await press('#sBack'); out.list = [$('pSes').classList.contains('deep')]; await wait(61_000); out.home = polled().page; return out;
  }, 120_000);
  assert.deepEqual([got.before, got.none], ['Looking...', 'No session is open']); assert.deepEqual({ ...got.page, taps: got.page.taps.map(x => x.do) }, { taps: ['look'], film: 'gone', auto: false, acts: false, rests: false, page: 'sessions' }); assert.deepEqual(got.polledAgain, []);
  assert.deepEqual(got.four, [['job c', 'job d', 'job b', 'job a'], ['Needs you at the PC, 12 min', 'Idle, 12 min', 'Working, 12 min', 'Idle, 12 min'], ['what', 'wait', 'mic']]);
  assert.deepEqual([got.many, got.last], [[6, '1 of 3'], [['job 12', 'job 13'], '3 of 3']]); assert.deepEqual([got.under, got.after1, got.after2], [['job 12', 'job 13'], ['job 12', 'job 13'], ['job z', 'job 0']]);
  assert.deepEqual(got.one, ['job z', 'Needs you at the PC since TIME, 12 min', 'You askedaskedIt saidsaid', 'opus 5.6, medium', 'Memory 14%', 'website, main', 'home', ['Talk to it', 'Read it out', 'Carry on', 'Where are we?', 'Need me?'], '']);
  assert.deepEqual(got.early, [], 'a second drop of water on the card just opened'); assert.equal(got.sending, 'Sending...'); assert.deepEqual(got.tap, [1, 'go', 'z', true]); assert.deepEqual(got.twice, []); assert.equal(got.back, 'Carry on');
  assert.deepEqual(got.chosen, [['Read it out'], 'Say "Computer", then what you want']); assert.deepEqual(got.list, [false]); assert.equal(got.home, 'home');
});
test('the sessions: a hold needs its second, Voice off refuses, a session that ends, notes, late answers and the closed ones', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, asking = o => job('a', { state: 'working', ask: { n: 'q1', text: 'Delete it?' }, can: ['read', 'stop', 'yes', 'no'], ...o });
    sessions(board([asking()], { note: { n: 4, text: 'old' } })); out.oldNote = t('note'); openPage('sessions'); await press('.job'); await wait(500); taps(); out.ask = [t('sAsk'), all('#sDo .do')];
    await press('.do.yes', '', 700); await wait(1500); out.short = taps();
    let b = pick('.do.yes'); put('pointerdown', b); await wait(300); put('pointermove', b, [5, 5]); await wait(1500); put('pointerup', b); out.slid = taps();
    b = pick('.do.yes'); put('pointerdown', b); await wait(500); sessions(board([asking({ said: 'new words' })])); await wait(700); out.kept = [taps(), b.textContent]; put('pointerup', b); out.once = [taps(), t('flow').includes('new words')];
    sessions(board([asking()])); b = pick('.do.yes'); put('pointerdown', b); await wait(500); sessions(board([asking({ ask: { n: 'q2', text: 'Push it?' } })])); await wait(900); put('pointerup', b); out.other = [taps(), t('sAsk')];
    await press('.do.no'); out.no = taps(); await press('.do.stop', '', 1100); out.stop = taps();
    sessions(board([asking()], { voice: false })); await press('.do.no'); await press('.do.stop', '', 1100); out.off = [taps(), all('.do.off').length, t('note')];
    sessions(board([asking()], { note: { n: 5, text: 'Sent to <b>a</b>.' } })); out.note = t('note'); await wait(6100); out.noteGone = t('note');
    sessions(board([job('a', { said: '' })])); out.nothing = t('flow'); swipe(960); await wait(400); openPage('sessions'); out.reading = [$('pSes').classList.contains('deep')]; await press('.job'); out.reading.push(t('flow')); await wait(4300); out.reading.push(t('flow'));
    sessions(board([job('b')])); out.gone = [$('pSes').classList.contains('gone'), t('sGone')]; await wait(2700); out.listed = [$('pSes').classList.contains('deep'), all('.job .n')];
    taps(); await press('[data-list="closed"]'); out.closed = [taps(), t('nos')]; await wait(500);
    sessions(board([], { closed: [1, 2, 3, 4].map(i => ({ id: `c${i}`, name: `old ${i}`, at: Date.now() - i, repo: 'website' })) })); out.rows = [all('.job .n'), t('sPage'), pick('.job .s').textContent.replace(/\d+:\d\d [AP]M/, 'TIME')]; await press('.do.open', '', 300); out.no2 = taps(); await press('.do.open', '', 1100); out.open = taps();
    sessions(board([], { closed: [] })); await wait(2100); out.empty = t('nos'); return out;
  }, 60_000);
  assert.deepEqual([got.oldNote, got.ask], ['', ['Delete it?', ['Yes (hold)', 'No', 'Read it out', 'Stop (hold)']]]); assert.deepEqual([got.short, got.slid], [[], []]);
  assert.deepEqual(got.kept, [[{ do: 'yes', id: 'a', n: 'q1' }], 'Sending...']); assert.deepEqual(got.once, [[], true]); assert.deepEqual(got.other, [[], 'Push it?'], 'a yes to another question');
  assert.deepEqual([got.no, got.stop], [[{ do: 'no', id: 'a', n: 'q2' }], [{ do: 'stop', id: 'a' }]]); assert.deepEqual(got.off, [[], 4, 'Voice is off, so you can only look']); assert.deepEqual([got.note, got.noteGone], ['Sent to <b>a</b>.', '']);
  assert.match(got.nothing, /Nothing said yet$/); assert.equal(got.reading[0], false); assert.match(got.reading[1], /Reading its last answer\.\.\.$/); assert.match(got.reading[2], /Nothing said yet$/);
  assert.deepEqual([got.gone, got.listed], [[true, 'This session has ended'], [false, ['job b']]]); assert.deepEqual(got.closed, [[{ do: 'closed' }], 'Looking...']);
  assert.deepEqual(got.rows, [['old 1', 'old 2', 'old 3'], '1 of 2', 'Today TIME, website']); assert.deepEqual([got.no2, got.open, got.empty], [[], [{ do: 'open', id: 'c1' }], 'No closed session']);
});
test('text from outside stays text, and nothing long, empty or odd is cut off or breaks the page', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const bad = '<img src=x onerror="window.hit=1"> "\'& \u{1F9FC} ', long = bad.repeat(12), every = ['choose', 'read', 'go', 'where', 'need', 'stop', 'drop', 'tell', 'yes', 'no'], out = {}, W = 960, H = 455;
    const outside = q => [...document.querySelectorAll(q)].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > W || r.top < 0 || r.bottom > H); }).map(e => e.id || e.className);
    const hits = q => { const r = [...document.querySelectorAll(q)].map(e => e.getBoundingClientRect()).filter(r => r.width); return r.some((a, i) => r.some((b, k) => k > i && a.left < b.right + 11 && b.left < a.right + 11 && a.top < b.bottom + 11 && b.top < a.bottom + 11)); };
    openPage('sessions'); await wait(400); sessions(board([job('a', { name: long, doing: long, asked: long, said: long.repeat(4), model: long, repo: long, branch: long, account: long, held: long, ask: { n: 'q', text: long }, can: every }), job('b', { name: '', doing: '', asked: '', said: '', model: '', effort: '', used: null, repo: '', branch: '', account: '', since: 0, state: '', can: [] }), { id: 'c' }]));
    await wait(2100); out.list = [outside('#pSes .job, #pSes .job *'), all('.job .n').slice(1)]; await press('.job', 'img'); await wait(500);
    out.one = [outside('#sBack, #sName, #sNow, #sAsk, #sText, #sMore, #sFacts, .do'), hits('#sBack, #sDo .do'), [...document.querySelectorAll('.do')].filter(e => e.offsetHeight < 72 || e.scrollWidth > e.clientWidth).length, t('sName').startsWith(bad.trim())];
    out.more = [t('sMore')]; await press('#sText'); out.more.push(t('sMore')); put('pointerdown', document.body, [200, 350]); put('pointermove', document.body, [200, 250]); put('pointerup', document.body, [200, 250]); out.more.push(t('sMore')); sessions(board([job('a', { said: 'x'.repeat(3000) })])); out.more.push(t('sMore').startsWith('Tap for more, 3 of'));
    await press('#sBack'); await press('[data-list="closed"]'); await wait(100); sessions(board([], { closed: [{ id: 'c', name: long, at: null, repo: long }, { id: 'd' }] })); out.closed = outside('#pSes .job, #pSes .job *');
    videos([film('a', 0, { name: long, part: long }), film('b', 0, { name: '', seconds: null, time: '' }), film('c', 0)]); openPage('today'); await wait(2500); out.films = outside('#pVid .card, #pVid .card b, #pVid .card span');
    confirm(long, 'q'); out.ask = [outside('#who, #q, .ways *, #taps *'), $('q').scrollHeight <= $('q').clientHeight + 1]; out.tags = document.querySelectorAll('#pSes img, #ask img').length; out.hit = window.hit; out.junk = [sessions(null), sessions({}), openPage('x')]; return out;
  }, 30_000);
  assert.deepEqual(got.list, [[], ['No name', 'No name']]); assert.deepEqual(got.one, [[], false, 0, true]); assert.match(got.more[0], /^Tap for more, 1 of \d+$/); assert.deepEqual(got.more.slice(1).map(x => x === true || +/, (\d+) of/.exec(x)[1]), [2, 3, true]);
  assert.deepEqual([got.closed, got.films, got.ask], [[], [], [[], true]]); assert.equal(got.tags, 0); assert.equal(got.hit, undefined); assert.deepEqual(got.junk, [false, false, false]);
});
test('the question: its buttons answer it by its id and take it away, and without an id there are none', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, on = () => $('ask').classList.contains('on');
    const words = n => Array.from({ length: n }, (_, i) => `part ${i} of it`).join(', '); confirm(words(18), 'q0'); out.long = [all('#taps .do'), t('q') === words(18)]; confirm(words(120), 'q9'); out.cut = [all('#taps .do'), t('q').endsWith('\u2026')]; confirm(null); confirm('Delete it?'); out.plain = [all('#taps .do'), t('ask').includes('Computer, yes')]; confirm('Delete it?', 'q1'); out.with = [all('#taps .do'), t('ask').includes('Computer, yes')]; await press('.do.no'); out.soon = [taps(), on()]; await wait(500);
    await press('.do.yes', '', 600); out.short = [taps(), on()]; put('pointerdown', pick('.do.yes')); await wait(500); confirm('Delete it?', 'q1'); await wait(600); out.yes = [taps(), on()]; put('pointerup', document.body); out.rest = taps();
    confirm('Push it?', 'q2'); await wait(500); put('pointerdown', pick('.do.yes')); await wait(500); confirm('Send it?', 'q3'); await wait(900); put('pointerup', document.body); out.changed = [taps(), on()]; await press('.do.no'); out.no = [taps(), on()]; return out;
  });
  assert.deepEqual([got.long, got.cut], [[['Yes (hold)', 'No'], true], [['No'], true]]);
  assert.deepEqual(got.plain, [[], true]); assert.deepEqual(got.with, [['Yes (hold)', 'No'], true]); assert.deepEqual([got.soon, got.short], [[[], true], [[], true]]); assert.deepEqual([got.yes, got.rest], [[[{ do: 'yes', n: 'q1' }], false], []]);
  assert.deepEqual(got.changed, [[], true]); assert.deepEqual(got.no, [[{ do: 'no', n: 'q3' }], false]);
});
test('the videos: today, the days before, and one that stands still while the Show listens, speaks or asks', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, names = () => all('.card b'), state = () => polled().film;
    videos([film('a', 0, { part: 'Morning' }), film('b', 0, { seconds: 40 }), film('c', 1), film('d', 3), film('e', 3)]); openPage('today'); await wait(2100); out.today = [names(), all('.card span'), polled().page, $('pick').classList.contains('on')];
    await press('[data-tab="past"]'); out.past = [names()]; await press('[data-step="1"]'); out.past.push(names()); await press('[data-step="1"]'); out.past.push(names()); await press('[data-step="-1"]'); out.past.push(names());
    out.unknown = [playVideo('nope'), $('v') === null]; await press('.card'); out.play = [reel.src, polled().film, polled().auto, document.querySelectorAll('#v').length]; playVideo('a', true); out.auto = [reel.src, polled().auto, document.querySelectorAll('#v').length];
    mood('listening'); out.moods = [state()]; mood('thinking'); out.moods.push(state()); say('you', 'An answer.', 20); mood('speaking'); out.moods.push(state(), +getComputedStyle($('say')).zIndex > +getComputedStyle($('v')).zIndex); mood('resting'); out.moods.push(state(), $('say').classList.contains('on'));
    confirm('Delete it?', 'q'); out.ask = [state()]; await wait(100_000); out.ask.push(state()); mood('resting'); out.ask.push(state()); confirm(null); out.ask.push(state());
    $('v').cmd('pause'); mood('listening'); mood('resting'); out.paused = state(); await wait(3500); out.page = polled().page; $('v').cmd('stop'); out.gone = state(); return out;
  }, 130_000);
  assert.deepEqual(got.today, [['Morning', 'film b'], ['5:15 AM, 3 min', 'film a', '5:15 AM, 40 s'], 'videos', false]); assert.deepEqual(got.past, [['film c'], ['film d', 'film e'], ['film d', 'film e'], ['film c']]);
  assert.deepEqual([got.unknown, got.play, got.auto], [[false, true], ['videos/c.mp4', 'on', false, 1], ['videos/a.mp4', true, 1]]); assert.deepEqual(got.moods, ['held', 'held', 'held', true, 'on', false]);
  assert.deepEqual(got.ask, ['held', 'held', 'held', 'on']); assert.deepEqual([got.paused, got.page, got.gone], ['paused', 'videos', 'gone']);
});
test('Rachel comes in and the user goes back to where the user was, or to the page the user asked for', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, page = () => polled().page, deep = () => $('pSes').classList.contains('deep'); sessions(board([job('a')])); openPage('sessions'); await press('.job');
    mood('listening'); out.open = [page()]; mood('speaking'); say('', 'Fine.', 5); mood('resting'); await wait(3500); out.open.push(page()); await wait(3000); out.open.push(page(), deep());
    home(); mood('listening'); mood('thinking'); openPage('sessions'); out.asked = [page()]; mood('speaking'); say('', 'Here they are.', 5); out.asked.push(page()); mood('resting'); await wait(6000); out.asked.push(page(), deep());
    home(); say('', 'Words.', 5); openPage('past'); out.under = [$('say').classList.contains('on')]; await wait(5500); out.under.push(page()); mood('listening'); home(); await wait(3500); out.home = page();
    swipe(-600); out.swipe = [page()]; swipe(-600); out.swipe.push(page()); swipe(-600); out.swipe.push(page()); swipe(-600); out.swipe.push(page()); const last = document.querySelectorAll('.page').length; for (let i = 6; i < last; i++) { swipe(-600); if (out.swipe.includes(page()) || !page()) throw new Error('a page without a name of its own'); } swipe(-600); out.dots = [$('dots').children.length === last, [...$('dots').children].findIndex(i => i.classList.contains('on')) === last - 1]; return out;
  }, 60_000);
  assert.deepEqual(got.open, ['rachel', 'rachel', 'sessions', true]); assert.deepEqual(got.asked, ['rachel', 'rachel', 'sessions', false]); assert.deepEqual([got.under, got.home], [[true, 'videos'], 'home']); assert.deepEqual([got.swipe, got.dots], [['sessions', 'agents', 'videos', 'clock'], [true, true]]);
});
test('her scenes in the page: one waits for an answer to go, gives way to the user, is dropped on their sessions, and a finger tickles her', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = [], wait = ms => new Promise(r => setTimeout(r, ms)), on = () => !!document.querySelector('.act'), played = [], was = window.act; window.act = (n, o) => { played.push([n, !!o.quiet]); return was(n, { ...o, quiet: true }); };
    out.push(scene('king')); films(['king', 'or', 'tickle'].map(name => ({ name, rank: 3, seconds: 4 }))); out.push(scene('nope'), scene('king', false), on()); say('a', 'It works.', 9); out.push(['an answer ends it', on()]);
    scene('or', true); await wait(600); out.push(['waits', on()]); $('say').classList.contains('on') && home(); await wait(900); out.push(['then plays', on()]); mood('listening'); out.push(['the user speaks', on()]); mood('resting'); home(); await wait(400);
    openPage('sessions'); await wait(400); scene('king'); await wait(700); out.push(['on their sessions', on()]); home(); await wait(1200); actEnd();
    swipe(600); await wait(400); scene('king'); out.push(['on her page', on()]); actEnd(); home(); await wait(400); scene('king'); swipe(-600); out.push(['the user swipes on before it begins', on()]); home(); await wait(400); scene('king'); openPage('past'); out.push(['or asks for a page', on()]); home(); await wait(400);
    openPage('sessions'); await wait(400); scene('or'); films([]); await wait(700); out.push(['its film went away', on()]); home(); await wait(1200); films(['or', 'tickle'].map(name => ({ name, rank: 1, seconds: 4 })));
    const r = $('walker').getBoundingClientRect(), poke = () => ['pointerdown', 'pointerup'].forEach(k => $('walker').dispatchEvent(new PointerEvent(k, { bubbles: true, isPrimary: true, pointerId: 3, clientX: r.left + r.width / 2, clientY: r.top + 90 })));
    played.length = 0; for (let i = 0; i < 5; i++) { poke(); await wait(500); } out.push(played.map(p => p[0]).join(' ')); actEnd();
    window.poke(true); played.length = 0; for (let i = 0; i < 4; i++) window.poke(true); out.push(['five on the film itself', played.map(p => p[0]).join(' ')]); actEnd();
    films([{ name: 'phew', rank: 1, late: true, seconds: 4 }]); scene('phew'); await wait(600); out.push(['late', on()]); say('No.', 'Nothing was done.', 9); await wait(1500); out.push(['behind the answer', on()]); home(); await wait(900); out.push(['after it', on()]); return out;
  }, 30_000);
  assert.deepEqual(got, [false, false, true, true, ['an answer ends it', false], ['waits', false], ['then plays', true], ['the user speaks', false], ['on their sessions', false], ['on her page', true], ['the user swipes on before it begins', false], ['or asks for a page', false], ['its film went away', false], 'tickle tickle tickle tickle or', ['five on the film itself', 'or'], ['late', false], ['behind the answer', false], ['after it', true]]);
});
test('a piece of a long answer turns its pages at the speed of the voice, and a finger on it stops the voice too', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async () => {
    const words = Array.from({ length: 60 }, (_, i) => `Word number ${i} of it.`).join(' '), out = {}; say('', words, 9, 3); out.first = t('txt'); await wait(3400); out.last = t('txt').endsWith('Word number 59 of it.');
    await press('#txt'); out.taps = taps(); out.on = $('say').classList.contains('on'); return out;
  });
  assert.match(got.first, /^Word number 0/); assert.deepEqual([got.last, got.taps, got.on], [true, [{ do: 'hush' }], false]);
});
test('the cog: in the corner of every page, with nothing else under it, and not in one session, under spoken words, a question or a video', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, at = (x, y) => document.elementFromPoint(x, y), corner = () => [[959, 0], [890, 2], [958, 70], [890, 70], [920, 40]].every(p => at(...p)?.closest('#cog')), r = $('cog').getBoundingClientRect();
    out.size = [r.right, r.top, r.width >= 72 && r.height >= 72]; numbers({ ...GOOD, usage: '100%', openTasks: '138', myPrs: '14', reviews: '12', nextMeeting: '12:30 PM' });
    // what is drawn in the corner, not the boxes that only reach there
    const near = () => [...document.querySelectorAll('.page.live *')].filter(e => (e.children.length === 0 || e.matches('.tabs b,.arrows b')) && !e.closest('svg.land,.sky') && !e.matches('.sky,.land') && (e.textContent.trim() || e.matches('i,b'))).filter(e => { const g = document.createRange(); g.selectNodeContents(e); const q = e.matches('i,b') ? e.getBoundingClientRect() : g.getBoundingClientRect(); return q.width && q.right > r.left && q.left < 960 && q.bottom > 0 && q.top < 84; }).map(e => e.id || e.className || e.tagName);
    sessions(board(Array.from({ length: 14 }, (_, i) => job(String(i))))); videos([film('a', 1), film('b', 2)]); out.home = [corner(), near()];
    swipe(600); await wait(400); out.rachel = [corner(), near()]; home(); await wait(400); openPage('sessions'); await wait(400); out.sessions = [corner(), near()]; openPage('past'); await wait(400); out.videos = [corner(), near()]; swipe(-600); await wait(400); out.clock = [corner(), near()];
    openPage('sessions'); await wait(400); await press('.job'); out.one = corner(); await press('#sBack'); home(); await wait(400); say('', 'Words.', 9); out.words = corner(); home(); confirm('Really?', 'q'); out.question = corner(); confirm(null); playVideo('a'); out.video = corner(); $('v').cmd('stop'); out.again = corner(); return out;
  }, 20_000);
  assert.deepEqual(got, { size: [960, 0, true], home: [true, []], rachel: [true, []], sessions: [true, []], videos: [true, []], clock: [true, []], one: false, words: false, question: false, video: false, again: true });
});
test('settings: the row, the list with its mark, a pick that goes out once, twelve seconds without an answer, and the one that is there', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, on = () => $('set').classList.contains('on'), shown = q => all(q).length && $('list').offsetHeight > 0, who = () => [...document.querySelectorAll('.who')].map(e => [e.textContent, e.classList.contains('now')]);
    await press('#cog'); out.open = [on(), t('rWho'), !!shown('.who'), polled().rests, polled().page]; await press('#rWho'); out.drop = !!shown('.who'); await wait(500); await press('#rWho'); out.list = [!!shown('.who'), who()]; await press('.who', NAMES[1]); out.soon = taps(); await wait(500);
    const small = [...document.querySelectorAll('#set .row,#set .who,#setX')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()).filter(r => r.width < 72 || r.height < 72 || r.bottom > 455 || r.right > 960).length; out.small = small;
    await press('.who', NAMES[1]); await press('.who', NAMES[1]); await press('.who', NAMES[0]); out.pick = [who(), taps(), taps()]; await wait(11_800); out.wait = who()[1][0]; await wait(300); out.fail = [who(), on()];
    await press('.who', NAMES[1]); await wait(12_100); out.late = [taps(), who()[1][0]]; await press('.who', NAMES[0]); out.same = [!!shown('.who'), on(), taps()]; await press('#setX'); out.closed = on(); return out;
  }, 60_000);
  const [A, B, ...more] = ASSISTANTS.map(x => x.name), rest = more.slice(0, 4).map(n => [[...n][0] + n, false]), plain = [[A, true], [B, false], ...rest];       // six on a page; one without a picture of its own has its first letter there
  assert.deepEqual(got, { open: [true, `Assistant${A}`, false, false, 'home'], drop: false, list: [true, plain], soon: [], small: 0, pick: [[plain[0], [`${B}On the way...`, false], ...rest], [{ do: 'assistant', n: ASSISTANTS[1].id }], []], wait: `${B}On the way...`,
    fail: [[plain[0], [`${B}The PC does not answer`, false], ...rest], true], late: [[], `${B}The PC does not answer`], same: [false, true, []], closed: false });
});
test('settings close by a tap beside them, by themselves after a minute without a touch, and for words, a question, a video or the wake word; nothing swipes or plays under them', { skip: !chrome && 'no Chrome here' }, () => {
  const got = inside(async function () {
    const out = {}, on = () => $('set').classList.contains('on'), open = async () => { await press('#cog'); await wait(450); return on(); }, beside = () => { put('pointerdown', $('set'), [40, 300]); put('pointerup', $('set'), [40, 300]); }; videos([film('a', 0)]); films([{ name: 'king', rank: 3, seconds: 4 }]);
    await press('#cog'); beside(); out.drop = on(); await wait(450); beside(); out.beside = on(); out.minute = [await open()]; await wait(50_000); await press('#rWho'); await wait(59_000); out.minute.push(on()); await wait(1100); out.minute.push(on());
    out.words = [await open()]; say('', 'Words.', 5); out.words.push(on(), $('say').classList.contains('on')); home(); out.ask = [await open()]; confirm('Really?', 'q'); out.ask.push(on(), $('ask').classList.contains('on')); confirm(null); out.video = [await open()]; playVideo('a'); out.video.push(on(), polled().film); $('v').cmd('stop');
    out.ear = [await open()]; mood('thinking', true); out.ear.push(on()); mood('listening'); out.ear.push(on()); mood('resting'); home(); await wait(400); await open(); swipe(-600); await wait(400); out.swipe = [on(), polled().page]; scene('king', true); await wait(1000); out.scene = !!document.querySelector('.act'); beside(); await wait(700); out.then = !!document.querySelector('.act'); return out;
  }, 200_000);
  assert.deepEqual(got, { drop: true, beside: false, minute: [true, true, false], words: [true, false, true], ask: [true, false, true], video: [true, false, 'on'], ear: [true, true, false], swipe: [true, 'home'], scene: false, then: true });
});
test('settings with twelve assistants: six at a time, by the arrows or a swipe, a name stays text, and nothing sticks out', { skip: !chrome && 'no Chrome here' }, () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: i ? `a${String.fromCharCode(97 + i)}` : 'rachel', name: i === 1 ? '<img src=x> with a very long name indeed' : `Name ${i}` }));
  const got = inside(async function () {
    const out = {}, names = () => all('.who b'), up = by => { const e = $('list'); put('pointerdown', e, [480, 300]); put('pointermove', e, [480, 300 + by]); put('pointerup', e, [480, 300 + by]); }; await press('#cog'); await wait(450); await press('#rWho'); await wait(450); out.first = [names(), t('setPage'), document.querySelectorAll('#list img').length];
    out.outside = [...document.querySelectorAll('#set *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > 960 || r.top < 0 || r.bottom > 455); }).length; await press('[data-go="1"]'); out.second = [names()[0], t('setPage')]; up(-90); up(-90); out.last = [names(), t('setPage')]; up(90); out.back = t('setPage'); await press('.who', 'Name 5'); out.pick = taps(); return out;
  }, 9000, html => html.replace(/var ALL=\{.*?\]\}/, () => `var ALL=${JSON.stringify({ now: 'rachel', all: many })}`));
  assert.deepEqual(got, { first: [['Name 0', '<img src=x> with a very long name indeed', 'Name 2', 'Name 3', 'Name 4', 'Name 5'], '1 of 2', 0], outside: 0, second: ['Name 6', '2 of 2'], last: [['Name 6', 'Name 7', 'Name 8', 'Name 9', 'Name 10', 'Name 11'], '2 of 2'], back: '1 of 2', pick: [{ do: 'assistant', n: 'af' }] });
});
// The beads from left to right, the bubble's question and answer, what stands under them, and a pretend request
function TALK() {
  window.turn = (n, state, o) => ({ n, you: `question ${n}`, word: 'x', state, text: '', check: null, ...o }); window.up = () => $('talk').classList.contains('on');
  window.beads = () => [...document.querySelectorAll('.bd')].map(e => [+/translateX\((.*?)px/.exec(e.style.transform)[1], e]).sort((a, b) => a[0] - b[0]).map(([, e]) => `${e.querySelector('b').textContent} ${e.querySelector('span').textContent}${e.classList.contains('lit') ? '*' : ''}`);
  window.words = () => [t('tAsk'), t('tAns')]; window.foot = () => [...$('tFoot').children].map(e => e.textContent); window.finger = async (q, w, ms) => { await wait(450); await press(q, w, ms); };
  window.keep = async (list, ms) => { for (; ms > 0; ms -= 30_000) { await wait(Math.min(ms, 30_000)); turns(list); } };      // the PC says it again every half minute
}
const talk = (steps, ms) => inside(`async function(){(${TALK})();return (${steps})()}`, ms);
test('the talk: numbered beads, what a session has far right, what is new beside her, the answer at its question, and a tap that shows another', { skip: !chrome && 'no Chrome here' }, () => {
  const got = talk(async function () {
    const o = {}; turns([]); o.rest = up(); mood('listening'); o.listen = [beads(), polled().page, $('track').style.transform]; mood('thinking'); turns([turn(1, 'heard')]); o.heard = [beads(), words()]; turns([turn(1, 'work')]); o.work = [beads(), words()[0]]; mood('listening'); o.second = beads();
    turns([turn(1, 'work'), turn(2, 'speaking')]); mood('speaking'); say('question 2', 'The first piece.', 9, 3, 2); o.speak = [beads(), words(), foot()]; say('question 2', 'And one more.', 9, 3, 2); o.piece = words(); await finger('#bubble'); o.hush = [taps(), up(), foot()];
    turns([turn(1, 'speaking'), turn(2, 'done', { text: 'Yes.' })]); mood('speaking'); say('question 1', 'Three tasks.', 9, 3, 1); o.first = [beads(), words()]; await finger('.bd', '2'); o.lit = [beads(), words(), foot()]; await wait(8100); o.back = [beads(), words()]; mood('resting'); home();
    const six = [turn(1, 'done'), turn(2, 'done'), turn(3, 'late'), turn(4, 'work'), turn(5, 'unclear'), turn(6, 'done', { text: 'Fine.' })]; turns(six); o.home = up(); say('question 6', 'Fine.', 9, 3, 6); o.six = beads(); await finger('.bd', 'more'); o.more = beads(); await finger('.bd', 'more'); o.round = beads();
    sessions(board([])); say('', 'Good morning.', 9); o.plain = [beads()[0], words()]; return o;
  }, 40_000);
  assert.deepEqual([got.rest, got.listen, got.heard, got.work, got.second], [false, [['1 Listening*'], 'rachel', 'translate3d(0px, 0px, 0px)'], [['1 Heard*'], ['question 1', '']], [['1 Working*'], '1\u2002question 1'], ['2 Listening*', '1 Working']]);
  assert.deepEqual([got.speak, got.piece, got.hush], [[['2 Speaking*', '1 Working'], ['question 2', 'The first piece.'], ['Tap to stop']], ['question 2', 'And one more.'], [[{ do: 'hush' }], true, []]]);
  assert.deepEqual([got.first, got.lit, got.back], [[['1 Speaking*', '2 Answered'], ['question 1', 'Three tasks.']], [['2 Answered*', '1 Speaking'], ['question 2', 'Yes.'], []], [['1 Speaking*', '2 Answered'], ['question 1', 'Three tasks.']]]);
  assert.equal(got.home, false); assert.deepEqual([got.six, got.more, got.round], [['6 Speaking*', '5 Not clear', '3 Not sent', '+2 more', '4 Working'], ['6 Speaking*', '5 Not clear', '2 Answered', '1 Answered', '+2 more'], ['6 Speaking*', '3 Not sent', '2 Answered', '+2 more', '4 Working']]);
  assert.deepEqual(got.plain, [' Speaking*', ['Claude', 'Good morning.']]);
});
test('the talk, a question: read to its end before there is a Yes, a second for the Yes, and none under an older question', { skip: !chrome && 'no Chrome here' }, () => {
  const got = talk(async function () {
    const o = {}, long = 'May I send Sam this message: ' + Array.from({ length: 40 }, (_, i) => `part ${i} of it`).join(', ') + ', and then delete the backup folder?', list = [turn(1, 'work'), turn(2, 'ask', { check: 'q1' })];
    turns(list); confirm(long, 'q1'); o.first = [beads(), foot().slice(0, 2), /^1 of \d+, Yes at the end$/.test(foot()[2])]; let all_ = words()[1], n = 0; for (; n < 30 && pick('.do.next'); n++) { if (pick('.do.yes')) o.early = true; await finger('.do.next'); all_ += ' ' + words()[1]; if ($('tAns').scrollHeight > $('tAns').clientHeight + 1) o.cut = true; } o.last = [foot(), n > 2, all_ === long];
    turns(list); confirm(long, 'q1'); o.same = foot(); await finger('.do.first'); o.again = foot()[0]; await finger('.do.no'); o.no = [taps(), beads()];
    turns([turn(2, 'ask', { check: 'a', text: 'Delete it?' }), turn(3, 'ask', { check: 'b', text: 'Push it?' })]); confirm('Push it?', 'b'); o.open = [beads(), foot()]; await finger('.bd', '2'); o.older = [beads(), words()[1], foot(), document.querySelectorAll('#talk .do').length]; await wait(8100); o.back = words()[1];
    await press('.do.yes', '', 600); o.short = [taps(), up()]; put('pointerdown', pick('.do.yes')); await wait(500); confirm('Push it?', 'b'); turns([turn(2, 'ask', { check: 'a', text: 'Delete it?' }), turn(3, 'ask', { check: 'b', text: 'Push it?' })]); await wait(600); o.yes = [taps(), beads()]; put('pointerup', document.body); o.rest = taps();
    confirm('Send it?', 'c'); await wait(450); put('pointerdown', pick('.do.yes')); await wait(500); confirm('Drop it?', 'd'); await wait(900); put('pointerup', document.body); o.changed = [taps(), words()[1]]; confirm(null); confirm('Really?'); o.noId = [foot(), document.querySelectorAll('#talk .do').length]; confirm(null); home(); confirm('Again?', 'e'); turns([]); await wait(301_000); o.late = up(); return o;
  }, 400_000);
  assert.deepEqual([got.first, got.early, got.cut, got.last, got.same, got.again], [[['2 Your yes?*', '1 Working'], ['Read on', 'No'], true], undefined, undefined, [['Yes (hold)', 'No', 'From the start'], true, true], ['Yes (hold)', 'No', 'From the start'], 'Read on']);
  assert.deepEqual(got.no, [[{ do: 'no', n: 'q1' }], ['2 Not done*', '1 Working']]); assert.deepEqual([got.open, got.older, got.back], [[['3 Your yes?*', '2 Your yes?'], ['Yes (hold)', 'No', 'or say "Computer, yes"']], [['2 Your yes?*', '3 Your yes?'], 'Delete it?', ['Another question is open now'], 0], 'Push it?']);
  assert.deepEqual([got.short, got.yes, got.rest], [[[], true], [[{ do: 'yes', n: 'b' }], ['2 Your yes?', '3 Working*']], []]); assert.deepEqual([got.changed, got.noId, got.late], [[[], 'Drop it?'], [['Say "Computer, yes" or "Computer, no"'], 0], false]);
});
test('the talk: "Send it" goes out once and comes back after four seconds, and long words turn their pages', { skip: !chrome && 'no Chrome here' }, () => {
  const got = talk(async function () {
    const o = {}, list = [turn(1, 'late'), turn(2, 'work')], many = Array.from({ length: 60 }, (_, i) => `Word number ${i} of it.`).join(' '); turns(list); say('question 1', 'I heard this too late.', 9, 3, 1); o.late = [beads(), foot()]; await finger('.do.resend'); await press('.do.resend'); sessions(board([])); turns(list); o.sending = [taps(), foot()[0]]; await wait(4100); o.again = foot()[0]; await finger('.do.resend'); turns([turn(1, 'work'), turn(2, 'work')]); await wait(5000); o.went = [taps(), beads(), document.querySelectorAll('#talk .do').length]; home();
    say('question 2', many, 60, 12, 2); o.first = words()[1]; await wait(13_000); o.end = words()[1].endsWith('Word number 59 of it.'); home(); const done = [turn(3, 'done', { text: many })]; turns(done); mood('listening'); mood('resting'); o.done = foot(); await finger('#bubble'); o.next = [foot(), words()[1] !== o.first]; turns(done); o.stays = foot(); say('question 3', many, 60, 12, 3); o.anew = foot()[1]; return o;
  }, 60_000);
  assert.deepEqual([got.late, got.sending, got.again, got.went], [[['1 Not sent*', '2 Working'], ['Send it', 'Or say it again']], [[{ do: 'resend', n: 1 }], 'Sending...'], 'Send it', [[{ do: 'resend', n: 1 }], ['2 Working', '1 Working*'], 0]]);
  assert.match(got.first, /^Word number 0/); assert.equal(got.end, true); assert.match(got.done[0], /^Tap for more, 1 of \d+$/); assert.match(got.next[0][0], /^Tap for more, 2 of/); assert.equal(got.next[1], true); assert.deepEqual(got.stays, got.next[0]); assert.match(got.anew, /^1 of/);
});
test('their words go: after three minutes, when the PC falls silent, with an empty list, by a swipe; and not over a page the user asked for or a video', { skip: !chrome && 'no Chrome here' }, () => {
  const got = talk(async function () {
    const moves = () => document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).length, o = {}, list = [turn(1, 'done', { text: 'Yes.' })], left = () => [up(), t('talk'), document.querySelectorAll('.bd').length, polled().page], answer = async () => { turns(list); mood('speaking'); say('question 1', 'Yes.', 5, 2, 1); o.speaks = moves() > 3; mood('resting'); await wait(5100); };
    await press('#bub'); await wait(500); await answer(); o.stays = up(); await keep(list, 170_000); o.still = [up(), moves()]; await keep(list, 11_000); o.three = left();
    await answer(); await wait(80_000); o.alive = up(); await wait(11_000); o.silent = left(); await answer(); turns([]); o.empty = left(); await answer(); swipe(-300); o.swipe = left(); home(); await wait(3500);
    await answer(); films([{ name: 'king', rank: 3, seconds: 4 }]); scene('king', true); o.film = !!document.querySelector('.act'); actEnd(); await keep(list, 200_000);
    turns(list); mood('listening'); openPage('past'); mood('speaking'); say('Show the past videos', 'Here they are.', 5); mood('resting'); o.over = up(); await wait(5100); o.page = left(); videos([film('a', 0)]); playVideo('a'); mood('listening'); o.held = [up(), polled().film]; mood('speaking'); say('question 1', 'Yes.', 5, 2, 1); mood('resting'); await wait(5100); o.goesOn = [up(), polled().film]; return o;
  }, 900_000);
  assert.deepEqual([got.speaks, got.stays, got.still, got.three], [true, true, [true, 0], [false, '', 0, 'sessions']]); assert.deepEqual([got.alive, got.silent, got.empty, got.swipe], [true, [false, '', 0, 'sessions'], [false, '', 0, 'sessions'], [false, '', 0, 'sessions']]);
  assert.equal(got.film, true); assert.deepEqual([got.over, got.page, got.held, got.goesOn], [true, [false, '', 0, 'videos'], [true, 'held'], [false, 'on']]);
});
test('the talk: text from outside stays text, everything stays inside, is large enough and can be hit; and without turns there is none', { skip: !chrome && 'no Chrome here' }, () => {
  const got = talk(async function () {
    const bad = '<img src=x onerror="window.hit=1"> "\'& \u{1F9FC} ', long = bad.repeat(60), o = { out: [] }, check = n => { document.querySelectorAll('#bubble,#tAsk,#tAns,#tFoot>*,.bd b,.bd span,#talk .do').forEach(e => { const r = e.getBoundingClientRect(), s = parseFloat(getComputedStyle(e).fontSize); if (!r.width || !e.textContent) return; if (r.left < 0 || r.right > 960 || r.top < 0 || r.bottom > 455 || e.closest('#bubble') && r.right > 936 || s < 30 && e.id !== 'bubble' || e.id === 'tAns' && s < 40 || e.matches('.do') && r.height < 72) o.out.push([n, e.id || e.className, r.right, r.bottom, s]); }); const a = $('tAns'); if (a.textContent && a.scrollHeight > a.clientHeight + 1) o.out.push([n, 'cut']); };
    mood('listening'); say('q', 'a', 5); o.none = [up(), $('say').classList.contains('on'), polled().page]; turns([]); o.now = [up(), $('say').classList.contains('on'), words()]; home();
    o.odd = [turns(null), turns([turn(1, 'done', { you: long, word: long, text: long }), { n: 2 }, null, { n: 'x' }, turn(3, '__proto__', { you: null, text: null }), turn(4, 'late', { you: long }), turn(5, 'work', { you: long })])]; say(long, long, 30); check('say'); for (const k of ['1', '3', '4', '5']) { await finger('.bd', k); check(k); } home(); say('', 'x'.repeat(5000), 30); check('letters'); confirm(long, 'q'); check('ask'); while (pick('.do.next')) { await finger('.do.next'); check('ask'); }
    o.tags = document.querySelectorAll('#talk img').length; o.hit = window.hit; return o;
  }, 400_000);
  assert.deepEqual(got, { out: [], none: [false, true, 'rachel'], now: [true, false, ['q', 'a']], odd: [false, true], tags: 0 });
});
