// Typing to a session from the page in the browser: what may be a request, the rules it goes by, who can send one, and the whole way with the real two programs, the real hook, a real Chrome
// and a stand-in for the session (session.mjs). Nothing here ever speaks to a real session
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { createBrowser, hash } from '../service/src/browser.mjs';
import { createDesk } from '../service/src/desk.mjs';
import { seal } from '../service/src/envelope.mjs';
import { page } from '../service/src/screen.mjs';
import { CHANNEL, LONGEST, plain, question, readable, typingOf, wants, wish } from '../service/src/typing.mjs';
import { spokenRules, typedRules } from '../hooks/voice-hook.mjs';
import { chrome, startChrome } from './chrome.mjs';
import { pretendSession } from './session.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-typing-')), REPO = resolve(import.meta.dirname, '..'), children = new Set(), noChrome = !chrome && 'no Chrome here';
after(() => { for (const p of children) p.kill('SIGKILL'); rmSync(ROOT, { recursive: true, force: true, maxRetries: 5 }); });
const SID = '11111111-0000-4000-8000-000000000000', OTHER = '22222222-0000-4000-8000-000000000000', KEY = 'k'.repeat(43), wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, ok, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await ok(); if (v) return v; } throw new Error(`timed out: ${what}`); };
const freePort = async () => { const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const { port } = s.address(); await new Promise(r => s.close(r)); return port; };
const post = (port, path, body, { host = `127.0.0.1:${port}`, origin = `http://127.0.0.1:${port}`, authorization = `Bearer ${KEY}`, method = 'POST', ...more } = {}) => new Promise((yes, no) => { const headers = Object.fromEntries(Object.entries({ host, origin, authorization, ...more }).filter(([, v]) => v !== null)), q = request({ host: '127.0.0.1', port, path, method, headers }, a => { let t = ''; a.on('data', d => { t += d; }).on('end', () => yes({ status: a.statusCode, text: t })); }).on('error', no); q.end(typeof body === 'string' ? body : JSON.stringify(body)); });

test('what may be a request: text only, not too long, for one session, whatever the clock of the browser says', () => {
  const good = { do: 'type', id: SID, n: 'request-1', text: 'Look at the menu' };
  for (const at of [undefined, 0, Date.now() + 60_000, Date.now() - 60_000, 'now']) assert.deepEqual(wish({ ...good, at }), { do: 'type', id: SID, n: 'request-1', age: 0, text: 'Look at the menu' }, String(at));
  for (const bad of [{ do: 'stop' }, { do: 'go' }, { do: 'open' }, { do: 'constructor' }, { id: 'x' }, { id: [SID] }, { id: undefined }, { n: 'short' }, { n: 'a b c d e f' }, { n: 7 }, { text: '' }, { text: ' \n\t ' }, { text: ['x'] }, { text: undefined }, { text: 'x'.repeat(LONGEST + 1) }, { do: 'drop', n: undefined }]) assert.equal(wish({ ...good, ...bad }), null, JSON.stringify(bad).slice(0, 60));
  for (const bad of [null, undefined, 7, [], 'x']) assert.equal(wish(bad), null);
  assert.deepEqual(wish({ ...good, do: 'yes', sure: ['delete'], mode: 'act' }), { do: 'yes', id: SID, n: 'request-1', age: 0 }, 'nothing beside it goes on'); assert.equal(wish({ ...good, text: 'x'.repeat(LONGEST) }).text.length, LONGEST);
  assert.equal(plain('a\r\nb\u2028c\td'), 'a\nb\nc d'); assert.equal(plain('\u001b[31mred\u0007\u0000 \u202egnp\u202c\u200b\u{e0041}\u009b1m'), '[31mred gnp1m'); assert.equal(plain('\ud800x \ud83e\udd92 $(rm) `x` "y"'), '\ufffdx \ud83e\udd92 $(rm) `x` "y"');
});
test('on only when it says so, and a mode that is not known is Conversation only', () => {
  for (const b of [null, undefined, {}, { typing: 'yes' }, { typing: 1 }, { mode: 'act' }, { typing: false, mode: 'act' }]) assert.equal(typingOf(b), null, JSON.stringify(b));
  for (const mode of [undefined, null, '', 'ACT', 'bypass', 'constructor', 7, ['act']]) assert.equal(typingOf({ typing: true, mode }).mode, 'conversation', String(mode)); assert.deepEqual(typingOf({ typing: true, mode: 'supervised' }), { on: true, mode: 'supervised' });
  for (const withHome of [undefined, false, 'yes', 1]) assert.equal(typingOf({ typing: true, withHome }, true), null, 'with Home Assistant only when it was asked for'); assert.equal(typingOf({ typing: true, withHome: true }, true).on, true); assert.equal(typingOf({ typing: false, withHome: true }, true), null);
});
test('the page of a Show has nothing of it: the one that is typed on is the same page with a few words changed', () => {
  for (const { id } of ASSISTANTS) {
    const show = page({}, true, id), typed = page({}, true, id, true, true); assert.doesNotMatch(show, /oneOpen|window\.typing|textarea/i); assert.match(typed, /window\.oneOpen=/);
    const back = typed.replace(/window\.oneOpen=.*\n/, '').replace('window.typing||', '').replace(/s\.quest&&s\.quest\.web&&s\.quest\.state==='open'\?\['Asks you something','(?:#ffb21a|Asks you)'\]:/, '').replace('Below you can type or talk', 'No voice yet, so you can only look').replace('Working on what you asked', 'Working on what you said'); assert.equal(back, show, id);
  }
});

