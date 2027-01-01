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
  for (const t of ['What did I miss?', 'Computer, what did I miss', 'what have I missed while I was away', 'So what did I miss?', "What'd I miss?", 'Have I missed anything?', 'Catch me up.', 'Please catch me up', 'did I miss anything', 'Did I miss something?']) assert.equal(parse(t).kind, 'missed', t);
  for (const t of ['What happened?', 'So what happened?', 'Okay what happened', 'What has happened?', "What's happened?", 'What happened today?', 'What happened so far', 'what happened while I was gone', 'What happened since last time?', 'What happened with the tests?', 'What did I miss in this file?', 'Catch me up on the menu', 'what happened to the footer']) assert.equal(parse(t).kind, 'prompt', t);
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
  const at = new Date(2026, 11, 30, 14, 10).getTime(), sum = (rows, idle = 0) => tell({ from: at, till: at + 3_600_000, rows, idle }).speech, row = (kind, name, text = '', more) => ({ kind, name, text, ...more });
  assert.equal(sum([row('needs', 'website', 'It wants to run a command.'), row('failed', 'photos', 'It hit an error and stopped.'), row('done', 'menu', 'It opens on a phone.'), row('done', 'garden', 'Which beds?', { asks: true }), row('works', 'recipes')], 4),
    'Website needs you: it wants to run a command. Photos failed: it hit an error and stopped. Menu is done: It opens on a phone. Garden is done and asks: Which beds? Recipes is still working. Four are idle.');
  assert.equal(sum([]), 'Nothing new since 2:10.'); assert.equal(sum([], 7), 'Nothing new since 2:10.'); assert.equal(sum([row('works', 'menu'), row('works', 'website')]), 'Nothing new since 2:10. Menu and website are still working.');
  const all = sum([...Array(9)].map((_, i) => row('needs', `long name number ${i}`, 'It asks: Which of the three databases do you want to have for the new menu?')).concat([...Array(20)].map((_, i) => row('done', `job ${i}`, 'x'.repeat(100))), [...Array(6)].map((_, i) => row('works', `w${i}`))), 12);
  assert.ok(all.length <= 420, String(all.length)); assert.match(all, /^Long name number 0 needs you: it asks.* more need you\. .*are done\. Six are still working\. 12 are idle\.$/);
});

