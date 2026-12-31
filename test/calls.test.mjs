// It calls you, and catches you up: what calls and when it is settled, the summary, and the page in a real Chrome with the real two programs, the real hook and a stand-in for a session.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { hash } from '../service/src/browser.mjs';
import { createCalls, gist, tell, when } from '../service/src/calls.mjs';
import { createDesk } from '../service/src/desk.mjs';
import { parse } from '../service/src/intents.mjs';
import { page } from '../service/src/screen.mjs';
import { settings } from '../service/src/settings.mjs';
import { chrome, startChrome } from './chrome.mjs';
import { pretendSession } from './session.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-calls-')), REPO = resolve(import.meta.dirname, '..'), children = new Set(), noChrome = !chrome && 'no Chrome here';
after(() => { for (const p of children) p.kill('SIGKILL'); rmSync(ROOT, { recursive: true, force: true, maxRetries: 5 }); });
const ID = n => `${String(n).repeat(8)}-0000-4000-8000-000000000000`, W = ID(1), M = ID(2), G = ID(3), KEY = 'k'.repeat(43), wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, ok, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await ok(); if (v) return v; } throw new Error(`timed out: ${what}`); };

test('what the user can say for it, and what goes to a session all the same', () => {
  for (const t of ['What did I miss?', 'Computer, what did I miss', 'what have I missed while I was away', 'What happened?', 'what happened while I was gone', 'Catch me up.', 'did I miss anything']) assert.equal(parse(t).kind, 'missed', t);
  for (const t of ['What happened with the tests?', 'What did I miss in this file?', 'Catch me up on the menu', 'what happened to the footer']) assert.equal(parse(t).kind, 'prompt', t);
});
test('an answer in one sentence: its "Spoken:" line, else its beginning, else the question at its end; cleaned as all speech', () => {
  assert.deepEqual(gist('Long text here.\n\nSpoken: The menu is ready.'), { text: 'The menu is ready.', asks: false });
  assert.equal(gist('Done. The menu opens on a phone now. Then more.').text, 'Done. The menu opens on a phone now.');
  assert.deepEqual(gist('I looked at both. They are close. Which database do you want?'), { text: 'Which database do you want?', asks: true });
  assert.equal(gist('The key is sk-abcdefgh12345678 in /home/me/a/b.txt.').text, 'The key is something private in a file.'); assert.ok(!/computer/i.test(gist('The computer is ready for you now.', ['computer']).text)); assert.deepEqual(gist(''), { text: '', asks: false });
  assert.ok(gist(`It ${'goes on and '.repeat(60)}on.`).text.length <= 145);
});
test('since when: the time, the day when it is another one', () => {
  const at = (d, h) => new Date(2026, 11, d, h, 10).getTime(); assert.equal(when(at(30, 14), at(30, 18)), '2:10'); assert.equal(when(at(30, 14), at(30, 18), true), '2:10 PM'); assert.equal(when(at(29, 23), at(30, 1)), 'yesterday at 11:10'); assert.equal(when(at(28, 9), at(30, 9)), 'Monday at 9:10'); assert.equal(when(at(10, 9), at(30, 9)), 'December 10 at 9:10');
});
test('the summary for the ear: in order, half a minute at most, and many are counted', () => {
  const at = new Date(2026, 11, 30, 14, 10).getTime(), sum = (rows, idle = 0) => tell({ from: at, till: at + 3_600_000, rows, idle }), row = (kind, name, text = '', more) => ({ kind, name, text, ...more });
  assert.equal(sum([row('needs', 'website', 'It wants to run a command.'), row('failed', 'photos', 'It hit an error and stopped.'), row('done', 'menu', 'It opens on a phone.'), row('done', 'garden', 'Which beds?', { asks: true }), row('works', 'recipes')], 4),
    'Website needs you: it wants to run a command. Photos failed: it hit an error and stopped. Menu is done: It opens on a phone. Garden is done and asks: Which beds? Recipes is still working. Four are idle.');
  assert.equal(sum([]), 'Nothing new since 2:10.'); assert.equal(sum([], 7), 'Nothing new since 2:10.'); assert.equal(sum([row('works', 'menu'), row('works', 'website')]), 'Nothing new since 2:10. Menu and website are still working.');
  const all = sum([...Array(9)].map((_, i) => row('needs', `long name number ${i}`, 'It asks: Which of the three databases do you want to have for the new menu?')).concat([...Array(20)].map((_, i) => row('done', `job ${i}`, 'x'.repeat(100))), [...Array(6)].map((_, i) => row('works', `w${i}`))), 12);
  assert.ok(all.length <= 420, String(all.length)); assert.match(all, /^Long name number 0 needs you: it asks.* more need you\. .*are done\. Six are still working\. 12 are idle\.$/);
});

