// A question that a session asks with choices, answered from the page, by voice or on a Show: what is a whole answer, what may be said to which question, the hook that waits beside
// it, and the whole way with the real two programs, a real Chrome and a stand-in for the session (session.mjs). Nothing here ever speaks to a real session
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../service/src/browser.mjs';
import { createDesk } from '../service/src/desk.mjs';
import { seal } from '../service/src/envelope.mjs';
import { SEAL, aloud, answersOf, choiceOf, complete, createQuestions, follow, grave, kept, sound, started } from '../service/src/questions.mjs';
import { page } from '../service/src/screen.mjs';
import { wish } from '../service/src/typing.mjs';
import { entry } from '../scripts/lib.mjs';
import { chrome, startChrome } from './chrome.mjs';
import { pretendSession } from './session.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-questions-')), REPO = resolve(import.meta.dirname, '..'), children = new Set(), noChrome = !chrome && 'no Chrome here';
after(() => { for (const p of children) p.kill('SIGKILL'); rmSync(ROOT, { recursive: true, force: true, maxRetries: 5 }); });
const SID = '11111111-0000-4000-8000-000000000000', OTHER = '22222222-0000-4000-8000-000000000000', KEY = 'k'.repeat(43), SECRET = 'a'.repeat(64), WAKE = ['computer', 'alexa'], wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, ok, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const v = await ok(); if (v) return v; } throw new Error(`timed out: ${what}`); };
const Q = (question, labels, more = {}) => ({ question, header: 'Choice', multiSelect: false, options: labels.map(l => Array.isArray(l) ? { label: l[0], description: l[1] } : { label: l, description: '' }), ...more });
const DB = Q('Which database?', [['Postgres', 'A server of its own'], ['SQLite', 'One small thing']]), TOPS = Q('Which toppings?', ['Nuts', 'Honey', 'Salt, coarse'], { multiSelect: true });