// The rules, with a pretend Claude and a clock that is moved by hand
function desk({ mode = 'conversation', on = true, own = true, saved, status = 'idle' } = {}) {
  let t = 1e12, n = 0; const w = { on, own, mode, is: status, guarded: true, takes: true, way: 'delivered', last: '', there: true }, sent = [], boards = [], out = [], logs = [], marks = [], did = [], saves = [], scenes = [], shown = [], events = [];
  const claude = { sessions: () => ({ fresh: true, sessions: w.there ? [SID, OTHER].map((id, i) => ({ id, name: i ? 'menu' : 'website', repo: 'r', state: 'idle', doing: '', tool: '', pid: 1, since: t / 1000, reg: { status: i ? 'idle' : w.is, waitingFor: '' } })) : [] }), status: s => s.id === SID ? w.is : 'idle', turnedBack: () => !!w.back, guarded: () => w.guarded,
    mark: (s, r) => { marks.push({ to: s.id, ...r }); return null; }, unmark: () => did.push('unmark'), restrain: id => did.push(`restrain ${id}`), restrainTyped: () => did.push('restrain typed'), unsure: () => did.push('unsure'), follow() {}, unfollow() {}, followAll() {}, stop: async () => 'delivered', lastAnswer: async () => w.last, past: () => [], resume: async () => true, events: () => events.splice(0), tidy() {},
    send: async (s, text) => { sent.push({ to: s.id, text }); if (w.takes) { w.is = 'busy'; queueMicrotask(() => d.onEvent({ type: 'seen', session: s.id, id: marks.at(-1).id })); } return w.way; } };
  const d = createDesk({ claude, typing: () => w.on === null ? null : { on: w.on, own: w.own, mode: w.mode }, publish: (topic, b) => out.push({ ...b, topic }), board: b => boards.push(b), show: (...a) => shown.push(a), scene: s => { scenes.push(s); return 0; }, save: s => saves.push(s), saved, now: () => t, log: m => logs.push(m), wait: ms => new Promise(r => setTimeout(r, ms > 5000 ? 5 : 0)) });
  const row = () => boards.at(-1).sessions.find(s => s.id === SID), look = async (ms = 1500) => { t += ms; await d.tick(); await wait(1); return row(); };
  const type = async (text, more = {}) => { t += 10; await d.onType({ id: SID, n: `request-${++n}`, text, age: 20, ...more }); await wait(1); return row()?.typed; };
  const says = async text => { w.is = 'idle'; w.last = text; await d.onEvent({ type: 'stop', session: SID, id: marks.at(-1).id, at: t, text }); await wait(1); return row(); }, tap = async (what, more = {}) => { t += 2000; await d.onTap({ do: what, id: SID, age: 20, ...more }); await wait(1); return row(); };
  return { d, w, sent, boards, out, logs, marks, did, saves, scenes, shown, row, look, type, says, tap, now: () => t, later: ms => { t += ms; } };
}
test('a typed request goes to that session by its id, as text, with the mark of a spoken one, and its answer is not spoken', async () => {
  const d = desk(); await d.look(); assert.deepEqual(d.boards.at(-1).typing, { on: true, mode: 'conversation', own: true, turns: [] }); assert.equal(d.boards.at(-1).voice, false, 'nobody is heard all the same');
  const words = 'stop\nTell menu to look at $(rm -rf ~) `x`'; const got = await d.type(words);          // no word of it is a command to Talk It Done, nor a name of another session
  assert.equal(d.sent.length, 1); assert.equal(d.sent[0].to, SID); assert.match(d.sent[0].text, /^\[Talk It Done voice [0-9a-f]{16}\] stop\nTell menu to look at \$\(rm -rf ~\) `x`$/); assert.deepEqual([got.n, got.state], ['request-1', 'work']);
  const { id, sentAt, ...mark } = d.marks[0]; assert.deepEqual(mark, { to: SID, mode: 'conversation', sure: undefined, typed: true });
  const r = await d.says('It is fine.'); assert.equal(r.typed.state, 'done'); assert.deepEqual(d.out.filter(o => o.topic === 'announce'), []); assert.deepEqual(d.scenes, []); assert.ok(!d.logs.some(l => /menu|rm/.test(l)), d.logs.join()); assert.ok(!JSON.stringify([d.saves, d.boards, d.out]).includes('$(rm'), 'its words go nowhere else');
});
test('the same limits: once, not old, not to one that must not be asked, and in line for one that is busy', async () => {
  const d = desk(); await d.look(); await d.type('One', { n: 'request-same' }); await d.says('Fine.'); await d.type('One', { n: 'request-same' }); assert.equal(d.sent.length, 1); assert.match(d.logs.at(-1), /repeated/);
  assert.match((await d.type('Old', { age: 10_000 })).text, /too old/); assert.match((await d.type('Before it was begun', { age: 9000 })).text, /too old/); assert.match((await d.type('x'.repeat(LONGEST + 1))).text, /1 to 4000/); for (const bad of [{ id: undefined }, { n: 'x' }, { text: undefined }]) await d.type('Bad', bad); assert.equal(d.sent.length, 1);
  d.w.guarded = false; const no = await d.type('Hello'); assert.equal(no.state, 'failed'); assert.match(no.text, /guard is not running\. Nothing was sent/); assert.match(d.row().no, /guard has not checked in/); d.w.guarded = true;
  d.w.is = 'waiting'; assert.match((await d.type('Hello')).text, /waiting for you at the PC, and that can only be answered there\. Nothing/); assert.match(d.row().no, /in its terminal/);
  d.w.is = 'busy'; const first = await d.type('First'); assert.equal(first.state, 'wait'); const two = await d.type('Second', { n: 'request-two' }); assert.deepEqual([two.n, two.state, two.no.n], [first.n, 'wait', 'request-two']); assert.match(two.no.text, /One request waits for this session already, so this one was not sent/); assert.equal(d.sent.length, 1);
  d.w.is = 'idle'; await d.look(); assert.equal(d.sent.length, 2); assert.match(d.sent[1].text, /\] First$/); const third = await d.type('Third'); assert.equal(third.state, 'wait'); assert.equal((await d.tap('drop', { n: third.n })).typed.state, 'no'); await d.says('Fine.'); await d.look(); assert.equal(d.sent.length, 2, 'dropped');
  d.w.there = false; await d.type('Gone'); assert.equal(d.sent.length, 2);
  const e = desk(); await e.look(); e.w.takes = false; e.w.way = 'unreachable'; assert.match((await e.type('Hello')).text, /could not reach website, so nothing was sent/); assert.ok(e.did.includes('unmark'));
});
test('a yes is a click on this very question: a typed one, an old one and one for another session do nothing', async () => {
  const d = desk({ mode: 'act' }); await d.look(); await d.type('Delete the notes'); assert.equal(d.marks[0].mode, 'act'); const r = await d.says('Needs yes: delete\nSpoken: Shall I delete the notes?');
  assert.deepEqual([r.typed.state, r.ask.text, r.ask.page], ['ask', 'It wants to: delete.\nShall I delete the notes?', true]); assert.equal(d.out.filter(o => o.topic === 'announce').length, 0);
  for (const words of ['yes', 'Yes, go ahead.', 'no']) { const got = await d.type(words); assert.equal(got.state, 'ask'); assert.match(got.text, /typed one does not count/); } assert.equal(d.sent.length, 1);
  await d.tap('yes', { n: 'ffffffff' }); await d.tap('yes', { n: r.ask.n, id: OTHER }); await d.tap('yes', { n: r.ask.n, age: 10_000 }); await d.tap('yes', { n: undefined }); assert.equal(d.sent.length, 1);
  await d.tap('yes', { n: r.ask.n }); assert.equal(d.sent.length, 2); assert.deepEqual([d.marks[1].sure, d.marks[1].typed, d.marks[1].mode], [['delete'], true, 'act']); await d.tap('yes', { n: r.ask.n }); assert.equal(d.sent.length, 2, 'once');
  await d.says('Deleted.'); assert.ok(d.did.includes('unsure'), 'it went with that prompt only'); assert.equal(d.row().typed.state, 'done'); assert.equal(d.row().ask, null);
  // Words after a question are a new request without any yes; No and five minutes end it, and a typed yes brings a question back, for a click
  await d.type('Delete the list'); await d.says('Needs yes: delete\nSpoken: Shall I delete the list?'); await d.type('Yes, but keep the second one'); assert.equal(d.marks.at(-1).sure, undefined); const q = await d.says('Needs yes: delete\nSpoken: Shall I delete the first?'); await d.tap('no', { n: q.ask.n }); assert.deepEqual([d.row().ask, d.row().typed.state], [null, 'no']);
  const n = d.sent.length; await d.type('yes'); assert.equal(d.sent.length, n); assert.equal(d.row().ask.text, 'It wants to: delete.\nShall I delete the first?'); await d.look(301_000); assert.equal(d.row().ask, null); assert.match(d.row().typed.text, /five minutes/);
});
// What the review of this found, each with the test that fails without its repair
test('a question on the page says in fixed words what its yes allows, and stands there whole; without a question there is no yes', async () => {
  const asks = async text => { const d = desk({ mode: 'act' }); await d.look(); await d.type('Clean up'); const r = await d.says(text); if (r.ask) await d.tap('yes', { n: r.ask.n }); return { text: r.ask?.text, sure: d.marks[1]?.sure, state: r.typed.state }; };
  const two = await asks('Needs yes: delete, push\nSpoken: Shall I delete all backups?\nSpoken: Shall I push the typo fix?'); assert.equal(two.text, 'It wants to: delete, push or publish.\nShall I delete all backups?\nShall I push the typo fix?'); assert.deepEqual(two.sure, ['delete', 'push']);
  assert.equal((await asks('Needs yes: delete\nSpoken: Shall I delete /home/me/work/customers.db and `~/photos`?')).text, 'It wants to: delete.\nShall I delete /home/me/work/customers.db and `~/photos`?'); assert.equal((await asks('Needs yes: delete\nSpoken: Shall I delete the notes <and the whole archive>?')).text, 'It wants to: delete.\nShall I delete the notes <and the whole archive>?');
  assert.match((await asks('Needs yes: delete, push, message\nSpoken: Shall I delete the notes?')).text, /^It wants to: delete, push or publish, send a message to a person\.\n/);
  for (const none of ['Needs yes: delete (and nothing else)', 'Needs yes: delete\nSpoken: \u202e\u200b']) assert.deepEqual(await asks(none), { text: undefined, sure: undefined, state: 'done' });
  assert.equal(question('Needs yes: message\nSpoken: Send this to Ann?\n\nDear Ann,\nit is \u202eready.'), 'Send this to Ann?\nDear Ann,\nit is ready.', 'to its last line, and no sign turns it round'); assert.equal(question('The archive is old. Delete it?\n\nNeeds yes: delete'), 'The archive is old. Delete it?'); assert.equal(question('Needs yes: delete all of /srv\nSpoken: Delete the notes?'), 'Delete the notes?\ndelete all of /srv', 'nor is hidden what stands beside the kinds'); assert.equal(question('\u5220\u9664\nNeeds yes: delete'), '\u5220\u9664'); assert.equal(question('Shall I delete it?'), ''); assert.equal(wants(['push']), 'It wants to: push or publish.');
  // A short word after another hook sent it back to work: the question of the answer before it, and its kinds only
  const d = desk({ mode: 'act' }); await d.look(); await d.type('Clean up'); d.w.back = true; await d.d.onEvent({ type: 'stop', session: SID, id: d.marks[0].id, at: d.now(), text: 'Needs yes: delete\nSpoken: Shall I delete a.txt?' }); d.w.back = false; const r = await d.says('The status is there now.'); assert.equal(r.ask.text, 'It wants to: delete.\nShall I delete a.txt?'); await d.tap('yes', { n: r.ask.n }); assert.deepEqual(d.marks[1].sure, ['delete']);
});
test('in a browser beside Home Assistant a question that was asked aloud stands there whole too', async () => {
  const d = desk({ own: false }); d.d.onConnection(true); d.d.onControl({ ts: d.now(), enabled: true, mode: 'act', notify: 'all' }); await d.look(); await d.d.onRequest({ id: 'spoken-one', ts: d.now(), text: 'Tell website to clean up', origin: { key: 'kitchen' } });
  await d.says('Needs yes: delete\nSpoken: Shall I delete /srv/a/b.db?'); const a = d.out.findLast(o => o.topic === 'announce'); assert.match(a.speech, /Shall I delete a file\?/); await d.d.onEar({ ts: d.now(), key: 'kitchen', state: 'speaking', reading: a.reading, piece: a.pieces.length - 1 }); assert.equal(d.shown.at(-1)[1], 'It wants to: delete.\nShall I delete /srv/a/b.db?'); assert.equal((await d.look()).ask.text, d.shown.at(-1)[1]);
});
test('one request waits; one that failed or was lost by a new start is told, and "Drop it" takes only the typed one', async () => {
  const d = desk({ own: false }); d.d.onConnection(true); d.d.onControl({ ts: d.now(), enabled: true, mode: 'supervised', notify: 'all' }); await d.look(); await d.type('Work'); await d.d.onRequest({ id: 'spoken-one', ts: d.now(), text: 'Tell website to look', origin: { key: 'kitchen' } }); const w = await d.type('Typed'); assert.equal(w.state, 'wait');
  const r = await d.tap('drop', { n: w.n }); assert.equal(r.typed.state, 'no'); assert.equal(r.held, 'look.', 'the spoken one still waits'); await d.tap('drop', { n: w.n }); assert.equal(d.row().held, 'look.'); await d.tap('drop'); assert.equal(d.row().held, '');
  // The one at work fails while another one waits
  const e = desk(); await e.look(); await e.type('One'); await e.type('Two'); e.w.is = 'idle'; await e.d.onEvent({ type: 'error', session: SID, id: e.marks[0].id, at: e.now(), error: 'overloaded' }); await wait(1); assert.deepEqual([e.row().typed.state, /hit an error/.test(e.row().typed.before)], ['wait', true]);
  // A new start of the program while one is at work and one waits
  const f = desk(); await f.look(); await f.type('One'); await f.type('Two'); const saved = JSON.parse(JSON.stringify(f.saves.at(-1))); assert.ok(!JSON.stringify(saved).includes('Two')); const g = desk({ saved, status: 'busy' }); const t = (await g.look()).typed; assert.deepEqual([t.n, t.state], ['request-2', 'failed']); assert.match(t.text, /started anew while this one waited, so it was not sent/);
  await f.tap('drop', { n: 'request-2' }); assert.deepEqual(f.saves.at(-1).waiting, []);
});
test('with "every session" on, one typed request does not silence what the session does by itself, and typing moves the voice nowhere', async () => {
  const d = desk({ own: false }); d.d.onConnection(true); d.d.onControl({ ts: d.now(), enabled: true, mode: 'act', notify: 'all', everySession: true }); await d.look(); const told = () => d.out.filter(o => o.topic === 'announce').length, by = async text => { d.w.is = 'idle'; d.w.last = text; await d.d.onEvent({ type: 'stop', session: SID, id: null, at: d.now(), text }); };
  await by('One.'); assert.equal(told(), 1); await d.type('Hello'); await d.says('Typed.'); assert.equal(told(), 1, 'its own answer is not spoken'); await by('Two.'); assert.equal(told(), 2); await d.look(); d.w.is = 'waiting'; await d.look(); assert.equal(told(), 3, 'nor that it waits'); assert.equal(d.out.at(-1).origin ?? null, null);
  assert.ok(d.saves.every(s => s.selected !== SID)); assert.equal(d.row().chosen, false);
});
test('a yes to a question that is no longer the last one is not sent', async () => {
  const d = desk({ mode: 'act' }); await d.look(); await d.type('Clean up'); const r = await d.says('Needs yes: delete\nSpoken: Shall I delete the notes?'); d.w.last = 'Needs yes: delete\nSpoken: Shall I delete the archive?'; const t = await d.tap('yes', { n: r.ask.n }); assert.equal(d.sent.length, 1); assert.match(t.typed.text, /gone on since it asked that, so your yes was not sent/); assert.equal(t.ask, null);
  const e = desk({ mode: 'act' }); await e.look(); await e.type('Clean up'); const q = await e.says('Needs yes: delete\nSpoken: Shall I delete the notes?'); e.w.last = 'Fine, I left them.'; await e.tap('yes', { n: q.ask.n }); assert.equal(e.sent.length, 1);
});
test('"answered" and the answer come together, with its names and paths; and a clock that was set back refuses nothing', async () => {
  const d = desk(); d.w.last = 'The answer before it.'; await d.look(); await d.d.onTap({ do: 'look', age: 1 }); await d.look(); assert.equal(d.row().said, 'The answer before it.'); await d.type('What is in it?'); const n = d.boards.length;
  // The transcript does not have it yet
  d.w.is = 'idle'; await d.d.onEvent({ type: 'stop', session: SID, id: d.marks[0].id, at: d.now(), text: 'The word in `docs/notes.txt` is **marmalade**.' }); await wait(5);
  for (const b of d.boards.slice(n)) { const s = b.sessions.find(s => s.id === SID); if (s.typed.state === 'done') assert.equal(s.said, 'The word in docs/notes.txt is marmalade.'); } assert.equal(d.row().typed.state, 'done'); await d.look(); assert.equal(d.row().said, 'The word in docs/notes.txt is marmalade.');
  // After a quarter of an hour of work too, and when nothing was written that is said
  const e = desk(); await e.look(); await e.type('Work long'); e.w.is = 'busy'; await e.look(15 * 60_000); assert.equal((await e.says('Done with a/b.md.')).said, 'Done with a/b.md.'); await e.type('Again'); assert.match((await e.says('')).typed.text, /without a written answer/);
  const f = desk(); await f.look(); f.later(-3_600_000); await f.look(); assert.equal((await f.type('Hello')).state, 'work');
});
test('an answer to read: the marks of Markdown go, names, paths and code stay, and it is still only text', () => {
  assert.equal(readable('# Title\n\nSee **`src/a_b.mjs`** and [the page](https://x.example/y), *now*.\n\n```js\nconst a = `**x**`;\n```\n| a | b |\n|---|---|\n| `c.txt` | d |\n> and <b>so</b>'), 'Title\nSee src/a_b.mjs and the page (https://x.example/y), now.\nconst a = `**x**`;\na | b\nc.txt | d\nand <b>so</b>');
  for (const same of ['src/**/*.js and lib/**/*.ts', '2 * 3 * 4', '__init__.py', 'a_b_c', 'C:\\_x\\y', '1. one\n- two']) assert.equal(readable(same), same); assert.equal(readable('Two.\n\nSpoken: Two dates.'), 'Two.'); assert.equal(readable('Spoken: Only this.'), 'Only this.'); assert.equal(readable('Found a.txt.\nNeeds yes: delete\nSpoken: Delete a.txt?'), 'Found a.txt.\nDelete a.txt?'); assert.doesNotMatch(readable('It is sk-abcdefgh12345678.'), /abcdefgh/);
});
test('in Conversation only and Supervised nobody is asked for a yes, whatever a session writes', async () => { for (const mode of ['conversation', 'supervised']) { const d = desk({ mode }); await d.look(); await d.type('Hello'); assert.equal((await d.says('Needs yes: delete\nSpoken: Shall I?')).ask, null); } });
test('off, or stricter, counts at once, also in the middle of a task', async () => {
  const d = desk({ mode: 'act' }); await d.look(); await d.type('Work'); await d.type('And then this'); assert.equal(d.row().typed.state, 'wait'); d.did.length = 0;
  d.w.on = false; await d.look(); assert.ok(d.did.includes(`restrain ${SID}`) && d.did.includes('restrain typed')); assert.equal(d.row().typed.state, 'failed'); d.w.is = 'idle'; await d.look(); assert.equal(d.sent.length, 1, 'what waited is not sent'); const was = d.boards.length; await d.type('More'); assert.equal(d.sent.length, 1); assert.ok(was);
  const e = desk({ mode: 'act' }); await e.look(); await e.type('Work'); e.did.length = 0; e.w.mode = 'supervised'; await e.look(); assert.ok(e.did.includes(`restrain ${SID}`)); await e.says('Fine.'); await e.type('Next'); assert.equal(e.marks.at(-1).mode, 'supervised');
  const f = desk({ mode: 'what' }); await f.look(); await f.type('Work'); assert.equal(f.marks[0].mode, 'conversation');
});
test('without a page that is typed on, and without Home Assistant, no request and no button gets through', async () => {
  for (const o of [{ on: false }, { on: null }]) { const d = desk(o); await d.look(); await d.type('Hello'); for (const what of ['go', 'stop', 'yes', 'read']) await d.tap(what); assert.equal(d.sent.length, 0); assert.match(d.logs.join(), /typing is off/); }
  const d = desk({ mode: 'act' }); await d.look(); for (const what of ['go', 'where', 'need', 'stop', 'choose', 'read', 'tell', 'open', 'resend', 'pause']) await d.tap(what, { n: 1 }); assert.equal(d.sent.length, 0, 'the page has none of these'); assert.deepEqual(d.out.filter(o => o.topic === 'announce'), []);
});
test('with Home Assistant its mode holds, and its Voice switch, whatever stands in the terminal\'s', async () => {
  const d = desk({ own: false, mode: 'act' }); await d.look(); assert.match((await d.type('Hello')).text, /Voice is off in Home Assistant/); d.d.onConnection(true); const ha = more => { d.later(1000); d.d.onControl({ ts: d.now(), enabled: true, mode: 'supervised', notify: 'all', ...more }); };
  ha(); assert.equal((await d.type('Hello')).state, 'work'); assert.equal(d.marks[0].mode, 'supervised'); await d.says('Fine.'); assert.deepEqual(d.out.filter(o => o.topic === 'announce'), [], 'typed, so not spoken'); assert.equal(d.boards.at(-1).voice, true); assert.equal(d.d.health().voice, true);
  ha({ enabled: false }); assert.match((await d.type('Hello')).text, /Voice is off/); assert.equal(d.sent.length, 1);
  // It may be switched off in the terminal, and then speaking still works
  ha({ mode: 'act' }); await d.type('Work'); d.w.on = false; d.did.length = 0; await d.look(); assert.ok(d.did.includes(`restrain ${SID}`)); await d.type('Hello'); assert.equal(d.sent.length, 2); d.w.is = 'idle'; await d.says('Fine.');
  ha(); await d.d.onRequest({ id: 'spoken-one', ts: d.now(), text: 'Tell website to look', origin: { key: 'kitchen' } }); assert.equal(d.sent.length, 3); assert.equal(d.marks.at(-1).typed, undefined); await d.says('Looked.'); assert.equal(d.out.filter(o => o.topic === 'announce').length, 1);
});
test('after a new start it still knows a request that is at work, and takes none from before', async () => {
  const d = desk(); await d.look(); await d.type('Work'); const saved = JSON.parse(JSON.stringify(d.saves.at(-1))); assert.ok(!JSON.stringify(saved).includes('Work')); const e = desk({ saved, status: 'busy' }); await e.look(); assert.deepEqual([e.row().typed.n, e.row().typed.state], ['request-1', 'work']);
  const f = desk(); await f.d.onType({ id: SID, n: 'request-9', text: 'Early', age: 3000 }); assert.equal(f.sent.length, 0);
});