// The rules, with a pretend Claude and a clock that is moved by hand
function desk({ own = true, saved, config = {}, statuses = {} } = {}) {
  let t = new Date(2026, 11, 30, 14, 10).getTime(), n = 0; const w = { own, is: { [W]: 'idle', [M]: 'idle', [G]: 'idle', ...statuses }, more: {}, since: {}, last: {}, unguarded: new Set(), there: [W, M, G] }, boards = [], out = [], saves = [], marks = new Map(), logs = [];
  const claude = { sessions: () => ({ fresh: true, sessions: w.there.map(id => ({ id, name: { [W]: 'website', [M]: 'menu', [G]: 'garden' }[id], repo: 'r', state: 'idle', doing: '', tool: '', pid: 1, since: (w.since[id] ?? 1) / 1000, ...w.more[id], reg: { status: w.is[id], waitingFor: w.more[id]?.waitingFor || '' } })) }), status: s => w.is[s.id], turnedBack: () => false, guarded: s => !w.unguarded.has(s.id),
    mark: (s, r) => { marks.set(s.id, r); return null; }, unmark() {}, restrain() {}, restrainTyped() {}, unsure() {}, follow() {}, unfollow() {}, followAll() {}, stop: async () => 'delivered', lastAnswer: async s => w.last[s.id] || '', past: () => [], resume: async () => true, events: () => [], tidy() {},
    send: async s => { is(s.id, 'busy'); queueMicrotask(() => d.onEvent({ type: 'seen', session: s.id, id: marks.get(s.id).id })); return 'delivered'; } };
  const is = (id, status, more = {}) => { w.is[id] = status; w.since[id] = t; w.more[id] = more; };
  const d = createDesk({ claude, config: { ...settings(config), ...config }, typing: () => w.own === null ? null : { on: true, own: w.own, mode: 'act' }, publish: (topic, b) => out.push({ topic, ...b }), board: b => boards.push(b), save: s => saves.push(JSON.stringify(s)), saved, now: () => t, log: m => logs.push(m), wait: ms => new Promise(r => setTimeout(r, ms > 5000 ? 5 : 0)) });
  const look = async (ms = 1500) => { t += ms; await d.tick(); await wait(1); return boards.at(-1).calls; }, calls = async ms => (await look(ms)).list.map(c => `${c.id[0]} ${c.kind}${c.asked ? ' asked' : ''} ${c.say}: ${c.text}`);
  const stops = async (id, text, more = {}) => { t += 1000; is(id, 'idle'); w.last[id] = text; await d.onEvent({ type: 'stop', session: id, id: null, at: t, text: '', ...more }); }, type = (id, text) => { t += 10; return d.onType({ id, n: `request-${++n}`, text, age: 1 }); };
  const ha = more => { t += 1000; d.onConnection(true); d.onControl({ ts: t, enabled: true, mode: 'act', notify: 'all', ...more }); }, ask = async (text, key = 'kitchen') => { t += 1000; const id = `request-v${++n}`; await d.onRequest({ id, ts: t, text, origin: { key } }); return out.findLast(o => o.topic === 'reply' && o.id === id); };
  const card = async () => { t += 1000; await d.onTap({ do: 'missed', age: 1 }); await wait(1); return boards.at(-1).missed; };
  return { d, w, is, look, calls, stops, type, ha, ask, card, boards, out, saves, marks, logs, now: () => t, later: ms => { t += ms; } };
}
test('needs you: a session that waits, asks for a yes or failed, until it is settled anywhere', async () => {
  const d = desk(); assert.deepEqual(await d.calls(), []);
  d.is(W, 'waiting', { waitingFor: 'permission prompt', tool: 'Bash' }); assert.deepEqual(await d.calls(), ['1 waiting true: It wants to run a command.']); const { n } = d.boards.at(-1).calls.list[0]; await d.look(60_000); assert.equal(d.boards.at(-1).calls.list[0].n, n, 'the same call');
  d.is(M, 'waiting', { waitingFor: 'x', tool: 'AskUserQuestion', question: 'Which database, <b>a</b> or /srv/x/b.db?' }); assert.match((await d.calls())[1], /^2 waiting true: It asks: Which database, a or a file\?$/); d.is(W, 'idle'); d.is(M, 'busy'); assert.deepEqual(await d.calls(), [], 'answered at the PC');
  await d.d.onEvent({ type: 'error', session: G, id: null, at: d.now(), error: 'rate_limit' }); assert.deepEqual(await d.calls(), ['3 failed true: It hit an error, a usage limit, and stopped.']); d.later(1); d.is(G, 'busy'); assert.deepEqual(await d.calls(), []); d.is(G, 'idle'); assert.deepEqual(await d.calls(), [], 'and it does not come back');
  // A yes: gone with No, with a new request, but not because its five minutes are over
  const asks = async () => { await d.type(W, 'Clean up'); await d.stops(W, 'Needs yes: delete\nSpoken: Shall I delete the notes?', { id: d.marks.get(W).id, text: 'Needs yes: delete\nSpoken: Shall I delete the notes?' }); return d.calls(); };
  assert.deepEqual(await asks(), ['1 yes asked true: It asks for your yes: Shall I delete the notes?']); await d.look(301_000); assert.equal(d.boards.at(-1).calls.list.length, 1); await d.type(W, 'Leave it'); assert.deepEqual(await d.calls(), []); await d.stops(W, 'Fine.', { id: d.marks.get(W).id, text: 'Fine.' });
  await asks(); await d.d.onTap({ do: 'no', id: W, n: d.boards.at(-1).sessions[0].ask.n, age: 1 }); assert.deepEqual(await d.calls(), []);
});
test('done: every session says so, the ones that were asked here are marked, and only the state of one without its guard', async () => {
  const d = desk(); await d.look(); d.is(M, 'busy'); await d.look(); await d.stops(M, 'The menu opens on a phone now. More.'); assert.deepEqual(await d.calls(), ['2 done true: The menu opens on a phone now.']);
  await d.type(W, 'Look'); await d.stops(W, 'It is all fine here.', { id: d.marks.get(W).id, text: 'It is all fine here.' }); assert.equal((await d.calls())[0], '1 done asked true: It is all fine here.');
  d.w.unguarded.add(G); d.w.last[G] = 'Secret garden words.'; d.is(G, 'busy'); await d.look(); d.later(5); d.is(G, 'idle'); assert.equal((await d.calls())[2], '3 done true: '); d.is(G, 'waiting', { waitingFor: 'x', tool: 'AskUserQuestion', question: 'Secret?' }); assert.equal((await d.calls())[2], '3 waiting true: It waits in its terminal.'); assert.ok(!(await d.card()).rows.some(r => /secret/i.test(r.text)));
  // What is older than ten minutes calls nobody any more, and a session that ended is gone
  assert.match((await d.calls(11 * 60_000))[1], /^2 done false/); d.w.there = [W]; assert.equal((await d.calls()).length, 1);
});
test('a new start: the same calls with the same numbers, the time of the last look, and not one word on disk or in the log', async () => {
  const d = desk(); await d.look(); await d.stops(M, 'Zebra words of the menu.'); d.is(W, 'waiting', { waitingFor: 'x', question: 'Zebra?', tool: 'AskUserQuestion' }); await d.look(); const was = d.boards.at(-1).calls.list.map(c => c.n), first = await d.card(); assert.equal(first.rows.length, 2); await d.stops(G, 'Zebra again.'); assert.doesNotMatch(d.saves.join() + d.logs.join(), /zebra|website|"menu"/i);
  const e = desk({ saved: JSON.parse(d.saves.at(-1)), statuses: { [W]: 'waiting' } }); e.w.since[W] = d.w.since[W]; e.w.last[G] = 'Zebra again.'; e.later(30_000); await e.look(); assert.deepEqual(e.boards.at(-1).calls.list.map(c => c.n).slice(0, 2), was); const c = await e.card(); assert.deepEqual(c.rows.map(r => `${r.kind} ${r.name} ${r.text}`), ['needs website It has a question.', 'done garden Zebra again.'], 'the menu was told before'); assert.equal(c.since, '2:10 PM');
});
test('quiet hours and notifications without Home Assistant: from scripts/settings', async () => {
  for (const [config, waits, done, why] of [[{}, true, true, ''], [{ notify: 'attention' }, true, false, 'attention'], [{ notify: 'finished' }, false, true, 'finished'], [{ notify: 'silent' }, false, false, 'silent'], [{ quietHours: { from: '14:00', to: '15:00' } }, false, false, 'quiet'], [{ quietHours: { from: '22:00', to: '14:30' } }, false, false, 'quiet'], [{ quietHours: { from: '22:00', to: '07:00' } }, true, true, '']]) {
    const d = desk({ config }); await d.look(); d.is(W, 'waiting'); await d.stops(M, 'Fine here now.'); const c = await d.look(); assert.deepEqual([c.list[0].say, c.list[1].say, c.why], [waits, done, why], JSON.stringify(config)); }
  assert.deepEqual([settings({ notify: 'loud', quietHours: { from: 'x', to: '07:00' } }).notify, settings({ quietHours: { from: 'x', to: '07:00' } }).quietHours], ['all', null]);
});
test('scripts/settings writes them, and with Home Assistant sends you to its dashboard', () => {
  const home = join(ROOT, 'settings'), file = join(home, '.config/talk-it-done/config.json'), put = c => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(c), { mode: 0o600 }); }, run = (...args) => { const r = spawnSync(process.execPath, [join(REPO, 'scripts/settings.mjs'), ...args], { env: { HOME: home, PATH: '/nowhere' }, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr, now: JSON.parse(readFileSync(file, 'utf8')) }; };
  put({ secret: 'x' }); let r = run('--notifications', 'attention', '--quiet-hours', '22:00-07:00'); assert.equal(r.code, 0, r.text); assert.deepEqual([r.now.notify, r.now.quietHours], ['attention', { from: '22:00', to: '07:00' }]); assert.match(r.text, /Notifications +attention[^]*Quiet hours +22:00 to 07:00/); r = run('--quiet-hours', 'none'); assert.equal(r.now.quietHours, undefined);
  put({ secret: 'x', mqtt: { url: 'mqtt://x' } }); r = run('--notifications', 'silent'); assert.equal(r.code, 1); assert.match(r.text, /chosen on its dashboard/); assert.equal(r.now.notify, undefined);
});
test('with Home Assistant its settings hold; as long as it says nothing nobody can tell', async () => {
  const d = desk({ own: false, config: { notify: 'silent' } }); d.is(W, 'waiting'); let c = await d.look(); assert.deepEqual([c.list[0].say, c.why], [null, 'away']); const see = async more => { d.ha(more); const c = await d.look(); return [c.list[0].say, c.why]; };
  assert.deepEqual(await see(), [true, '']); assert.deepEqual(await see({ enabled: false }), [false, 'off']); assert.deepEqual(await see({ quietFrom: '14:00', quietTo: '15:00' }), [false, 'quiet']); assert.deepEqual(await see({ notify: 'finished' }), [false, 'finished']); assert.deepEqual(await see({ notify: 'silent' }), [false, 'silent']);
});
test('"What did I miss?" by voice: short at once, long in pieces, no use of Claude; and a board for a Show has nothing of it', async () => {
  const d = desk({ own: null }); d.ha(); await d.look(); assert.equal((await d.ask('What did I miss?')).speech, 'Nothing new since 2:10.'); d.is(M, 'busy'); await d.look(); await d.stops(M, 'The menu opens on a phone now.'); d.is(W, 'waiting', { waitingFor: 'permission prompt', tool: 'Edit' });
  assert.equal((await d.ask('Catch me up')).speech, 'Website needs you: it wants to edit a file. Menu is done: The menu opens on a phone now. One is idle.'); assert.equal((await d.ask('What happened?')).speech, 'Website needs you: it wants to edit a file. Two are idle.'); assert.equal(d.marks.size, 0, 'no session was asked');
  for (const id of [M, G]) await d.stops(id, `${'Some long words about it '.repeat(5)}are here.`); const r = await d.ask('What did I miss?'); assert.equal(r.silent, true); const a = d.out.findLast(o => o.topic === 'announce'); assert.ok(a.pieces.length > 1 && a.speak && a.speech.length <= 420, a.speech); assert.match(a.speech, /^Website needs you/);
  await d.stops(M, `${'Some long words about it '.repeat(5)}are here.`); await d.stops(G, `${'Some long words about it '.repeat(5)}are here.`); assert.match((await d.ask('What did I miss?', 'app:phone')).speech, /^Website needs you.*Garden is done/); assert.ok(d.boards.every(b => b.calls === undefined && b.missed === undefined)); await d.stops(M, 'It is green now, all of it.'); await d.d.onTap({ do: 'missed', age: 1 }); assert.equal(d.boards.at(-1).missed, undefined); assert.match((await d.ask('Catch me up')).speech, /Menu is done: It is green/, 'nor does a tap there move the time');
});
test('the hook tells of every session only that it ended, and all of one that is followed', () => {
  const state = join(ROOT, 'hook'), at = (...p) => join(state, ...p), stop = (event, more) => { spawnSync(process.execPath, [join(REPO, 'hooks/voice-hook.mjs'), event], { input: JSON.stringify({ session_id: W, hook_event_name: event, transcript_path: '/none', cwd: '/', last_assistant_message: 'Zebra', ...more }), env: { ...process.env, TALK_IT_DONE_STATE: state } }); return existsSync(at('events')) ? readdirSync(at('events')).map(f => { const e = JSON.parse(readFileSync(at('events', f), 'utf8')); rmSync(at('events', f)); return e; }) : []; };
  mkdirSync(state); assert.deepEqual(stop('Stop'), []); writeFileSync(at('follow-ends'), ''); const [e] = stop('Stop'); assert.deepEqual([e.type, e.session, e.text], ['stop', W, '']); assert.equal(stop('StopFailure', { error: 'overloaded' })[0].type, 'error'); mkdirSync(at('follow')); writeFileSync(at('follow', W), ''); assert.equal(stop('Stop')[0].text, 'Zebra');
});
test('the page of a Show has nothing of it', () => { for (const { id } of ASSISTANTS) { const show = page({}, true, id); assert.doesNotMatch(show, /showOne|window\.tapped|Notification/); assert.equal(page({}, true, id, true, false, true).replace(/window\.showOne=.*\n/, ''), show); } });