test('a whole answer: every question by its exact text, only labels that are there or own words, commas as Claude Code writes them', () => {
  const qs = sound([DB, TOPS]), pick = (...picks) => ({ picks, own: '' }), own = t => ({ picks: [], own: t });
  assert.deepEqual(answersOf(qs, [pick(1), pick(2, 0)]), { 'Which database?': 'SQLite', 'Which toppings?': 'Nuts, "Salt, coarse"' });
  assert.deepEqual(answersOf(qs, [own('Neither\u202e, "wait"'), { picks: [1], own: 'and figs' }]), { 'Which database?': 'Neither, "wait"', 'Which toppings?': 'Honey, and figs' });
  assert.deepEqual(answersOf(sound([Q('Which salt?', ['Salt, coarse', 'Fine'])]), [pick(0)]), { 'Which salt?': 'Salt, coarse' }, 'one label alone needs no quotes');
  for (const bad of [[pick(1)], [], null, [pick(1), pick()], [pick(2), pick(0)], [pick(-1), pick(0)], [pick(0.5), pick(0)], [pick(0, 1), pick(0)], [{ picks: [0], own: 'x' }, pick(0)], [own(' \u200b'), pick(0)], [own('x'.repeat(4001)), pick(0)], [pick('0'), pick(0)]]) assert.equal(answersOf(qs, bad), null, JSON.stringify(bad)?.slice(0, 80));
  for (const bad of [null, [], {}, { 'Which database?': 'x' }, { 'Which database?': 'x', 'Which toppings?': 2 }, { 'Which database?': 'x', 'Which toppings?': ['Nuts'] }, { 'Which database?': 'x', 'Which toppings?': ' ' }, { Choice: 'x', 'Which toppings?': 'y' }, { 'Which database?': 'x', 'Which toppings?': 'y', more: 'z' }]) assert.equal(complete(qs, bad), false, JSON.stringify(bad));
  for (const bad of [null, [], [{}], [Q('', ['a'])], [Q('A?', [])], [Q('A?', ['x', 'x'])], [DB, DB], [Q('A?', [7])]]) assert.equal(sound(bad), null);
  const w = { do: 'answer', id: SID, n: '0123456789abcdef', choices: [{ picks: [1], own: '' }] }; assert.deepEqual(wish({ ...w, sure: ['delete'] }), { ...w, age: 0 });
  for (const choices of [undefined, [], [{}], [{ picks: ['1'], own: '' }], [{ picks: [1] }], [{ picks: [1], own: 'x'.repeat(4001) }], Array(9).fill({ picks: [0], own: '' })]) assert.equal(wish({ ...w, choices }), null);
});
test('what is said to it: the number, the place, the name, or own words after "my answer is"; and what is not clear is no answer', () => {
  const [db, tops] = sound([DB, TOPS]), of = (t, q = db) => { const c = choiceOf(t, q, WAKE); return c && (c.own || c.picks.join()); };
  for (const t of ['two', 'Two.', 'number two', 'the second one', 'Computer, the second', 'second option', 'option 2', 'the last one', 'SQLite', 'take SQLite please', "I'd like the second one", "let's go with sqlite", 'my answer is SQLite.', 'my answer is number two', 'the 2nd one']) assert.equal(of(t), '1', t);
  for (const t of ['three', 'the third one', 'not Postgres', 'Postgres or SQLite', 'neither', 'Postgres is slow today, check it', 'yes', 'the database', 'my answer is', '', 'one two']) assert.equal(of(t), null, t);
  assert.equal(of('My answer is a plain file, nothing else.'), 'a plain file, nothing else.'); assert.equal(of('one and three', tops), '0,2'); assert.equal(of('nuts, honey and salt coarse', tops), '0,1,2'); assert.equal(of('all of them', tops), '0,1,2');
  assert.equal(of('both', tops), null); assert.equal(of('nuts and pepper', tops), null); assert.equal(of('one and two'), null, 'only one can be taken');
  const servers = sound([Q('How many servers?', ['Two servers', 'One server'])])[0]; assert.equal(of('two', servers), null, 'the second, or two servers?'); assert.equal(of('number two', servers), '1'); assert.equal(of('two servers', servers), '0');
  const yes = sound([Q('Use tabs?', ['Yes', 'No'])])[0]; assert.equal(of('Yes.', yes), '0'); assert.equal(of('no', yes), '1');
  assert.equal(aloud(sound([Q('Which `database`?', ['Postgres (Recommended)', 'SQLite'])])[0], WAKE), 'Which database? One, Postgres, recommended. Two, SQLite.'); assert.match(aloud(tops, WAKE), /Three, Salt, coarse\. You can name several\.$/);
});
test('what is never answered by voice or on a Show', () => {
  for (const t of ['Delete the old branch?', 'removeUserData', 'Wipe it', 'drop_table', 'git push now?', 'Run rm -r build?', 'Publish the package?', 'Deploy to staging', 'merge the PR', 'Send the mail?', 'reply_to_ann', 'Post it', 'Pay the bill?', 'Buy it for $20', 'Give admin access?', 'Grant permission', 'Use the API key', 'Overwrite it', 'Reset the state', 'Make it public', 'Go live', 'Force it', 'Soll ich die Datei l\u00f6schen?', 'd\uff45lete it', 'Send the draft']) assert.equal(grave(t), true, t);
  for (const t of ['Which database?', 'Postgres', 'SQLite', 'Which colour for the menu?', 'Dark blue', 'How many columns?', 'Use tabs or spaces?', 'Tabs', 'A grid with large pictures']) assert.equal(grave(t), false, t);
  const why = (...q) => kept(sound(q), WAKE); assert.equal(why(DB), ''); assert.equal(why(DB, TOPS), '');
  assert.equal(why(DB, Q('And the rest?', ['Keep', ['Tidy', 'Removes the old ones']])), 'grave', 'also in the second one, and below a choice'); assert.equal(why(Q('Which one?', ['A', 'B'], { header: 'Delete' })), 'grave');
  for (const q of [Q('Which file?', ['src/a/b.js', 'src/a/c.js']), Q('What is in `x = 1; y()`?', ['One', 'Two']), Q('Which?', ['\u2713', '\u2717']), Q('Which?', ['Blue!', 'Blue?']), Q('\u0423\u0434\u0430\u043b\u0438\u0442\u044c the lot?', ['Ja', 'Nej']), Q('Base?', ['A', 'B']), Q(`Which ${'long '.repeat(90)}?`, ['A', 'B'])]) assert.equal(why(q), 'unheard', q.question.slice(0, 40));
});
test('the transcript: an answer to the same words from before is another one, and the end of this one is seen', () => {
  const f = join(ROOT, 't.jsonl'), use = (id, q = [DB]) => appendFileSync(f, `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'AskUserQuestion', input: { questions: q } }] } })}\n`), end = id => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } }), over = id => appendFileSync(f, `${end(id)}\n`);
  use('a'); over('a'); const look = follow(f, sound([DB])); assert.deepEqual(look(), { use: '', over: false }); use('b'); assert.deepEqual(look(), { use: 'b', over: false }); use('c', [TOPS]); over('c'); assert.equal(look().over, false);
  appendFileSync(f, end('b').slice(0, 20)); assert.equal(look().over, false, 'half a line'); appendFileSync(f, `${end('b').slice(20)}\n`); assert.equal(look().over, true);
  assert.equal(follow(join(ROOT, 'none'), sound([DB]))().over, false);
});