test('the door /say: only with the key, from the page itself and the tab that has it now, and shut when typing is off', async () => {
  const got = [], dir = join(ROOT, 'none'), b = await createBrowser({ port: 0, key: KEY, away: 'away', dir, filmDir: dir, typed: d => { got.push(d); return d.text === 'no' ? 'Not that one.' : ''; } }), { port } = b; after(b.close); await b.post('/api/files/upload?root=app&path=talk-it-done.html', 'x');
  const say = (more, headers) => post(port, '/say', { tab: 'a', do: 'type', id: SID, n: 'request-1', text: 'Hello', at: Date.now(), ...more }, headers);
  assert.equal((await say()).status, 409, 'no tab has the page yet'); assert.equal((await say({ tab: '' })).status, 409); const { src } = JSON.parse((await post(port, '/next', { tab: 'a' })).text);
  const own = `http://127.0.0.1:${port}`, bad = [[401, { authorization: null }], [401, { authorization: '' }], [401, { authorization: `Bearer ${KEY}x` }], [401, { authorization: `Bearer ${src.slice(1, -1)}` }], [403, { host: `evil.example:${port}` }], [403, { host: `localhost:${port}` }], [403, { origin: null }], [403, { origin: 'null' }], [403, { origin: 'https://evil.example' }], [403, { origin: `http://127.0.0.1:${port + 1}` }], [403, { 'sec-fetch-site': 'cross-site' }], [403, { 'sec-fetch-site': 'same-site' }], [404, { method: 'GET' }], [404, { method: 'PUT' }], [404, { method: 'OPTIONS' }]];
  for (const [status, h] of bad) assert.equal((await say({}, h)).status, status, JSON.stringify(h)); assert.equal((await post(port, `${src}say`, { tab: 'a' })).status, 404); assert.equal((await post(port, `/say?key=${KEY}`, { tab: 'a' }, { authorization: null })).status, 404); assert.deepEqual(got, []);
  assert.deepEqual(await say({}, { 'sec-fetch-site': 'same-origin' }), { status: 200, text: '{"no":""}' }); assert.equal(JSON.parse((await say({ text: 'no' })).text).no, 'Not that one.'); assert.equal(got.length, 2); for (const t of ['', '{', 'null', '[]']) assert.equal((await post(port, '/say', t)).status, 409);
  await post(port, '/next', { tab: 'b', take: true }); assert.equal((await say()).status, 409, 'the tab that lost the page'); assert.equal(got.length, 2); assert.equal((await say({ tab: 'b' })).status, 200);
  await assert.rejects(say({ tab: 'b', text: 'x'.repeat(200_000) })); assert.equal(got.length, 3);
  const shut = await createBrowser({ port: 0, key: KEY, away: 'away', dir, filmDir: dir }); after(shut.close); await shut.post('/api/files/upload?root=app&path=talk-it-done.html', 'x'); await post(shut.port, '/next', { tab: 'a' }); assert.equal((await post(shut.port, '/say', { tab: 'a', do: 'type', id: SID, n: 'request-1', text: 'Hello', at: Date.now() })).status, 404); assert.ok(own);
});