// In a real browser. What it would show and sound is written down as well as done
const SPY = `(()=>{window.shown=[];window.tones=[];const N=window.Notification;if(N){const W=function(title,o){const x=new N(title,o),r={title,body:o.body,tag:o.tag,silent:o.silent,open:true,at:Date.now()};shown.push(r);const c=x.close.bind(x);x.close=()=>{r.open=false;c()};r.click=()=>x.onclick&&x.onclick();return x};Object.defineProperty(W,'permission',{get:()=>window.no?'denied':N.permission});W.requestPermission=async()=>W.permission;window.Notification=W}
  const s=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(t){tones.push(this.frequency.value);return s.call(this,t)};for(const k of ['setTimeout','setInterval']){const real=window[k];window[k]=(f,...a)=>real(()=>{if(!window.still)f()},...a)}const p=performance.now.bind(performance);window.on=0;performance.now=()=>p()+window.on;
  window.ticks=0;const go=()=>{ticks++;setTimeout(go,100)};go()})()`;
const IN = "document.getElementById('page').contentWindow", SHOWN = 'shown.map(({title,body,open})=>title+(body?": "+body:"")+(open?"":" (gone)"))';
let homes = 0;
async function box(name = 'website', typing) {
  const home = join(ROOT, `h${++homes}`), at = (...p) => join(home, ...p), put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); }, port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
  put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64) }); put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing } }); const s = await pretendSession(home, { name }); after(s.close); let log = '';
  const start = name => { const p = spawn(process.execPath, [join(REPO, `service/src/${name}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); children.add(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); return () => new Promise(r => { p.once('exit', r); p.kill('SIGTERM'); }); };
  const dir = at('.local/state/talk-it-done/screen'), up = () => until('the page', () => new Promise(r => request({ port, host: '127.0.0.1' }, a => { a.resume(); r(a.statusCode === 200); }).on('error', () => r(false)).end())); const b = { s, port, start, up, log: () => log, state: () => readFileSync(at('.local/state/talk-it-done/state.json'), 'utf8') };
  b.screen = start('screen'); await up(); await until('its folder', () => existsSync(dir)); b.main = start('main'); await until('its report', () => existsSync(at('.local/state/talk-it-done/status.json')));
  b.browse = async (flags = []) => { writeFileSync(join(dir, 'code.json'), JSON.stringify({ hash: hash('c'.repeat(43)).toString('hex'), until: Date.now() + 60_000 })); writeFileSync(at('blank.html'), ''); return startChrome(at('blank.html'), at('chrome'), ['--window-size=1200,800', ...flags]); };
  // The page in a tab, with the spy before anything of it runs, and switched on by a real click
  b.open = async (tab, { code = true, no = false } = {}) => { await tab.send('Page.enable'); await tab.send('Browser.grantPermissions', { origin: `http://127.0.0.1:${port}`, permissions: ['notifications'] }); await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `${no ? 'window.no=true;' : ''}if(top===window)${SPY}` }); await tab.send('Page.navigate', { url: `http://127.0.0.1:${port}/${code ? `#code=${'c'.repeat(43)}` : ''}` }); await seen(tab); };
  const seen = tab => until('the board', () => tab(`!!${IN}.fed&&typeof ${IN}.showOne==='function'`).catch(() => false)); b.home = seen; return b;
}
const click = async (tab, find) => { const [x, y] = await tab(`(()=>{const r=(${find}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const on = async tab => { await click(tab, "document.querySelectorAll('#bar button')[1]"); await click(tab, "document.querySelector('.over .main')"); await until('switched on', () => tab("document.querySelectorAll('#bar button')[1].textContent==='Calls: on'")); await tab("document.querySelector('.over').close()"); };
const idle = tab => tab('window.on+=120000,1'), says = (tab, want) => until(`the notifications ${want}`, async () => JSON.stringify(await tab(SHOWN)) === JSON.stringify(want), 20_000).catch(async e => { throw new Error(`${e.message}, but ${JSON.stringify(await tab(SHOWN))}`); });

test('it calls once for each, says who and what, and goes away when it is settled; a click opens the session', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(); b.s.is('waiting', { waitingFor: 'permission prompt' }); await wait(2500); const c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await on(tab); await idle(tab); await until('the number', () => tab("document.title==='(1) Talk It Done'")); await wait(2500);
  assert.deepEqual(await tab('[shown.length,tones.length,document.title]'), [0, 0, '(1) Talk It Done'], 'from before it was opened: only the number');
  b.s.is('busy'); await until('the number goes', () => tab("document.title==='Talk It Done'")); b.s.is('waiting', { waitingFor: 'permission prompt' }); await says(tab, ['website needs you: It wants to do something that needs your approval.']); assert.deepEqual(await tab('tones'), [660, 880, 660, 880]); assert.equal(await tab('shown[0].silent'), true, 'the page makes the sound');
  // Five minutes later once more, and never again
  await tab('window.on+=301000,1'); await until('reminded', () => tab('shown.length===2')); await tab('window.on+=901000,1'); await wait(2000); assert.deepEqual(await tab('[shown.length,shown.filter(x=>x.open).length,tones.length]'), [2, 1, 8]);
  await tab('shown[1].click(),1'); await until('the session is open', async () => /The giraffe has its spots|Paint the giraffe/.test(await tab(`${IN}.document.getElementById('flow').innerText`))); await idle(tab);
  b.s.is('busy'); await until('settled', () => tab("shown.every(x=>!x.open)&&document.title==='Talk It Done'")); b.s.is('waiting', { waitingFor: 'x' }); await until('another one', () => tab('shown.length===3')); b.s.is('idle'); await until('settled at the PC', () => tab('!shown[2].open'));
  // Done, of one that nobody asked here: only when the user wants all. Then hidden words
  await b.s.says('Zebra done one.'); await wait(3000); assert.equal(await tab('shown.length'), 3); await tab("(()=>{const s=document.querySelectorAll('.over select')[1];s.value='all';s.onchange()})()"); await wait(2000); assert.equal(await tab('shown.length'), 3, 'not after the fact');
  await b.s.says('The zebra has all its stripes.'); await until('done', () => tab('shown.length===4')); assert.deepEqual(await tab('[shown[3].title,shown[3].body]'), ['website is done', 'The zebra has all its stripes.']); assert.deepEqual(await tab('tones.slice(-2)'), [784, 1047]);
  await tab("document.querySelector('.over input[type=checkbox]').click()"); assert.equal(await tab('shown[3].open'), false); await b.s.says('Secret zebra.'); await until('done again', () => tab('shown.length===5')); assert.deepEqual(await tab('[shown[4].title,shown[4].body]'), ['A session is done', '']);
  // The user is here and active: only the sound
  const n = await tab('tones.length'); await tab.send('Page.bringToFront'); await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 }); await b.s.says('Now with the user there.'); await until('the sound', () => tab(`tones.length===${n + 2}`)); await wait(500); assert.equal(await tab('shown.length'), 5); assert.doesNotMatch(b.log() + b.state(), /zebra|stripes|website/i);
});
test('nothing calls twice after a new start of the programs or a new load, nor in two tabs', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await on(tab); await idle(tab); b.s.is('waiting', { waitingFor: 'x' }); await says(tab, ['website needs you: It has a question.']);
  await Promise.all([b.screen(), b.main()]); await wait(1000); b.screen = b.start('screen'); await b.up(); b.main = b.start('main'); await b.home(tab); await wait(6000); assert.deepEqual(await tab('[shown.length,shown[0].open,tones.length,document.title]'), [1, true, 4, '(1) Talk It Done']);
  await tab.send('Page.reload'); await wait(1000); await b.home(tab); await wait(3000); assert.deepEqual(await tab('[shown.length,tones.length,document.title]'), [0, 0, '(1) Talk It Done']); assert.equal(await tab("document.querySelectorAll('#bar button')[1].textContent"), 'Calls: on', 'it stays on');
  const two = await c.open('about:blank'); await b.open(two, { code: false }); await wait(1500); await idle(two); b.s.is('busy'); await until('settled', () => two("document.title==='Talk It Done'")); b.s.is('waiting', { waitingFor: 'x' }); await until('the new tab calls', () => two('shown.length===1')); assert.equal(await tab('shown.length'), 0, 'the old one does not');
});
test('a tab behind others calls at once, also when none of its timers runs at all', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await on(tab); const other = await c.open('about:blank'); await other.send('Page.bringToFront'); await until('behind', () => tab('document.hidden'));
  // Chrome lets them run once a second, and after some minutes once a minute. Here they simply stand still
  await tab('window.still=true');
  const at = Date.now(); b.s.is('waiting', { waitingFor: 'x' }); await until('it calls', () => tab('shown.length===1'), 15_000); const took = await tab('shown[0].at') - at; assert.ok(took < 8000, `${took} ms`); t.diagnostic(`it called after ${took} ms`);
  await tab('window.on+=301000,1'); await until('it reminds, by no timer either', () => tab('shown.length===2'), 15_000);
  assert.equal(await tab("new Promise(r=>{setTimeout(()=>r('ran'),50);const c=new MessageChannel;let n=0;c.port1.onmessage=()=>++n>20000?r('still'):c.port2.postMessage(0);c.port2.postMessage(0)})"), 'still');
});
test('notifications refused: one plain line, and the sound and the number still work', { skip: noChrome, timeout: 90_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab, { no: true }); await on(tab); await idle(tab); assert.match(await tab("document.querySelector('.over p').textContent"), /does not allow this page to notify you\. The sounds and the number in the title of the tab work without it\.$/);
  b.s.is('waiting', { waitingFor: 'x' }); await until('the sound', () => tab("tones.length===4&&document.title==='(1) Talk It Done'")); assert.equal(await tab('shown.length'), 0); await tab("(()=>{const l=document.querySelector('.over input[type=range]');l.value=0;l.onchange()})()"); b.s.is('busy'); await until('settled', () => tab("document.title==='Talk It Done'")); b.s.is('waiting', { waitingFor: 'x' }); await until('the number', () => tab("document.title==='(1) Talk It Done'")); assert.equal(await tab('tones.length'), 4, 'the sounds are off');
});
test('"What did I miss?" on the page: a card, by a click and by typed words, and a click there opens the session; what a session writes is only text', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box('<img src=x onerror="parent.bad=1">website'), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await b.s.says('The menu is <img src=x onerror=parent.bad=1> ready now.'); await wait(2500); const CARD = "document.querySelectorAll('.over')[1]";
  await click(tab, "document.querySelector('#bar button')"); await until('the card', () => tab(`/ready now/.test(${CARD}.innerText)`)); assert.match(await tab(`${CARD}.innerText`), /While you were away[^]*Since \d+:\d\d [AP]M\.\s+Done/); assert.equal(await tab(`${CARD}.querySelectorAll('img').length+(window.bad||0)`), 0);
  // Also when the PC would let something through: names and words go in as text
  await click(tab, `${CARD}.querySelector('.top button')`); await tab(`document.querySelector('#bar button').click(),calls.board({calls:{why:'',list:[]},missed:{n:1,since:'<b>1</b>',idle:0,rows:[{id:'x',kind:'needs',name:'<img src=x onerror="bad=1">a',text:'<img src=x onerror="bad=1">b'}]}})`); await wait(300); assert.deepEqual(await tab(`[${CARD}.querySelectorAll('img').length,window.bad||0,${CARD}.querySelector('.job b').textContent]`), [0, 0, '<img src=x onerror="bad=1">a']); await click(tab, `${CARD}.querySelector('.top button')`); await click(tab, "document.querySelector('#bar button')"); await until('the card again', () => tab(`/Nothing new since/.test(${CARD}.innerText)`)); await click(tab, `${CARD}.querySelector('.top button')`); await b.s.says('The menu is still ready now.'); await wait(2500); await click(tab, "document.querySelector('#bar button')"); await until('and once more', () => tab(`/still ready now/.test(${CARD}.innerText)`));
  await click(tab, `${CARD}.querySelector('.job')`); await until('it is open', () => tab(`!${CARD}.open&&/ready now/.test(${IN}.document.getElementById('flow').innerText)`)); assert.equal(b.s.got.length, 0);
});
test('typed into the field of a session it opens the card and goes to nobody; with Line Rachel too', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box('website', true), c = await b.browse(['--window-size=700,900']), tab = c.first, CARD = "document.querySelectorAll('.over')[1]", F = "document.querySelector('#type textarea')"; t.after(c.close); await b.open(tab); await tab(`${IN}.tapped('look'),${IN}.hearing.push({do:'assistant',n:'line'})`); await until('Line Rachel', () => tab(`${IN}.assistant==='line'&&!!${IN}.fed`).catch(() => false)); await until('its session', () => tab(`${IN}.showOne('${W}')`).catch(() => false));
  await until('the field', () => tab("!document.getElementById('type').hidden")); await until('its colours', () => tab("document.getElementById('bar').classList.contains('line')"));
  await tab(`${F}.focus()`); await tab.send('Input.insertText', { text: 'What did I miss?' }); await click(tab, "document.querySelector('#type .go')"); await until('the card', () => tab(`${CARD}.open&&/Nothing new since/.test(${CARD}.innerText)`)); assert.deepEqual([await tab(`${F}.value`), b.s.got.length], ['', 0]);
});