test('a secret with its name before it is not in a notification, and a plain sentence about one stays as it is', () => {
  const word = 'hunter2';
  for (const t of [`DB_PASSWORD=${word} is in the file.`, `export GITHUB_TOKEN="${word} and more"`, `MY_API_KEY: ${word}`, `dbPassword = ${word};`, `"db_password": "${word}"`, `Set \`SECRET_KEY=${word}\` there.`, `AWS_SECRET_ACCESS_KEY=${word}`, `PASSWORD_PROD=${word}`, `--token=${word}`, `passwd: ${word}`, `PGPASSWORD=${word}`,
    `Password for admin: ${word}`, `password for the admin user is ${word}`, `Password (admin): ${word}`, `The password is ${word}`, `The password is now ${word}.`, `The password is: ${word}`, `**Password:** ${word}`, `I changed the password to ${word}.`]) { const s = gist(t).text; assert.ok(!s.includes(word) && !s.includes('and more'), `${t} -> ${s}`); assert.match(s, /something private/, t); }
  for (const t of ['The password field is empty.', 'I changed the token check.', 'The password is wrong.', 'The token is expired.', 'The secret is stored in the vault.', 'I added a token to the header.', 'The password for the site is missing.', 'It used 1200 tokens: fine.', 'The API key check runs first.', 'A secret of the garden: water it early.', 'Password reset works again.', 'The password must have ten signs.', 'The test of the token parser is green.', 'It asks for the password twice.']) assert.equal(gist(t).text, t);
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
  const card = async () => { t += 1000; await d.onTap({ do: 'missed', age: 1 }); await wait(1); return boards.at(-1).missed; }, shown = m => d.onTap({ do: 'shown', n: m.n, age: 1 });
  return { d, w, is, look, calls, stops, type, ha, ask, card, shown, boards, out, saves, marks, logs, now: () => t, later: ms => { t += ms; } };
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
  const d = desk(); await d.look(); await d.stops(M, 'Zebra words of the menu.'); d.is(W, 'waiting', { waitingFor: 'x', question: 'Zebra?', tool: 'AskUserQuestion' }); await d.look(); const was = d.boards.at(-1).calls.list.map(c => c.n), first = await d.card(); assert.equal(first.rows.length, 2); await d.shown(first); await d.stops(G, 'Zebra again.'); assert.doesNotMatch(d.saves.join() + d.logs.join(), /zebra|website|"menu"/i);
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
  assert.equal((await d.ask('Catch me up')).speech, 'Website needs you: it wants to edit a file. Menu is done: The menu opens on a phone now. One is idle.'); assert.equal((await d.ask('What did I miss?')).speech, 'Website needs you: it wants to edit a file. Two are idle.'); assert.equal(d.marks.size, 0, 'no session was asked');
  for (const id of [M, G]) await d.stops(id, `${'Some long words about it '.repeat(5)}are here.`); const r = await d.ask('What did I miss?'); assert.equal(r.silent, true); const a = d.out.findLast(o => o.topic === 'announce'); assert.ok(a.pieces.length > 1 && a.speak && a.speech.length <= 420, a.speech); assert.match(a.speech, /^Website needs you/);
  await d.stops(M, `${'Some long words about it '.repeat(5)}are here.`); await d.stops(G, `${'Some long words about it '.repeat(5)}are here.`); assert.match((await d.ask('What did I miss?', 'app:phone')).speech, /^Website needs you.*Garden is done/); assert.ok(d.boards.every(b => b.calls === undefined && b.missed === undefined)); await d.stops(M, 'It is green now, all of it.'); await d.d.onTap({ do: 'missed', age: 1 }); assert.equal(d.boards.at(-1).missed, undefined); assert.match((await d.ask('Catch me up')).speech, /Menu is done: It is green/, 'nor does a tap there move the time');
});
// Website asked for a yes to a delete, then menu ended with a plain question, and garden is the one that is spoken to
const QUESTION = 'Needs yes: delete\nSpoken: Shall I delete the notes?', BLUE = 'Shall I use blue for the menu?', LONG = 'The menu has new colours, and I tried them on a phone, on a tablet and on a wide screen, one after the other. All of the pages are readable with them, also at night. ';
async function open2(key, { blue = BLUE, own = null, hears = true } = {}) {
  const d = desk({ own }); d.ha(); await d.look(); const last = () => d.out.findLast(o => o.topic === 'announce'), plays = (a = last(), some = a.pieces) => some.forEach((_, piece) => d.d.onEar({ ts: d.now(), key, state: 'idle', reading: a.reading, piece }));
  await d.ask('Tell website to clean up', key); await d.stops(W, QUESTION, { id: d.marks.get(W).id, text: QUESTION }); const first = last(); if (hears) plays(first); await d.stops(M, blue); await d.ask('Switch to garden', key); const n = d.marks.size;
  return { ...d, plays, last, first, yes: async () => { d.later(1000); return (await d.ask('Yes', key)).speech; }, sure: () => d.marks.get(W).sure, sent: id => d.marks.size > n && d.marks.has(id) };
}
for (const [where, key] of [['an Echo', 'kitchen'], ['a phone', 'app:phone']]) test(`after a summary a yes goes to no question that was not said again by the one that asks it: on ${where}`, async () => {
  // The last question was the one of menu. Its first yes repeats it, the second one goes there, and the delete is still not allowed
  const d = await open2(key), s = (await d.ask('What did I miss?', key)).speech; assert.equal(s, 'Website needs you: it asks for your yes: Shall I delete the notes? Menu is done and asks: Shall I use blue for the menu? One is idle.');
  assert.equal(await d.yes(), 'Menu asked: Shall I use blue for the menu? If you mean that, wake me and say yes once more.'); assert.equal(d.sure(), undefined); assert.ok(!d.sent(M)); assert.equal(await d.yes(), 'Sent to menu.'); assert.ok(d.sent(M)); assert.equal(d.sure(), undefined); assert.equal(d.marks.get(M).sure, undefined); assert.ok(!d.marks.has(G));
  // Then one more is for the delete, and that is said first too
  assert.equal(await d.yes(), 'Website asked: Shall I delete the notes? If you mean that, wake me and say yes once more.'); assert.equal(d.sure(), undefined); assert.equal(await d.yes(), 'Sent to website.'); assert.deepEqual(d.sure(), ['delete']);
  // Only one question in it, and it is for a yes
  const one = await open2(key, { blue: 'The menu is blue now, all of it.' }); await one.ask('What did I miss?', key); assert.match(await one.yes(), /^Website asked: Shall I delete the notes\? If you mean that/); assert.equal(one.sure(), undefined); await one.yes(); assert.deepEqual(one.sure(), ['delete']);
  // Its five minutes are over: nothing goes to garden, and the question comes back from website itself
  const late = await open2(key, { blue: 'The menu is blue now, all of it.' }); late.later(301_000); late.ha(); await late.ask('What did I miss?', key); await late.yes(); assert.equal(late.sure(), undefined); assert.ok(!late.marks.has(G)); if (key === 'kitchen') { assert.match(late.last().speech, /^Website asked: Shall I delete the notes\?/); late.plays(); } assert.equal(await late.yes(), 'Sent to website.'); assert.deepEqual(late.sure(), ['delete']);
  // Anything else in between, and the yes is for what it was before; the delete still has to be said again
  const other = await open2(key); await other.ask('What did I miss?', key); await other.ask('What are you working on?', key); assert.match(await other.yes(), /^Website asked/); assert.equal(other.sure(), undefined);
  // What waits in a terminal can only be answered there, and what moved on gets no yes
  const at = await open2(key, { blue: 'The menu is blue now.' }); at.is(W, 'waiting', { waitingFor: 'permission prompt', tool: 'Bash' }); await at.ask('What did I miss?', key); assert.match(await at.yes(), /^Website is waiting for you at the PC.*Nothing was sent\.$/); assert.ok(!at.marks.has(G));
  const on = await open2(key); await on.ask('What did I miss?', key); on.w.last[M] = 'It is green now.'; assert.equal(await on.yes(), 'Menu has gone on since it asked that, so your yes was not sent.'); assert.ok(!on.sent(M));
});
for (const key of ['app:phone', 'kitchen']) test(`a yes after another session was read out goes to no older question: ${key}`, async () => {
  for (const words of ['The menu is blue now, all of it.', BLUE]) {
    const d = await open2(key, { blue: words }); await d.ask('Switch to menu', key); const r = await d.ask('Read your last response', key); if (key === 'kitchen') d.plays(); else assert.ok(r.speech.includes(words)); assert.equal(await d.yes(), 'Website asked: Shall I delete the notes? If you mean that, wake me and say yes once more.'); assert.equal(d.sure(), undefined); assert.equal(await d.yes(), 'Sent to website.'); assert.deepEqual(d.sure(), ['delete']);
  }
});
test('the same after a long summary in pieces, and when the first question is spoken only after the summary was asked for', async () => {
  const d = await open2('kitchen', { blue: `Spoken: ${LONG.slice(0, 108)}, ${BLUE.toLowerCase()}` }); d.is(G, 'waiting', { waitingFor: 'x', tool: 'AskUserQuestion', question: LONG.slice(0, 130) }); assert.equal((await d.ask('What did I miss?')).silent, true); assert.ok(d.last().pieces.length > 1); d.plays(); assert.match(await d.yes(), /^Menu asked: /); assert.equal(d.sure(), undefined); assert.ok(!d.sent(M));
  const e = await open2('kitchen', { blue: `Spoken: ${LONG.slice(0, 108)}, ${BLUE.toLowerCase()}`, hears: false }); e.is(G, 'waiting', { waitingFor: 'x', tool: 'AskUserQuestion', question: LONG.slice(0, 130) }); await e.ask('What did I miss?'); const sum = e.last(); e.plays(e.first); e.plays(sum); assert.match(await e.yes(), /^Menu asked: /); assert.equal(e.sure(), undefined);
});
test('the same after the card on the page: a yes to an Echo is asked again, and one that is typed allows nothing', async () => {
  const d = await open2('kitchen', { own: false }); const m = await d.card(); assert.deepEqual(m.rows.map(r => r.name), ['website', 'menu']); assert.match(await d.yes(), /^Menu asked: /); assert.equal(d.sure(), undefined);
  await d.card(); await d.type(W, 'Yes'); assert.equal(d.sure(), undefined); assert.equal(d.w.is[W], 'idle', 'it was not sent'); assert.match(d.boards.at(-1).sessions.find(s => s.id === W).ask.text, /Shall I delete the notes\?/, 'its button stands under its own question');
});
test('the news of a summary is told only when the card stood on the page; by voice it is when it is said', async () => {
  const d = desk(); await d.look(); await d.stops(M, 'The menu opens on a phone now.'); const a = await d.card(), b = await d.card(); assert.deepEqual([a.rows.length, b.rows.length], [1, 1], 'nobody saw the first one'); for (const n of ['x', undefined, b.n + 1]) await d.d.onTap({ do: 'shown', n, age: 1 }); assert.equal((await d.card()).rows.length, 1, 'no summary had that number');
  // The first of two that came close together was the one that stood there: its news is told, and what came after it is not
  await d.stops(G, 'The garden is green now.'); await d.card(); await d.shown(b); assert.deepEqual((await d.card()).rows.map(r => r.name), ['garden']); await d.shown(await d.card()); assert.equal((await d.card()).rows.length, 0); const e = desk({ own: false }); e.ha(); await e.look(); await e.stops(M, 'The menu opens on a phone now.'); await e.ask('What did I miss?'); assert.equal((await e.card()).rows.length, 0);
});
test('a second prompt right after the first is another call, with its own number and words', async () => {
  const d = desk(); d.is(W, 'waiting', { waitingFor: 'permission prompt', tool: 'Bash' }); await d.look(); const n = d.boards.at(-1).calls.list[0].n; d.later(700); d.is(W, 'waiting', { waitingFor: 'x', tool: 'AskUserQuestion', question: 'Which colour?' }); assert.deepEqual(await d.calls(), ['1 waiting true: It asks: Which colour?']); const m = d.boards.at(-1).calls.list[0].n; assert.notEqual(m, n);
  await d.look(9 * 60_000); assert.equal(d.boards.at(-1).calls.list[0].n, m); assert.equal(d.boards.at(-1).calls.list[0].say, true); await d.look(2 * 60_000); d.later(500); d.is(W, 'waiting', { waitingFor: 'x' }); assert.equal((await d.look()).list[0].say, true, 'and its own ten minutes');
});
test('a wait that began in quiet hours may call when they end, for ten minutes, also after a sleep or with Home Assistant away in between; one from before them, and what is done, does not', async () => {
  const see = c => c.list.map(x => `${x.id[0]} ${x.say} ${x.quiet}`), min = 60_000, quietHours = { from: '14:15', to: '22:00' };      // it is 14:10
  const d = desk({ config: { quietHours } }); d.is(G, 'waiting', { waitingFor: 'x' }); assert.deepEqual(see(await d.look()), ['3 true false']); d.later(10 * min); d.is(W, 'waiting', { waitingFor: 'x' }); await d.stops(M, 'Fine here now.'); assert.deepEqual(see(await d.look()), ['1 false true', '2 false false', '3 false false']); d.later(6 * 60 * min); assert.deepEqual(see(await d.look())[0], '1 false true');
  d.later(3 * 60 * min); assert.deepEqual(see(await d.look()), ['1 true false', '2 false false', '3 false false'], 'the end was slept over'); assert.equal(see(await d.look(9 * min))[0], '1 true false'); assert.equal(see(await d.look(2 * min))[0], '1 false false');
  const e = desk({ own: false }), hours = { quietFrom: '14:00', quietTo: '14:30' }; e.ha(hours); e.is(W, 'waiting', { waitingFor: 'x' }); assert.deepEqual(see(await e.look()), ['1 false true']); e.later(25 * min); assert.deepEqual(see(await e.look()), ['1 false false'], 'nobody can tell'); e.ha(hours); assert.deepEqual(see(await e.look()), ['1 true false']);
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
test('switched off or hidden in one tab, it counts at once in every other one', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await on(tab); await idle(tab); const two = await c.open('about:blank'); await b.open(two, { code: false }); await wait(1500); await idle(two); await until('the first tab has lost the page', () => tab("/open in another tab/.test(document.getElementById('says').textContent)"));
  // The one in front calls, and the settings are changed in the other one
  b.s.is('waiting', { waitingFor: 'x' }); await says(two, ['website needs you: It has a question.']); const HIDE = "document.querySelector('.over input[type=checkbox]')"; await tab(`${HIDE}.click()`); await says(two, ['website needs you: It has a question. (gone)']); b.s.is('busy'); await until('settled', () => two("document.title==='Talk It Done'")); b.s.is('waiting', { waitingFor: 'x' }); await until('without names and words', () => two("shown.length===2&&shown[1].title==='A session needs you'&&!shown[1].body"));
  await tab("document.querySelector('.over .main').click()"); await until('off there too', () => two("document.querySelectorAll('#bar button')[1].textContent==='Calls: off'&&!shown[1].open&&document.title==='Talk It Done'")); b.s.is('busy'); await wait(2500); const n = await two('tones.length'); b.s.is('waiting', { waitingFor: 'x' }); await wait(3500); assert.deepEqual(await two('[shown.length,tones.length]'), [2, n]);
  // A change there keeps what was changed here. And without any word from the other tab it is read before a call
  await two("(()=>{const s=document.querySelectorAll('.over select')[1];s.value='all';s.onchange()})()"); assert.deepEqual(await two("(({on,hide,done})=>[on,hide,done])(JSON.parse(localStorage.getItem('talk-it-done-calls')))"), [false, true, 'all']); await until('the tab without the page has it too', () => tab("document.querySelectorAll('.over select')[1].value==='all'"), 5000);
  await two("(()=>{localStorage.setItem('talk-it-done-calls',JSON.stringify({on:true,hide:false}));const s=document.querySelectorAll('.over select')[1];s.value='asked';s.onchange()})()"); assert.deepEqual(await two("(({on,hide,done})=>[on,hide,done])(JSON.parse(localStorage.getItem('talk-it-done-calls')))"), [true, false, 'asked']); await two("localStorage.setItem('talk-it-done-calls',JSON.stringify({on:true,hide:false,loud:20})),1"); b.s.is('busy'); await wait(2500); b.s.is('waiting', { waitingFor: 'x' }); await until('read again', () => two("shown.length===3&&shown[2].title==='website needs you'"));
});
test('a wait from quiet hours calls once when they end, and a second prompt right after the first calls anew', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await on(tab); await idle(tab); await until('its boards', () => tab("typeof calls.board==='function'")); b.s.is('waiting', { waitingFor: 'permission prompt' }); await until('the first', () => tab('shown.length===1')); b.s.is('busy'); await wait(100); b.s.is('waiting', { waitingFor: 'x' }); await says(tab, ['website needs you: It wants to do something that needs your approval. (gone)', 'website needs you: It has a question.']); assert.equal(await tab('tones.length'), 8);
  // Boards as the PC sends them, one after the other, without those of the PC in between
  const board = (say, quiet, n = 'wait-9') => tab(`(()=>{window.real||=calls.board;calls.board({calls:{why:'',list:[{n:'${n}',id:'q',kind:'waiting',name:'garden',asked:false,text:'It has a question.',at:1,say:${say},quiet:${quiet}}]}});return shown.length})()`); await b.screen(); await wait(300);
  assert.deepEqual([await board(false, true), await board(false, true), await board(null, false), await board(true, false), await board(true, false), await board(false, false), await board(true, false)], [2, 2, 2, 3, 3, 3, 3]); assert.equal(await tab("shown[2].title"), 'garden needs you'); assert.deepEqual([await board(false, false, 'wait-10'), await board(true, false, 'wait-10')], [3, 3], 'switched on later is no reason'); b.screen = b.start('screen');
});
test('a double click on "What did I miss?" leaves the card open, and closed at once it is no news told', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await b.browse(), tab = c.first; t.after(c.close); await b.open(tab); await b.s.says('The menu is ready now.'); await wait(2500); const CARD = "document.querySelectorAll('.over')[1]", ASK = "document.querySelector('#bar button')", [x, y] = await tab(`(()=>{const r=${ASK}.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
  const press = async () => { for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  await press(); await wait(120); await press(); await until('the news', () => tab(`${CARD}.open&&/ready now/.test(${CARD}.innerText)`)); await tab(`${CARD}.close()`); await wait(2500);
  await press(); await until('still news', () => tab(`${CARD}.open&&/ready now/.test(${CARD}.innerText)`)); await wait(2500); await press(); await until('a click beside it closes it', () => tab(`!${CARD}.open`)); await press(); await until('and now it was told', () => tab(`/Nothing new since/.test(${CARD}.innerText)`));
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
  await click(tab, `${CARD}.querySelector('.top button')`); await tab(`document.querySelector('#bar button').click(),calls.board({calls:{why:'',list:[]},missed:{n:1,since:'<b>1</b>',idle:0,rows:[{id:'x',kind:'needs',name:'<img src=x onerror="bad=1">a',text:'<img src=x onerror="bad=1">b'}]}})`); await wait(300); assert.deepEqual(await tab(`[${CARD}.querySelectorAll('img').length,window.bad||0,${CARD}.querySelector('.job b').textContent]`), [0, 0, '<img src=x onerror="bad=1">a']); await click(tab, `${CARD}.querySelector('.top button')`); await click(tab, "document.querySelector('#bar button')"); await until('told only once it stood there', () => tab(`/ready now/.test(${CARD}.innerText)`)); await wait(2500); await click(tab, `${CARD}.querySelector('.top button')`); await click(tab, "document.querySelector('#bar button')"); await until('the card again', () => tab(`/Nothing new since/.test(${CARD}.innerText)`)); await click(tab, `${CARD}.querySelector('.top button')`); await b.s.says('The menu is still ready now.'); await wait(2500); await click(tab, "document.querySelector('#bar button')"); await until('and once more', () => tab(`/still ready now/.test(${CARD}.innerText)`));
  await click(tab, `${CARD}.querySelector('.job')`); await until('it is open', () => tab(`!${CARD}.open&&/ready now/.test(${IN}.document.getElementById('flow').innerText)`)); assert.equal(b.s.got.length, 0);
});
test('typed into the field of a session it opens the card and goes to nobody; with Line Rachel too', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box('website', true), c = await b.browse(['--window-size=700,900']), tab = c.first, CARD = "document.querySelectorAll('.over')[1]", F = "document.querySelector('#type textarea')"; t.after(c.close); await b.open(tab); await tab(`${IN}.tapped('look'),${IN}.hearing.push({do:'assistant',n:'line'})`); await until('Line Rachel', () => tab(`${IN}.assistant==='line'&&!!${IN}.fed`).catch(() => false)); await until('its session', () => tab(`${IN}.showOne('${W}')`).catch(() => false));
  await until('the field', () => tab("!document.getElementById('type').hidden")); await until('its colours', () => tab("document.getElementById('bar').classList.contains('line')"));
  await tab(`${F}.focus()`); await tab.send('Input.insertText', { text: 'What did I miss?' }); await click(tab, "document.querySelector('#type .go')"); await until('the card', () => tab(`${CARD}.open&&/Nothing new since/.test(${CARD}.innerText)`)); assert.deepEqual([await tab(`${F}.value`), b.s.got.length], ['', 0]);
  for (const [words, own] of [['Did I miss anything?', true], ['Computer, what did I miss?', true], ['What\u2019d I miss today', true], ['What did I miss in the tests?', false], ['Did I miss anything in the footer?', false]]) { await tab(`${CARD}.close()`); assert.deepEqual(await tab(`[calls.typed(${JSON.stringify(words)}),${CARD}.open]`), [own, own], words); }
});