// The hook itself, as the line in settings.json starts it
let homes = 0;
function hookBox({ on = true, secret = SECRET } = {}) {
  const home = join(ROOT, `k${++homes}`), S = join(home, '.local/state/talk-it-done'), dir = join(S, 'questions'), t = join(home, 't.jsonl'), command = entry('PermissionRequest').hooks[0].command, files = () => readdirSync(dir).filter(f => !/^on/.test(f));
  mkdirSync(dir, { recursive: true }); mkdirSync(join(home, '.config/talk-it-done'), { recursive: true }); writeFileSync(join(home, '.config/talk-it-done/config.json'), JSON.stringify({ secret })); writeFileSync(t, ''); if (on) writeFileSync(join(dir, 'on'), '');
  const start = ({ input = {}, raw, cmd = command, wrap } = {}) => {
    const [c, ...a] = wrap || ['sh', '-c'], p = spawn(c, [...a, cmd], { env: { HOME: home, PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'pipe'] }); children.add(p); let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.stdin.on('error', () => {}).end(raw ?? JSON.stringify({ session_id: SID, hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion', tool_input: { questions: [DB], metadata: { a: 1 } }, transcript_path: t, ...input })); return { p, over: new Promise(r => p.on('close', code => r({ code, out, err }))) };
  };
  return { home, dir, t, files, start, file: () => until('its file', () => files().find(f => /^[0-9a-f]{16}\.json$/.test(f))), lay: (n, body, key = SECRET, topic = SEAL) => { writeFileSync(join(dir, 'x'), seal(key, topic, body)); writeFileSync(join(dir, `${n}.answer`), readFileSync(join(dir, 'x'))); rmSync(join(dir, 'x')); }, on: () => writeFileSync(join(dir, 'on'), '') };
}
const quiet = { code: 0, out: '', err: '' };
const atOnce = h => Promise.race([h.over, wait(15_000).then(() => 'it waits')]);      // one that waits for nobody gives up after a minute too, and says as little
test('the hook costs nothing and says nothing when nobody could answer, for any other tool, and when Talk It Done is broken or gone', async () => {
  const b = hookBox({ on: false }); assert.deepEqual(await atOnce(b.start()), quiet); b.on(); const old = Date.now() / 1000 - 60; utimesSync(join(b.dir, 'on'), old, old); assert.deepEqual(await atOnce(b.start()), quiet, 'the service is gone without a word'); b.on();
  for (const input of [{ tool_name: 'Bash' }, { tool_name: 'ExitPlanMode' }, { hook_event_name: 'PreToolUse' }, { agent_id: 'x' }, { session_id: 'x' }, { tool_input: {} }, { tool_input: { questions: [DB, DB] } }]) assert.deepEqual(await atOnce(b.start({ input })), quiet, JSON.stringify(input).slice(0, 60));
  assert.deepEqual(await atOnce(b.start({ raw: '{' })), quiet);
  const { command, onFailure, timeout } = entry('PermissionRequest').hooks[0]; assert.equal(onFailure, undefined, 'with "block" a broken hook would close the question'); assert.equal(timeout, 86_400); assert.equal(entry('PermissionRequest').matcher, 'AskUserQuestion');
  assert.deepEqual(await atOnce(b.start({ cmd: command.replaceAll('question-hook.mjs', 'gone.mjs') })), quiet); assert.deepEqual(await atOnce(b.start({ cmd: command.replaceAll(process.execPath, '/gone/node') })), quiet); assert.deepEqual(b.files(), []); assert.deepEqual(await atOnce(hookBox({ secret: 'x' }).start()), quiet);
});
test('the hook takes one answer: sealed, for its own question, new and whole; then it gives it to Claude Code and is gone', async () => {
  const b = hookBox(), h = b.start(), f = await b.file(), n = f.slice(0, 16), good = { n, ts: Date.now(), answers: { 'Which database?': 'SQLite' } }; assert.equal(statSync(join(b.dir, f)).mode & 0o777, 0o600);
  const me = JSON.parse(readFileSync(join(b.dir, f), 'utf8')); assert.equal(me.session, SID); assert.equal(started(me.pid), me.start);
  for (const [body, ...how] of [[good, 'b'.repeat(64)], [good, SECRET, 'request'], [{ ...good, n: '0'.repeat(16) }], [{ ...good, ts: Date.now() - 60_000 }], [{ ...good, answers: {} }], [{ ...good, answers: { Choice: 'SQLite' } }], [{ ...good, answers: { 'Which database?': 2 } }]]) {
    b.lay(n, body, ...how); await until('it is taken away', () => !b.files().some(f => /answer|taken/.test(f))); await wait(80); assert.equal(h.p.exitCode, null, JSON.stringify(body)); assert.deepEqual(b.files(), [f]);
  }
  b.lay(n, good); const r = await h.over; assert.equal(r.code, 0); assert.deepEqual(JSON.parse(r.out), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow', updatedInput: { questions: [DB], metadata: { a: 1 }, answers: good.answers } } } }); assert.deepEqual(b.files(), []);
});
test('the hook ends by itself: answered in the terminal, told to end, and its session gone', { timeout: 60_000 }, async () => {
  const b = hookBox(), h = b.start(), n = (await b.file()).slice(0, 16), line = d => appendFileSync(b.t, `${JSON.stringify(d)}\n`); line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u1', name: 'AskUserQuestion', input: { questions: [DB] } }] } });
  await until('it knows its number', () => { try { return JSON.parse(readFileSync(join(b.dir, `${n}.json`), 'utf8')).use === 'u1'; } catch { return false; } });
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u1' }] } }); b.lay(n, { n, ts: Date.now(), answers: { 'Which database?': 'SQLite' } }); assert.deepEqual(await h.over, quiet, 'an answer that comes later is not given'); assert.deepEqual(b.files(), []);
  const c = hookBox(), k = c.start(); await c.file(); k.p.kill('SIGTERM'); assert.equal((await k.over).out, ''); assert.deepEqual(c.files(), []);
  // Under a program that is killed at once, as a session can be
  const d = hookBox(), g = d.start({ wrap: ['python3', '-c', 'import subprocess,sys;subprocess.run(["sh","-c",sys.argv[1]])'] }), { pid } = JSON.parse(readFileSync(join(d.dir, await d.file()), 'utf8')); g.p.kill('SIGKILL'); await until('it is gone too', () => !started(pid)); assert.deepEqual(d.files(), []);
});

// The rules, with a pretend Claude, questions laid down by hand, and a clock that is moved by hand
function desk({ mode = 'act', on = false, ha = true } = {}) {
  let t = Date.now(), k = 0; const dir = join(ROOT, `d${++homes}`), store = createQuestions({ dir, secret: SECRET, now: () => t }), out = [], boards = [], marks = [], sent = [], logs = [], w = { on, mode, is: { [SID]: 'busy', [OTHER]: 'busy' }, guarded: true, answers: true }; store.on(true);
  const claude = { sessions: () => ({ fresh: true, sessions: [SID, OTHER].map((id, i) => ({ id, name: i ? 'menu' : 'website', repo: 'r', state: 'idle', doing: '', tool: '', pid: 1, since: t / 1000, reg: { status: w.is[id], waitingFor: w.is[id] === 'waiting' ? 'input needed' : '' } })) }),
    status: s => w.is[s.id], turnedBack: () => false, guarded: () => w.guarded, mark: (s, r) => { marks.push(r); return null; }, unmark() {}, restrain() {}, restrainTyped() {}, unsure() {}, follow() {}, unfollow() {}, followAll() {}, stop: async () => 'delivered', lastAnswer: async () => '', past: () => [], resume: async () => true, events: () => [], tidy() {}, send: async (s, text) => { sent.push({ to: s.id, text }); return 'delivered'; } };
  // While somebody waits for the transcript, the session gets the answer
  const settle = () => { if (w.answers) for (const f of readdirSync(dir).filter(f => /\.answer$/.test(f))) {
    const n = f.slice(0, 16), q = store.get(n), { answers } = JSON.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')).b); appendFileSync(q.path, `${JSON.stringify({ type: 'user', toolUseResult: { answers }, message: { content: [{ type: 'tool_result', tool_use_id: q.use }] } })}\n`);
    rmSync(join(dir, f)); rmSync(join(dir, `${n}.json`)); w.is[q.session] = 'busy'; w.got = answers;
  } };
  const d = createDesk({ claude, store, typing: () => !w.on && ha ? null : { on: w.on, own: !ha, mode: w.mode }, publish: (topic, b) => out.push({ ...b, topic }), board: b => boards.push(b), now: () => t, log: m => logs.push(m), wait: async ms => { if (ms < 1000) settle(); await wait(0); } });
  const control = (more = {}) => { t += 1000; d.onControl({ ts: t, enabled: true, mode: w.mode, notify: 'all', everySession: true, ...more }); }; if (ha) { d.onConnection(true); control(); }
  const look = async (ms = 1500) => { t += ms; if (ha) control(); await d.tick(); return boards.at(-1).sessions; }, row = async (id = SID) => (await look()).find(s => s.id === id);
  const asks = async (questions, id = SID) => { const n = (++k).toString(16).padStart(16, '0'); w.is[id] = 'waiting'; writeFileSync(join(dir, `${n}.json`), JSON.stringify({ n, session: id, at: t, pid: process.pid, start: started(process.pid), transcript: join(dir, `${n}.log`), use: `use${n}`, questions })); await look(); return n; };
  const hears = async (key = 'kitchen') => { const a = out.findLast(o => o.topic === 'announce' && o.reading); await d.onEar({ ts: t, key, state: 'speaking', reading: a.reading, piece: a.pieces.length - 1 }); return a.speech; };
  const say = async (text, key = 'kitchen') => { t += 100; await d.onRequest({ id: `spoken-${++k}-abcdef`, ts: t, text, origin: { key } }); return out.findLast(o => o.topic === 'reply'); }, tap = async (what, more) => { t += 2000; await d.onAnswer({ do: what, id: SID, age: 20, ...more }); return (await row()).quest; };
  return { d, w, out, store, sent, marks, logs, look, row, asks, hears, say, tap, control, open: n => store.get(n)?.state };
}
test('it is read out with its choices, and by voice the second one, its name or own words are an answer; then it says what it took', async () => {
  for (const [words, want, back] of [['The second one.', 'SQLite', 'SQLite. It goes on.'], ['Postgres', 'Postgres', 'Postgres. It goes on.'], ['My answer is a plain text file.', 'a plain text file.', 'A plain text file. It goes on.'], ['Tell website number one', 'Postgres', 'Postgres. It goes on.']]) {
    const d = desk(); await d.look(); await d.asks([DB]); assert.equal(await d.hears(), 'Website asks: which database? One, Postgres. Two, SQLite.'); const r = await d.say(words); assert.equal(r.speech, back); assert.deepEqual(d.w.got, { 'Which database?': want });
    assert.deepEqual([d.sent, d.marks], [[], []], 'no prompt, and no yes to anything'); assert.ok(!d.logs.some(l => /Postgres|SQLite|plain|database/.test(l)), d.logs.join());
  }
});
test('by voice only in "Acts without a yes"; otherwise it says what it said before', async () => {
  for (const mode of ['conversation', 'supervised']) {
    const d = desk({ mode }); await d.look(); const n = await d.asks([DB]); assert.match(await d.hears(), /^Website asks: which database\? One, Postgres\. Two, SQLite\. This one is answered at the PC\.$/);
    for (const t of ['the second one', 'tell website the second one']) assert.match((await d.say(t)).speech, /^Website is waiting for you at the PC, and I can't answer that by voice\. Nothing was sent\.$/);
    assert.equal(d.open(n), 'open'); assert.equal((await d.row()).quest, undefined, 'nor does a Show have it'); await d.tap('pick', { n: `${n}.1` }); assert.equal(d.open(n), 'open');
  }
  const off = desk(); await off.look(); const n = await off.asks([DB]); await off.hears(); off.control({ enabled: false }); assert.equal((await off.say('the second one')).code, 'off'); await off.d.onAnswer({ do: 'pick', id: SID, age: 1, n: `${n}.1` }); assert.equal(off.open(n), 'open');
});
test('a question that speaks of deleting, sending, paying or the like is never answered by voice nor on a Show', async () => {
  const d = desk(); await d.look(); const n = await d.asks([Q('Delete the old pictures?', ['Yes', 'No'])]); assert.match(await d.hears(), /This one is answered at the PC\.$/); for (const t of ['yes', 'number one', 'my answer is yes', 'tell website yes', 'no']) assert.equal((await d.say(t)).speech, 'This one is answered at the PC.', t);
  const q = await d.tap('pick', { n: `${n}.0` }); assert.equal(q.no, 'This one is answered at the PC.'); assert.equal(q.now, false); assert.equal(d.open(n), 'open'); assert.deepEqual(d.sent, []);
  const e = desk(); await e.look(); const m = await e.asks([DB]); await e.hears(); assert.equal((await e.say('My answer is delete all of it')).speech, 'This one is answered at the PC.'); assert.equal(e.open(m), 'open');
  const f = desk(); await f.look(); const p = await f.asks([Q('Which file?', ['src/a/b.js', 'src/a/c.js'])]); assert.equal(await f.hears(), 'Website asks something that is better read. This one is answered at the PC.'); assert.equal((await f.say('the second one')).speech, 'This one is answered at the PC.'); assert.deepEqual((await f.tap('pick', { n: `${p}.0` })).list, []); assert.equal(f.open(p), 'open');
  const g = desk({ on: true }); await g.look(); await g.asks([Q('Delete it?', ['Yes', 'No'])]); assert.match(await g.hears(), /This one is answered on the page or at the PC\.$/);
});
test('only to what this Echo read out or the session that is spoken to, never a guess between two, and what is not an answer goes its usual way', async () => {
  const d = desk(); await d.look(); const n = await d.asks([DB]); await d.say('the second one', 'bedroom'); assert.equal(d.open(n), 'open', 'nobody heard it there');
  await d.hears(); const m = await d.asks([Q('Which colour?', ['Red', 'Blue'])], OTHER); await d.hears(); assert.match((await d.say('the second one')).speech, /^Two sessions ask something, so nothing was sent\. Say, tell website/); assert.deepEqual([d.open(n), d.open(m)], ['open', 'open']); assert.equal((await d.say('blue')).speech, 'Blue. It goes on.'); assert.equal(d.open(n), 'open');
  const e = desk(); await e.look(); const k = await e.asks([DB]); await e.hears(); e.w.is[OTHER] = 'idle'; await e.say('Tell menu to look at the footer'); assert.match(e.sent[0].text, /look at the footer/); assert.match((await e.say('Tell website to look at the footer')).speech, /^I did not catch which one, so nothing was sent\./); assert.equal(e.open(k), 'open');
  e.w.guarded = false; await e.say('the first one'); assert.equal(e.open(k), 'open', 'a session without its guard');
});
test('two questions one after the other, by voice, and only then it is sent', async () => {
  const d = desk(); await d.look(); const n = await d.asks([DB, TOPS]); assert.match(await d.hears(), /^Website asks 2 things\. First: which database\?/); const r = await d.say('one'); assert.match(r.speech, /^Postgres\. Next: which toppings\? One, Nuts\./); assert.equal(r.listen, true); assert.equal(d.open(n), 'open');
  assert.equal((await d.say('one and three')).speech, 'Postgres; Nuts, Salt, coarse. It goes on.'); assert.deepEqual(d.w.got, { 'Which database?': 'Postgres', 'Which toppings?': 'Nuts, "Salt, coarse"' });
});
test('a click on the page counts in every mode while typing is on, once, for this question and whole; and a Show only with its own kind of tap', async () => {
  for (const mode of ['conversation', 'supervised', 'act']) {
    const d = desk({ ha: false, on: true, mode }); await d.look(); const n = await d.asks([Q('Delete `src/a/b.js`?', [['Yes', 'It is gone then'], 'No'])]), q = (await d.row()).quest, c = [{ picks: [0], own: '' }]; assert.deepEqual([q.web, q.state, q.list[0].text, q.list[0].options[0].about], [true, 'open', 'Delete `src/a/b.js`?', 'It is gone then'], 'as it was written');
    for (const bad of [{ n: 'f'.repeat(16), choices: c }, { n, id: OTHER, choices: c }, { n, choices: [] }, { n, choices: [...c, ...c] }, { n, choices: [{ picks: [7], own: '' }] }, { n, choices: c, age: 10_001 }, { n }]) { await d.d.onAnswer({ do: 'answer', id: SID, age: 5, ...bad }); assert.equal(d.open(n), 'open', JSON.stringify(bad)); }
    await d.tap('pick', { n: `${n}.0` }); assert.equal(d.open(n), 'open', 'no Show here'); d.w.answers = false; assert.equal((await d.tap('answer', { n, choices: c })).state, 'sent'); await d.tap('answer', { n, choices: [{ picks: [1], own: '' }] });
    assert.equal(readdirSync(d.store.dir).filter(f => /answer$/.test(f)).length, 1); assert.deepEqual(d.store.get(n).sent, { 'Delete `src/a/b.js`?': 'Yes' }, 'the first one stays'); assert.deepEqual(d.marks, []);
  }
  const off = desk({ ha: false, on: false }); await off.look(); const n = await off.asks([DB]); await off.d.onAnswer({ do: 'answer', id: SID, age: 5, n, choices: [{ picks: [0], own: '' }] }); assert.equal(off.open(n), 'open'); assert.equal((await off.row()).quest, undefined);
  const shut = desk({ ha: false, on: true }); await shut.look(); const m = await shut.asks([DB]); shut.w.is[SID] = 'busy'; assert.match((await shut.tap('answer', { n: m, choices: [{ picks: [0], own: '' }] })).no, /no longer open/); assert.equal(shut.open(m), 'open');
  const both = desk({ ha: false, on: true }); await both.look(); const x = await both.asks([DB]), y = await both.asks([DB], OTHER); await both.tap('answer', { n: x, id: OTHER, choices: [{ picks: [0], own: '' }] }); assert.deepEqual([both.open(x), both.open(y)], ['open', 'open'], 'the question of another session that waits as well');
  const show = desk(); await show.look(); const s = await show.asks([DB, TOPS]); assert.equal((await show.row()).quest.now, false, 'not yet read out'); await show.hears(); assert.equal((await show.row()).quest.now, true);
  for (const bad of ['', '.x', '.0', '.0.', '.0.9', '.0,1.0', '.0.1.2']) { await show.tap('pick', { n: s + bad }); assert.equal(show.open(s), 'open', bad); }
  await show.look(61_000); assert.equal((await show.row()).quest.now, false, 'and after a minute it rests'); const over = await show.tap('pick', { n: `${s}.1.0,2` }); assert.deepEqual([over.state, over.no], ['over', 'SQLite; Nuts, Salt, coarse. It goes on.']);
});
test('"it goes on" only when the transcript has our answer: another one was first at the PC, one that nobody takes comes back, and one that is lost is told', async () => {
  const d = desk({ ha: false, on: true }), c = [{ picks: [1], own: '' }]; d.w.answers = false; await d.look(); const n = await d.asks([DB]); assert.equal((await d.tap('answer', { n, choices: c })).state, 'sent'); await d.look(); assert.equal(d.open(n), 'sent');
  const back = (await d.look(6000)).find(s => s.id === SID).quest; assert.deepEqual([back.state, back.no], ['open', 'It was not taken. Try once more, or answer at the PC.']);
  await d.tap('answer', { n, choices: c }); rmSync(join(d.store.dir, `${n}.answer`)); appendFileSync(join(d.store.dir, `${n}.log`), `${JSON.stringify({ type: 'user', toolUseResult: { answers: { 'Which database?': 'Postgres' } }, message: { content: [{ type: 'tool_result', tool_use_id: `use${n}` }] } })}\n`); assert.deepEqual([(await d.row()).quest.state, (await d.row()).quest.no], ['over', 'It was answered at the PC.']);
  const e = desk({ ha: false, on: true }); e.w.answers = false; await e.look(); const m = await e.asks([DB]); await e.tap('answer', { n: m, choices: c }); rmSync(join(e.store.dir, `${m}.answer`)); assert.match((await e.look(13_000)).find(s => s.id === SID).quest.no, /^No word came back/);
  const f = desk({ ha: false, on: true }); await f.look(); const p = await f.asks([DB]); rmSync(join(f.store.dir, `${p}.json`)); await f.look(); assert.equal((await f.look(3000)).find(s => s.id === SID).quest.no, 'It was closed at the PC, without an answer from here.'); await f.look(20_000); assert.equal((await f.row()).quest, undefined);
});

// The two programs in a home of their own, a stand-in for the session with the real hooks, and a real browser
async function box({ mode, typing = true } = {}) {
  const home = join(ROOT, `h${++homes}`), at = (...p) => join(home, ...p), port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); }), put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); };
  put('.config/talk-it-done/config.json', { secret: SECRET, mqtt: { url: null } }); put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing, mode } }); const s = await pretendSession(home); after(s.close); let log = '';
  const start = name => { const p = spawn(process.execPath, [join(REPO, `service/src/${name}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); children.add(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); return p; };
  const S = at('.local/state/talk-it-done'); start('screen'); await until('the page', () => fetch(`http://127.0.0.1:${port}/`).then(r => r.ok, () => false)); await until('its folder', () => existsSync(join(S, 'screen'))); const main = start('main'); await until('somebody can answer', () => existsSync(join(S, 'questions/on')) && existsSync(join(S, 'status.json')));
  writeFileSync(join(S, 'screen/code.json'), JSON.stringify({ hash: hash('c'.repeat(43)).toString('hex'), until: Date.now() + 90_000 })); return { s, S, main, port, log: () => log, address: `http://127.0.0.1:${port}/#code=${'c'.repeat(43)}`, left: () => readdirSync(join(S, 'questions')).filter(f => f !== 'on') };
}
const IN = "document.getElementById('page').contentWindow", ST = "document.querySelector('#type .st').textContent", PANEL = "!document.querySelector('#type .quest').hidden", CHOICE = k => `document.querySelectorAll('#type .qo')[${k}]`, OWN = "document.querySelector('#type .qf input')", GO = "document.querySelector('#type .qf .go')";
const hand = tab => ({ text: text => tab.send('Input.insertText', { text }), async enter() { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); },
  async click(find) { const [x, y] = await tab(`(()=>{const e=${find};e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); } });
test('on the page: a click answers, "it goes on" comes from the transcript, the PC may be first, and an answer is no yes', { skip: noChrome, timeout: 170_000 }, async t => {
  const b = await box({ mode: 'act' }), { s } = b, c = await startChrome(b.address, join(ROOT, 'c1'), ['--window-size=1200,800']), tab = c.first, h = hand(tab), says = re => until(`the words ${re}`, async () => re.test(await tab(ST).catch(() => ''))); t.after(c.close);
  await until('the session', () => tab(`!!${IN}.fed&&${IN}.oneOpen('${SID}')==='${SID}'`).catch(() => false)); await until('the field', () => tab("document.activeElement===document.querySelector('#type textarea')")); await h.text('Clean up'); await until('it can go', () => tab("!document.querySelector('#type .go').disabled")); await h.enter(); await until('it arrives', () => s.got.length === 1).catch(async err => { throw new Error(`${err.message}: ${await tab(ST)} ${b.log()}`); }); await says(/works on it/); assert.equal(b.s.record().mode, 'act');
  // What a session writes is text only, and what stands in the field stays
  await h.text('Half a sentence'); const evil = '<img src=x onerror="bad=1">Which one?', first = s.asks([Q(evil, [['<b>Postgres</b>', 'About <i>it</i>'], 'SQLite', 'Salt, coarse'])]); await until('the question', () => tab(PANEL)); assert.equal(await tab("document.querySelector('#type .qt').textContent"), evil); assert.equal(await tab("document.querySelectorAll('#type .quest img,#type .quest i').length"), 0); assert.equal(await tab(`${CHOICE(0)}.textContent`), '<b>Postgres</b>About <i>it</i>');
  assert.equal(await tab(`[...${IN}.document.querySelectorAll('.job')].length>=0&&${IN}.oneOpen('')`), SID); assert.equal(await tab(`!!${IN}.choosing&&${IN}.choosing()`), false, 'the page inside does not show it as well');
  await tab(`${CHOICE(1)}.click()`); await h.text('1'); await h.enter(); await wait(900); assert.equal(first.child.exitCode, null, 'neither a script nor a key');
  await h.click(CHOICE(2)); assert.deepEqual((await first.over).decision.updatedInput.answers, { [evil]: 'Salt, coarse' }); await says(/^Salt, coarse\. It goes on\.$/); assert.equal(await tab(PANEL), false); assert.equal(await tab("document.querySelector('#type textarea').value"), 'Half a sentence'); assert.deepEqual(b.left(), []);
  // The answer was no yes: all three still wait
  for (const command of ['rm a', 'git push', 'gh pr comment 1']) assert.equal(await s.does('Bash', { command }), 'deny', command); assert.equal(s.record().sure, undefined); assert.equal(s.got.length, 1);
  // Even when the question itself was about deleting
  const about = s.asks([Q('Delete a?', ['Yes, delete it', 'No'])]); await until('the question', () => tab(PANEL)); await wait(900); await h.click(CHOICE(0)); await about.over; assert.equal(await s.does('Bash', { command: 'rm a' }), 'deny'); assert.match(await s.reason('Bash', { command: 'rm a' }), /Needs yes: delete/);
  // The PC is first
  const two = s.asks([DB]); await until('the question', () => tab(PANEL)); two.pc({ 'Which database?': 'Postgres' }); assert.equal(await two.over, null); await says(/^It was answered at the PC\.$/); const three = s.asks([DB]); await until('the question', () => tab(PANEL)); three.pc(null); assert.equal(await three.over, null); await says(/^It was closed at the PC/); assert.deepEqual(b.left(), []);
  // Two in one, with several choices and own words, back and forth
  const four = s.asks([DB, TOPS]); await until('the question', () => tab(PANEL)); await wait(900); await h.click(CHOICE(0)); await until('the second', async () => /toppings/.test(await tab("document.querySelector('#type .qt').textContent"))); assert.equal(await tab(`${GO}.disabled`), true); await wait(900); await h.click("document.querySelector('#type .qf button')"); await wait(900); await h.click(CHOICE(1)); await wait(900); await h.click(CHOICE(0)); await h.click(CHOICE(2)); await h.click(CHOICE(1)); await h.click(CHOICE(1)); assert.equal(four.child.exitCode, null);
  await h.click(OWN); await h.text('and figs'); await h.click(GO); assert.deepEqual((await four.over).decision.updatedInput.answers, { 'Which database?': 'SQLite', 'Which toppings?': 'Nuts, "Salt, coarse", and figs' }); await says(/^SQLite; Nuts, Salt, coarse, and figs\. It goes on\.$/);
  const five = s.asks([DB]); await until('the question', () => tab(PANEL)); await wait(900); await h.click(OWN); await h.text('Neither: a "plain" file'); await h.enter(); assert.deepEqual((await five.over).decision.updatedInput.answers, { 'Which database?': 'Neither: a "plain" file' }); await says(/It goes on\.$/);
  // It fits in a small window too, also with four long ones. The service ends: the hook goes on, and is gone with the session
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }); const six = s.asks([Q(`Which ${'long '.repeat(60)}?`, ['a', 'b', 'c', 'd'].map(l => [l.repeat(60), 'words '.repeat(40)]))]); await until('the question', () => tab(PANEL)); assert.deepEqual(await tab("(()=>{const r=document.querySelector('#type .quest').getBoundingClientRect(),q=document.querySelector('#type .qb');return[r.left>=0,r.right<=innerWidth,r.bottom<=innerHeight+.5,q.scrollWidth<=q.clientWidth+1,q.clientHeight>150]})()"), Array(5).fill(true));
  b.main.kill('SIGTERM'); await until('nobody can answer', () => !existsSync(join(b.S, 'questions/on'))); await wait(600); assert.equal(six.child.exitCode, null, 'a new start of the service is no end'); six.child.kill('SIGTERM'); await six.over; assert.deepEqual(b.left(), []);
  assert.equal(await tab('window.bad===undefined'), true); assert.doesNotMatch(b.log(), /Postgres|SQLite|database|topping|figs|plain|k{43}/i);
});
test('on a Show, in both looks: big buttons for the session that is open and for a minute after it was read out, and a page that rests has no word of it', { skip: noChrome, timeout: 120_000 }, async t => {
  for (const who of ['rachel', 'line']) {
    const f = join(ROOT, `${who}.html`); writeFileSync(f, page({}, true, who)); const c = await startChrome(f, join(ROOT, `s${who}`), ['--window-size=960,454']), tab = c.first, h = hand(tab); t.after(c.close); await tab.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 454, deviceScaleFactor: 1, mobile: false }); await until('the page', () => tab("typeof choosing==='function'&&typeof poll==='function'").catch(() => false));
    const list = [{ head: 'Data', text: 'Which database?', multi: false, options: [{ label: '<b>Postgres</b>', about: 'A server of its own' }, { label: 'SQLite', about: 'One small <b>thing</b>' }] }, { head: '', text: 'Which toppings?', multi: true, options: ['Nuts', 'Honey', 'Salt, coarse', 'Pepper'].map(label => ({ label, about: 'With a few words about what that would mean here' })) }];
    const board = (more, voice = true) => tab(`sessions(${JSON.stringify({ voice, sessions: [{ id: SID, name: 'Website', state: 'waiting', doing: 'has a question', since: Date.now(), asked: '', said: '', can: ['read'], ...(more && { quest: { n: 'abc', state: 'open', web: false, no: '', good: false, now: false, list, ...more } }) }], closed: null })})`), up = () => tab('choosing()'), words = () => tab("document.getElementById('choices').innerText"), taps = () => tab('JSON.parse(poll()).taps').then(l => l.filter(x => x.do === 'pick')), seen = () => tab("document.body.innerText.includes('Which database')");
    await board({}); assert.deepEqual([await up(), await seen()], [false, false], 'at rest nothing of it'); await board({ web: true, now: true }); assert.equal(await up(), false, 'the browser has it below the page'); await board({ now: true }, false); assert.equal(await up(), false, 'Voice is off');
    await board({ now: true }); assert.equal(await up(), true); assert.match(await words(), /Website, 1 of 2/); assert.equal(await tab("document.querySelectorAll('#choices .ch-one b b,#choices .ch-one span b').length"), 0);
    // Nothing is cut, nothing lies on something else, and it covers the numbers
    const fits = () => tab("(()=>{const L=document.getElementById('choices'),r=e=>e.getBoundingClientRect(),k=[...L.querySelectorAll('.ch-name,.ch-ask,.ch-one,.ch-foot')].map(r),b=[...L.querySelectorAll('.ch-one')];return[k.every(a=>a.left>=0&&a.right<=960&&a.bottom<=455),k.every((a,i)=>k.every((b,j)=>i===j||a.right<=b.left+.5||b.right<=a.left+.5||a.bottom<=b.top+.5||b.bottom<=a.top+.5)),b.every(e=>e.scrollHeight<=e.clientHeight+1&&r(e).height>=70),r(L).width===960&&getComputedStyle(L).opacity==='1',document.elementFromPoint(480,430)===L||L.contains(document.elementFromPoint(480,430))]})()"); assert.deepEqual(await fits(), Array(5).fill(true));
    await tab("mood('listening',false)"); assert.equal(await up(), false, 'while it listens that is seen'); await tab("mood('resting',false)"); assert.equal(await up(), true); await wait(500); const at = k => `document.querySelectorAll('#choices .ch-one')[${k}]`; await h.click(at(1)); assert.match(await words(), /Which toppings/); assert.deepEqual(await fits(), Array(5).fill(true)); assert.deepEqual(await taps(), []); await wait(500);
    await h.click(at(4)); assert.deepEqual(await taps(), [], 'nothing was chosen yet'); await h.click(at(0)); await h.click(at(2)); await h.click(at(4)); const [p, ...more] = await taps(); assert.deepEqual([p.do, p.id, p.n, more.length], ['pick', SID, 'abc.1.0,2', 0]); assert.match(await words(), /On its way/); await h.click("document.getElementById('choices')"); assert.deepEqual(await taps(), [], 'once');
    await board({ state: 'over', no: 'SQLite; Nuts, Salt, coarse. It goes on.', list: [] }); assert.match(await words(), /It goes on/); await until('it goes', async () => !await up(), 8000); await board({ n: 'def', no: 'This one is answered at the PC.' }); assert.equal(await up(), false);
    // Opened by hand: there it stands, without a button when it is not for here, and the cross puts it away
    await tab("openPage('sessions')"); await wait(700); await h.click(who === 'line' ? "document.querySelector('[data-do=one]')" : "document.querySelector('.job')"); await until('it stands there', up); assert.match(await words(), /This one is answered at the PC\./); assert.equal(await tab("document.querySelectorAll('#choices .ch-one').length"), 0); await wait(500); await h.click("document.querySelector('#choices .ch-x')"); await until('put away', async () => !await up()); await wait(700); assert.equal(await up(), false); await c.close();
  }
});