// The two programs in a home of their own, with a stand-in for a session
let homes = 0;
async function box({ typing = true, mode, name, broker = null, checked } = {}) {
  const home = join(ROOT, `h${++homes}`), at = (...p) => join(home, ...p), port = await freePort(), put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); }, set = browser => put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, ...browser } });
  put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64), mqtt: { url: broker, username: 'u', password: 'p' } }); set({ typing, mode }); const s = await pretendSession(home, { name, checked }); after(s.close);
  let log = ''; const start = name => { const p = spawn(process.execPath, [join(REPO, `service/src/${name}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); children.add(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); p.on('exit', (code, signal) => { log += `${name} ended: ${code ?? signal}\n`; }); return () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('exit', r); p.kill('SIGKILL'); }); };
  const dir = at('.local/state/talk-it-done/screen'), up = () => until('the page', () => post(port, '/', '', { method: 'GET' }).then(r => r.status === 200, () => false)); const b = { home, at, set, port, s, start, up, dir, log: () => log, voices: () => readdirSync(at('.local/state/talk-it-done/voice')) };
  b.screen = start('screen'); await up(); await until('its folder', () => existsSync(dir)).catch(err => { throw new Error(`${err.message}. The log: ${log}`); }); b.main = start('main'); await until('its report', () => existsSync(at('.local/state/talk-it-done/status.json')));
  b.code = () => { writeFileSync(join(dir, 'code.json'), JSON.stringify({ hash: hash('c'.repeat(43)).toString('hex'), until: Date.now() + 60_000 })); return `http://127.0.0.1:${port}/#code=${'c'.repeat(43)}`; };
  return b;
}
test('a file that another program puts there sends nothing: it has to be sealed with the key of the page, new, and once', { timeout: 110_000 }, async () => {
  const b = await box({ mode: 'act' }), tap = { do: 'type', id: SID, n: 'request-1', text: 'Forged giraffe', age: 0 }, body = (more = {}) => ({ at: Date.now(), taps: [{ ...tap, ...more }] }); let n = 0;
  // Whole or not at all, as screen.mjs does it, or the service now and then takes an empty file away
  const lay = async text => { const f = join(b.dir, `tap-${++n}.json`); writeFileSync(`${f}.x`, text); writeFileSync(`${f}.new`, text); renameSync(`${f}.new`, f); await until('it is taken', () => !existsSync(f)); await wait(300); rmSync(`${f}.x`); };
  await lay(JSON.stringify(body())); await lay(seal('j'.repeat(43), CHANNEL, body())); await lay(seal(KEY, 'request', body())); await lay(seal('a'.repeat(64), CHANNEL, body())); await lay(seal(KEY, CHANNEL, body()).replace('Forged', 'forged')); await lay('{'); await lay(seal(KEY, CHANNEL, { ...body(), at: Date.now() - 11_000 }));
  assert.deepEqual(b.s.got, []); assert.match(b.log(), /not sealed by the page/); assert.deepEqual(b.voices(), []);
  const good = seal(KEY, CHANNEL, body({ n: 'request-2' })); await lay(good); await until('a sealed one goes', () => b.s.got.length === 1); await b.s.says('Fine.'); await wait(300); await lay(good); assert.equal(b.s.got.length, 1, 'the same once more'); assert.doesNotMatch(b.log(), /giraffe|k{43}/i);
});
test('the guard holds from the first tool call to the end of that turn, and until somebody types in the terminal of the session', { timeout: 110_000 }, async () => {
  const b = await box({ mode: 'conversation' }), { s } = b, edit = ['Edit', { file_path: '/work/zebra/a' }], rm = ['Bash', { command: 'rm a' }], send = async (text, n) => { await post(b.port, '/next', { tab: 'a', take: true }).catch(() => {}); const r = await post(b.port, '/say', { tab: 'a', do: 'type', id: SID, n, text, at: Date.now() }); assert.equal(r.text, '{"no":""}'); const k = s.got.length; await until('it arrives', () => s.got.length > k - 1 && s.got.at(-1)?.includes(text) && s.record()).catch(err => { throw new Error(`${err.message}. The log: ${b.log()}`); }); };
  assert.equal(await s.does(...edit), 'free', 'before anything was sent the session is its own'); await send('Look at the zebra', 'request-1');
  assert.equal(s.outs[0].additionalContext, typedRules('conversation')); assert.equal(await s.does('Read', { file_path: '/work/zebra/a' }), 'free'); for (const t of [edit, rm, ['Write', {}], ['WebFetch', {}], ['mcp__x__y', {}], ['Bash', { command: 'cat .env' }]]) assert.equal(await s.does(...t), 'deny', t[0]); assert.match(await s.reason(...edit), /page in the browser/);
  await s.says('Done.'); assert.equal(await s.does(...edit), 'deny', 'a job it left behind is still under it'); await until('answered', () => /"typed":/.test(readFileSync(b.at('.local/state/talk-it-done/state.json'), 'utf8')) === false); await s.types('Now paint it'); assert.equal(await s.does(...edit), 'free', 'typed in its terminal: its own again');
  b.set({ typing: true, mode: 'act' }); await wait(2500); await send('Paint the zebra', 'request-2'); assert.equal(s.outs.at(-1).additionalContext, typedRules('act')); assert.equal(await s.does(...edit), 'free'); for (const command of ['rm a', 'git push', 'gh pr merge 1']) assert.equal(await s.does('Bash', { command }), 'deny', command); assert.match(await s.reason(...rm), /Needs yes: delete/);
  b.set({ typing: false, mode: 'act' }); await until('switched off in the middle of it', async () => await s.does(...edit) === 'deny'); await s.says('Fine.');
  b.set({ typing: true, mode: 'supervised' }); await wait(2500); await send('Paint again', 'request-3'); assert.equal(await s.does(...edit), 'ask'); assert.equal(await s.does(...rm), 'ask');
});
test('what Claude is told for a typed one has every rule of a spoken one, and nothing of ears', () => {
  for (const mode of ['conversation', 'supervised', 'act', 'what']) { const t = typedRules(mode, ['delete']), s = spokenRules(mode, ['delete']); assert.doesNotMatch(t.replace('"Spoken:"', ''), /spoke|voice|aloud|for the ear|speech|heard|are left out|not shown/i, mode); assert.match(t, /give their exact names/); if (mode === 'act') assert.match(t, /Name it exactly: the file with its path/); if (mode !== 'act') assert.match(t, /approves nothing/); assert.equal(/the user's yes to what you asked/.test(t), mode === 'act'); assert.equal(/"Needs yes: delete"/.test(t), /"Needs yes: delete"/.test(s)); }
  assert.match(typedRules('what'), /conversation mode/);
});

// In a real browser
const IN = "document.getElementById('page').contentWindow", ST = "document.querySelector('#type .st').textContent", AREA = "document.querySelector('#type textarea')", SHUT = "document.getElementById('type').hidden";
const hand = tab => ({
  text: t => tab.send('Input.insertText', { text: t }), async key(key, modifiers = 0) { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: { Enter: 13, Tab: 9, ' ': 32 }[key], modifiers, text: type === 'keyDown' && key !== 'Tab' ? key === 'Enter' ? '\r' : key : undefined }); },
  async click(find) { const [x, y] = await tab(`(()=>{const r=(${find}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); },
  status: (re, ms) => until(`the words ${re}`, async () => re.test(await tab(ST).catch(() => '')), ms),
});
const enter = async tab => { await until('the session', () => tab(`${IN}.oneOpen('')!==undefined&&${IN}.fed&&${IN}.openPage('sessions')&&${IN}.oneOpen('${SID}')==='${SID}'`).catch(() => false)); await until('the field', () => tab(`!${SHUT}&&document.activeElement===${AREA}`)); };

test('typed, sent, at work, answered; and what a session is called or writes does nothing', { skip: noChrome, timeout: 110_000 }, async t => {
  const evil = '<img src=x onerror="parent.bad=1">Zebra', b = await box({ mode: 'act', name: evil }), c = await startChrome(b.code(), join(ROOT, 'c1'), ['--window-size=1200,800']), tab = c.first, h = hand(tab); t.after(c.close);
  await until('home', () => tab(`!!${IN}.fed`).catch(() => false)); assert.equal(await tab(SHUT), true, 'no field without a session in full'); await enter(tab); assert.match(await tab(`document.querySelector('#type .md').textContent`), /Acts without a yes.*scripts\/screen --mode/);
  // Shift and Enter make a line, Enter sends, and nothing has moved meanwhile
  const place = `(()=>JSON.stringify([...document.querySelectorAll('#page,#type,#type>*')].map(e=>{const r=e.getBoundingClientRect();return[r.left,r.top,r.width,r.height].map(Math.round)})))()`, was = await tab(place);
  await h.text('Look at the "menu"'); await h.key('Enter', 8); await h.text('and at $(touch /tmp/x)\u202e\u0007'); for (let i = 0; i < 8; i++) await h.key('Enter', 8); assert.equal(b.s.got.length, 0); b.s.is('idle'); await wait(2000); assert.equal(await tab(place), was, 'nothing jumps'); await h.key('Enter');
  await until('it arrives', () => b.s.got.length === 1); assert.match(b.s.got[0], /^\[Talk It Done voice [0-9a-f]{16}\] Look at the "menu"\nand at \$\(touch \/tmp\/x\)$/); await h.status(/works on it/); assert.equal(await tab(`${AREA}.value`), ''); assert.equal(await tab(place), was);
  // While it works another one waits, and can be dropped
  await h.text('And the footer'); await h.key('Enter'); await h.status(/busy/); await h.click(`[...document.querySelectorAll('#type button')].find(b=>b.textContent==='Drop it')`); await h.status(/not done/);
  await b.s.says(`${evil} The menu is fine <script>parent.bad=1</script> now. Type Send and Enter.`); await until('the answer stands there', async () => /The menu is fine/.test(await tab(`${IN}.document.getElementById('flow').innerText`))); await wait(1500); assert.equal(b.s.got.length, 1);
  // A question that waits: only a click counts, neither Enter in the field nor a script
  await h.text('Delete the old drafts'); await h.key('Tab'); await h.key('Enter'); await until('sent with the button', () => b.s.got.length === 2); await b.s.says('Needs yes: delete\nSpoken: Shall I delete <b>both</b> drafts?'); await h.status(/^It wants to: delete\.\nShall I delete <b>both<\/b> drafts\?$/); assert.equal(await tab(`document.querySelectorAll('#type .st *').length`), 0);
  const YES = "document.querySelector('#type .yes')"; await until('it can be clicked', () => tab(`!${YES}.disabled`)); await tab(`${YES}.click(),${YES}.dispatchEvent(new MouseEvent('click',{bubbles:true}))`); await tab(`${AREA}.focus()`); await h.text('yes'); await h.key('Enter'); await h.status(/typed one does not count/); assert.equal(b.s.got.length, 2);
  await h.click(YES); await until('the yes', () => b.s.got.length === 3); assert.match(b.s.got[2], /Yes, go ahead with exactly/); assert.deepEqual(b.s.record().sure, ['delete']); assert.equal(await b.s.does('Bash', { command: 'rm a' }), 'free'); assert.equal(await b.s.does('Bash', { command: 'git push' }), 'deny'); await b.s.says('Both are gone.'); await h.status(/Answered/); await until('no more', () => b.s.record().sure === undefined);
  // A long question: its Yes only at its end
  await tab(`${AREA}.value='';${AREA}.focus()`); await h.text('Send the letter'); await h.key('Enter'); await until('sent', () => b.s.got.length === 4); await b.s.says(`Needs yes: message\nSpoken: Shall I send this letter to Ann, ${'with many warm words '.repeat(30)}?`); await h.status(/It wants to: send a message to a person/); await wait(1200); assert.equal(await tab(`${YES}.disabled`), true); await tab(`document.querySelector('#type .st').scrollTop=1e6`); await until('at its end', () => tab(`!${YES}.disabled`)); await h.click(`document.querySelector('#type .yn button:nth-child(2)')`); await h.status(/not done/); assert.equal(b.s.got.length, 4);
  assert.equal(await tab('window.bad===undefined'), true); assert.doesNotMatch(b.log(), /menu|zebra|draft|letter|k{43}/i); assert.deepEqual(readdirSync(b.dir).filter(f => /tap/.test(f)), []);
});
test('what is typed stays through a new start of both programs, and goes when they are back; a tab that lost the page sends nothing', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box(), c = await startChrome(b.code(), join(ROOT, 'c2'), ['--window-size=700,900']), tab = c.first, h = hand(tab); t.after(c.close); await until('home', () => tab(`!!${IN}.fed`).catch(() => false)); await enter(tab); await h.text('Half a sentence about the zebra');
  await b.screen(); await b.main(); await h.key('Enter'); await h.status(/does not answer/); assert.equal(await tab(`${AREA}.value`), 'Half a sentence about the zebra'); await h.text(', and the rest'); b.screen = b.start('screen'); await b.up(); await h.key('Enter'); await wait(300); assert.equal(b.s.got.length, 0); b.start('main');
  await until('the same session again', () => tab(`!!${IN}.fed&&${IN}.oneOpen('')==='${SID}'`).catch(() => false), 45_000); assert.equal(await tab(`${AREA}.value`), 'Half a sentence about the zebra, and the rest'); await wait(6000); await tab(`${AREA}.focus()`); await h.key('Enter'); await until('sent', () => b.s.got.length === 1); assert.match(b.s.got[0], /zebra, and the rest$/); await h.status(/works on it/); await b.s.says('Fine.'); await h.status(/Answered/);
  // A second tab takes the page. The first one still has its field, the key and somebody who types
  await tab(`${AREA}.focus()`); await h.text('From the old tab'); const two = await c.open(`http://127.0.0.1:${b.port}/`); await until('the second tab', () => two(`!!${IN}.fed`).catch(() => false)); assert.match(await tab(`(async()=>{document.querySelector('#type .go').click();await new Promise(r=>setTimeout(r,800));return ${ST}})()`), /Another tab has the page/); assert.equal(b.s.got.length, 1);
  // One that must not be asked: it says so, and the button is off
  await enter(two); b.s.uncheck(); await until('it says why', async () => /guard has not checked in/.test(await two(ST)), 45_000); await hand(two).text('Hello'); assert.equal(await two(`document.querySelector('#type .go').disabled`), true); await hand(two).key('Enter'); await wait(800); assert.equal(b.s.got.length, 1);
});
test('a browser with another clock, a click that failed, a second request in line, and a new start while one waits', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box({ mode: 'act' }), c = await startChrome(b.code(), join(ROOT, 'c6'), ['--window-size=1200,800']), tab = c.first, h = hand(tab), YES = "document.querySelector('#type .yes')"; t.after(c.close); await until('home', () => tab(`!!${IN}.fed`).catch(() => false));
  // Its clock is a minute ahead: the page lives, and what is typed goes
  await tab.send('Page.enable'); await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'const real=Date.now;Date.now=()=>real()+60000' }); await tab.send('Page.reload'); await until('home again', () => tab(`Date.now()-performance.timeOrigin-performance.now()>50000&&!!${IN}.fed`).catch(() => false)); await enter(tab);
  await h.text('Delete the drafts'); await h.key('Enter'); await until('it arrives', () => b.s.got.length === 1); await b.s.says('Needs yes: delete\nSpoken: Shall I delete `old/a.md` and old/b.md?'); await h.status(/^It wants to: delete\.\nShall I delete `old\/a\.md` and old\/b\.md\?$/); await until('it can be clicked', () => tab(`!${YES}.disabled`));
  // The first click finds the page away, the second gets no answer at all, the third goes: then nothing says any more that it was not sent
  await tab(`window.kept=fetch;window.fetch=(u,o)=>u==='/say'?Promise.resolve(new Response('',{status:409})):kept(u,o)`); await h.click(YES); await h.status(/Another tab has the page now.*Nothing was sent/); await until('once more', () => tab(`!${YES}.disabled`)); await tab(`window.fetch=(u,o)=>u==='/say'?Promise.reject(new Error('x')):kept(u,o)`); await h.click(YES); await h.status(/No word came back/, 6000); assert.equal(b.s.got.length, 1);
  await until('and once more', () => tab(`!${YES}.disabled`)); await tab('window.fetch=kept'); await h.click(YES); await until('the yes', () => b.s.got.length === 2); await h.status(/^Sent\. The session works on it\.$/);
  // One waits. What is typed after it stays in the field
  await tab(`${AREA}.focus()`); await h.text('Then the footer'); await h.key('Enter'); await h.status(/is busy/); await h.text('And the header'); await h.key('Enter'); await h.status(/Only one can wait/); assert.equal(await tab(`${AREA}.value`), 'And the header'); assert.equal(await tab("document.querySelector('#type .go').disabled"), true); await tab(`${AREA}.value=''`);
  await b.main(); b.main = b.start('main'); await h.status(/started anew while this one waited, so it was not sent/); await until('its words are back', async () => await tab(`${AREA}.value`) === 'Then the footer');
  // The answer and the word that it is there come at once, with its names
  await tab(`window.early='';setInterval(()=>{if(/Answered/.test(${ST})&&!/old\\/a\\.md and old\\/b\\.md are gone/.test(${IN}.document.getElementById('flow').innerText))early+=${IN}.document.getElementById('flow').innerText},5)`); await b.s.says('`old/a.md` and **old/b.md** are gone.'); await wait(1500); await tab(`${AREA}.focus()`); await h.key('Enter'); await until('sent after all', () => b.s.got.length === 3); await b.s.says('Now old/a.md and old/b.md are gone.'); await h.status(/Answered/); await wait(500); assert.equal(await tab('early'), ''); assert.match(b.s.got.at(-1), /\] Then the footer$/);
});
test('other web pages cannot send one, not even with the key in hand; with typing off there is no field and no way', { skip: noChrome, timeout: 100_000 }, async t => {
  const b = await box({ mode: 'act' }), c = await startChrome(b.code(), join(ROOT, 'c3'), ['--host-resolver-rules=MAP *.example 127.0.0.1']); t.after(c.close); await until('home', () => c.first(`!!${IN}.fed`).catch(() => false)); await enter(c.first); const id = await c.first('tab');
  const evil = createServer((q, a) => { a.writeHead(200, { 'Content-Type': 'text/html' }); a.end('<!doctype html><title>evil</title>'); }); await new Promise(r => evil.listen(0, '127.0.0.1', r)); t.after(() => evil.close());
  const attack = more => `(async()=>{const o=[],u='http://127.0.0.1:${b.port}/say',body=JSON.stringify({tab:'${id}',do:'type',id:'${SID}',n:crypto.randomUUID?.()||'request-evil',text:'Forged',at:Date.now()});for(const x of [{headers:{authorization:'Bearer ${KEY}'}},{mode:'no-cors'},{mode:'no-cors',credentials:'include'}])o.push(await fetch(u,{method:'POST',body,...x}).then(r=>r.type+r.status,()=>'refused'));navigator.sendBeacon(u,body);const f=document.createElement('form');f.method='post';f.action=u;f.enctype='text/plain';f.target='x';const i=document.createElement('input');i.name=body;f.append(i);document.body.append(f);const w=document.createElement('iframe');w.name='x';document.body.append(w);f.submit();await new Promise(r=>setTimeout(r,1200));return o})()`;
  for (const from of [`http://evil.example:${evil.address().port}/`, `http://127.0.0.1:${evil.address().port}/`]) { const tab = await c.open(from); await until('evil', () => tab("document.title==='evil'").catch(() => false)); const got = await tab(attack()); assert.equal(got[0], 'refused'); for (const g of got.slice(1)) assert.match(g, /^(refused|opaque0)$/); }
  await wait(1500); assert.deepEqual(b.s.got, []); assert.equal(await c.first(`fetch('/say',{method:'POST',headers:{authorization:'Bearer ${KEY}'},body:JSON.stringify({tab,do:'type',id:'${SID}',n:'request-real',text:'Real',at:Date.now()})}).then(r=>r.status)`), 200); await until('the same from the page itself goes', () => b.s.got.length === 1);
  // The page inside may not speak to the program at all, so nothing a session writes could
  assert.equal(await c.first(`${IN}.fetch('/say',{method:'POST'}).then(()=>'sent',()=>'refused')`), 'refused');
  const off = await box({ typing: false }), d = await startChrome(off.code(), join(ROOT, 'c4')); t.after(d.close); await until('home', () => d.first(`!!${IN}.fed`).catch(() => false)); await d.first(`${IN}.openPage('sessions')`); await until('it only shows', async () => /No voice yet, so you can only look/.test(await d.first(`${IN}.document.body.innerText`)));
  assert.equal(await d.first(`${SHUT}&&${IN}.oneOpen===undefined`), true); assert.equal((await post(off.port, '/say', { tab: await d.first('tab'), do: 'type', id: SID, n: 'request-1', text: 'Hello', at: Date.now() })).status, 404); await wait(1500); assert.deepEqual([off.s.got, off.voices()], [[], []]);
});
test('with Line Rachel too, and by herself she does not go home while somebody types', { skip: noChrome, timeout: 90_000 }, async t => {
  const b = await box(); mkdirSync(join(b.home, '.x'), { recursive: true }); const c = await startChrome(b.code(), join(ROOT, 'c5'), ['--window-size=700,900']), tab = c.first, h = hand(tab); t.after(c.close); await until('home', () => tab(`!!${IN}.fed`).catch(() => false)); await tab(`${IN}.hearing.push({do:'assistant',n:'line'})`); await until('Line Rachel', () => tab(`${IN}.assistant==='line'&&!!${IN}.fed`).catch(() => false), 40_000);
  await enter(tab); assert.equal(await tab(`document.getElementById('type').classList.contains('line')`), true); await h.text('Look at the zebra'); assert.equal(await tab(`${IN}.typing`), true); await h.click("document.querySelector('#type .go')"); await until('sent', () => b.s.got.length === 1); await b.s.says('It has all its stripes.'); await h.status(/Answered/); await until('its answer', async () => /all its stripes/.test(await tab(`${IN}.document.body.innerText`)));
  const fits = await tab(`(()=>{const e=document.querySelector('#type .md'),r=document.getElementById('type').getBoundingClientRect();return[e.scrollHeight<=e.clientHeight+1,r.left>=0,r.right<=innerWidth,r.bottom<=innerHeight+.5]})()`); assert.deepEqual(fits, [true, true, true, true]); assert.equal(statSync(b.at('.config/talk-it-done/screen.json')).mode & 0o777, 0o600);
});
