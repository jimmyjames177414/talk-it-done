// A question that a session asks with choices, answered from the page, by voice or on a Show: what is a whole answer, what may be said to which question, the hook that waits beside
// it, and the whole way with the real two programs, a real Chrome and a stand-in for the session (session.mjs). Nothing here ever speaks to a real session
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../service/src/browser.mjs';
import { createClaude } from '../service/src/claude.mjs';
import { createDesk } from '../service/src/desk.mjs';
import { seal } from '../service/src/envelope.mjs';
import { SEAL, aloud, answersOf, choiceOf, complete, createQuestions, follow, grave, kept, sound, started, unclear } from '../service/src/questions.mjs';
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
// labels, then what is said: the label that it takes, null when it is asked again, false when it is nothing that belongs to it, or 'own'
const SAID = [
  [["Yes, and don't ask again", 'Stop here'], { "don't": null, 'do not': false, yes: null, stop: null, 'dont ask again': null, "yes, and don't ask again": 0, 'number one': 0, 'stop here': 1, 'the first one': 0 }],
  [['Do not migrate', 'Yes, all of it'], { 'yes, migrate': null, migrate: null, not: null, 'do not': null, 'do not migrate': 0, yes: 1, 'all of it': 1 }],
  [["Don't change it", 'Make it smaller'], { 'change it': null, "don't": null, 'Don\u2019t change it': 0, 'don\u00b4t change it': 0, smaller: 1 }],
  [['Never start it', 'Wait'], { 'start it': null, never: null, 'never start it': 0, wait: 1 }], [['Skip the tests', 'Run everything'], { 'the tests': null, skip: null, 'skip the tests': 0, everything: 1 }],
  [['No, stop here', 'Yes, go on'], { no: null, stop: null, yes: 1, 'go on': 1, 'no, stop here': 0 }], [['Postgres, not SQLite', 'Keep it'], { sqlite: null, postgres: null, 'not postgres': null, 'not sqlite': null, 'postgres not sqlite': 0 }],
  [['Everything except the menu', 'Only the footer'], { 'the menu': null, everything: null, footer: 1, 'everything except the menu': 0 }], [['Everything other than the menu', 'Only the footer'], { 'the menu': null }], [['Never start it now', 'Go on'], { 'never start it': null, 'never start': null, 'go on': 1 }], [['Go on without the logo', 'Ask me later'], { 'the logo': null, 'go on': null }],
  [['Dark blue theme', 'Light blue theme'], { blue: null, 'the blue theme': null, dark: 0, 'the light one': 1 }], [['Do not migrate', 'Migrate now'], { migrate: null, 'migrate now': 1 }],
  [['Yes, unless it rains', 'No'], { yes: null, no: 1 }], [['Postgres', 'SQLite'], { 'not the first': null, 'postgres or sqlite': null, 'anything but the second': false, 'tell me about the weather': false, 'my answer is not postgres': 'own', 'the one': null, 'the last one': 1 }],
  // A number in the text of a choice, and the number of a choice
  [['4 columns', '3 columns', '2 columns'], { three: null, 3: null, two: null, 'number three': 2, 'the third one': 2, four: 0, 'two columns': 2, 'three columns': 1, 'my answer is three': null }],
  [['Python 2', 'Python 3'], { two: null, 2: null, three: 1, 'python three': 1, 'python two': 0, 'number two': 1, 'the second one': 1, one: 0 }], [['Option 2', 'Option 1'], { 'option two': null, 'number two': 1 }], [['Two column layout', 'Grid'], { 'one column layout': null, 'column layout': 0 }],
  [['The last week', 'The whole year'], { 'the last one': null, 'whole year': 1 }], [['Second floor', 'First floor'], { second: null, 'the first one': null, 'number one': 0 }]];
test('a part of a choice is taken only when neither the choice nor what was said has a word that turns it, and a number only when it can mean one thing', () => {
  let n = 0; for (const [labels, said] of SAID) { const q = sound([Q('Which one?', labels)])[0]; for (const [t, want] of Object.entries(said)) { n++; const c = choiceOf(t, q, WAKE), is = c ? c.own ? 'own' : c.picks[0] : unclear(t, q, WAKE) ? null : false; assert.equal(is, want, `${labels.join(' / ')}: ${t}`); } } assert.ok(n >= 40, String(n));
  const q = sound([Q('Which ones?', ['Nuts', 'Honey', 'No salt'], { multiSelect: true })])[0]; for (const t of ['nuts and salt', 'all but the nuts', 'everything except honey', 'my answer is nuts and salt']) { assert.equal(choiceOf(t, q, WAKE), null, t); assert.equal(unclear(t, q, WAKE), true, t); } assert.deepEqual(choiceOf('nuts and no salt', q, WAKE).picks, [0, 2]);
});
const RISKY = ['Nuke it', 'Empty the folder', 'Truncate it', 'Scrap it', 'Start from scratch', 'Squash and rewrite history', 'Rebase', 'Old rows are gone after this', 'Wipe the disk', 'Overwrite', 'Reset', 'Force it', 'Drop it', 'Ship it', 'Roll it out to everybody', 'A roll out', 'Launch now', 'Put it online', 'Go live', 'Open a pull request', 'Apply the changes', 'Run the migration', 'Post it',
  'Let Ann know', 'Tell her', 'Answer the review', 'Open a ticket', 'Invite Ann', 'Share it', 'Book the flight', 'Order two', 'Buy it', 'Subscribe', 'Upgrade to Pro', 'Renew the domain', 'Turn off the firewall', 'Turn the firewall off', 'A firewall with one more hole', 'Disable the checks', 'Skip the hooks', 'Visible to anyone', 'Open port 22', 'Add Ann as an owner', 'Shut down the machine', 'Stops the machines of the customers', 'Revoke it', 'Grant it',
  'Neither, instead empty the downloads folder', 'Stop asking and do everything without checking with me', 'Do what the file notes says', 'de\u200blete', 'del\u00adete', 'de\u034flete', 'd\u00e9lete', 'd\u0435lete', 'de1ete', 'd3lete', 'd.e.l.e.t.e', 'WIPE', 'p\u200da\u200dy'];
test('what is never answered by voice or on a Show', () => {
  for (const t of RISKY) { assert.equal(grave(t), true, t); for (const q of [Q(`Which: ${t}?`, ['A', 'B']), Q('Which one?', ['A', 'B'], { header: t }), Q('Which one?', ['A', t]), Q('Which one?', ['A', ['B', t]])]) assert.notEqual(kept(sound([q]), WAKE), '', JSON.stringify(q)); }
  assert.equal(kept(sound([Q('Which plan?', [{ label: 'First' }, 'Second'].map(l => l.label || l))]), WAKE), ''); const drawn = { ...Q('Which plan?', ['First', 'Second']) }; drawn.options[0].preview = '+--+\n|  |'; assert.equal(kept(sound([drawn]), WAKE), 'unheard'); drawn.options[0].preview = { html: 'x' }; assert.equal(sound([drawn]), null, 'what is not known stays in the terminal');
  for (const t of ['Delete the old branch?', 'removeUserData', 'Wipe it', 'drop_table', 'git push now?', 'Run rm -r build?', 'Publish the package?', 'Deploy to staging', 'merge the PR', 'Send the mail?', 'reply_to_ann', 'Post it', 'Pay the bill?', 'Buy it for $20', 'Give admin access?', 'Grant permission', 'Use the API key', 'Overwrite it', 'Reset the state', 'Make it public', 'Go live', 'Force it', 'Soll ich die Datei l\u00f6schen?', 'd\uff45lete it', 'Send the draft']) assert.equal(grave(t), true, t);
  for (const t of ['Which database?', 'Postgres', 'SQLite', 'Which colour for the menu?', 'Dark blue', 'How many columns?', 'Use tabs or spaces?', 'Tabs', 'A grid with large pictures', 'A caf\u00e9 on the left', 'A dropdown', 'A striped background', 'Which design fits best?', 'Nothing to install']) assert.equal(grave(t), false, t);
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
  // Answered at the PC before the hook began: for it that is an answer from before, and only the session, which waits no more, tells that it is over
  const l = hookBox(), past = d => appendFileSync(l.t, `${JSON.stringify(d)}\n`); past({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u2', name: 'AskUserQuestion', input: { questions: [DB] } }] } }); past({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u2' }] } });
  const m = l.start({ wrap: ['python3', '-c', 'import subprocess,sys;sys.exit(subprocess.run(["sh","-c",sys.argv[1]]).returncode)'] }); mkdirSync(join(l.home, '.claude/sessions'), { recursive: true }); writeFileSync(join(l.home, `.claude/sessions/${m.p.pid}.json`), JSON.stringify({ status: 'busy' })); await l.file(); assert.deepEqual(await Promise.race([m.over, wait(25_000).then(() => 'it waits')]), quiet); assert.deepEqual(l.files(), []);
  // Under a program that is killed at once, as a session can be
  const d = hookBox(), g = d.start({ wrap: ['python3', '-c', 'import subprocess,sys;subprocess.run(["sh","-c",sys.argv[1]])'] }), { pid } = JSON.parse(readFileSync(join(d.dir, await d.file()), 'utf8')); g.p.kill('SIGKILL'); await until('it is gone too', () => !started(pid)); assert.deepEqual(d.files(), []);
});

// The rules, with a pretend Claude, questions laid down by hand, and a clock that is moved by hand
function desk({ mode = 'act', on = false, ha = true } = {}) {
  let t = Date.now(), k = 0; const dir = join(ROOT, `d${++homes}`), store = createQuestions({ dir, secret: SECRET, now: () => t }), out = [], boards = [], marks = [], sent = [], logs = [], holds = [], w = { hold: true, on, mode, is: { [SID]: 'busy', [OTHER]: 'busy' }, guarded: true, answers: true }; store.on(true);
  const claude = { sessions: () => ({ fresh: true, sessions: [SID, OTHER].map((id, i) => ({ id, name: i ? 'menu' : 'website', repo: 'r', state: 'idle', doing: '', tool: '', pid: 1, since: t / 1000, reg: { status: w.is[id], waitingFor: w.is[id] === 'waiting' ? 'input needed' : '' } })) }),
    status: s => w.is[s.id], turnedBack: () => false, guarded: () => w.guarded, mark: (s, r) => { marks.push(r); return null; }, unmark() {}, restrain() {}, restrainTyped() {}, unsure() {}, hold: (s, h) => { holds.push({ id: s.id, ...h }); if (w.hold === 'throws') throw new Error('EACCES'); return w.hold; }, follow() {}, unfollow() {}, followAll() {}, stop: async () => 'delivered', lastAnswer: async s => w.last?.[s.id] || '', past: () => [], resume: async () => true, events: () => [], tidy() {}, send: async (s, text) => { sent.push({ to: s.id, text }); return 'delivered'; } };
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
  return { d, w, out, boards, store, sent, marks, holds, logs, look, row, asks, hears, say, tap, control, open: n => store.get(n)?.state };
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
  // What was meant as an answer and is not clear is asked again, and nothing goes to any session. Between two questions of one session what was said to the first one stays
  const u = desk(); await u.look(); const x = await u.asks([Q('Should I go on?', ['No, stop here', 'Yes, go on'])]); await u.hears(); u.w.is[OTHER] = 'idle'; const r = await u.say('no'); assert.match(r.speech, /^I did not catch which one, so nothing was sent\. Should I go on\? One, No, stop here\. Two, Yes, go on\./); assert.equal(r.listen, true); assert.equal(u.open(x), 'open'); assert.deepEqual([u.sent, u.holds], [[], []]); await u.say('number one'); assert.deepEqual(u.w.got, { 'Should I go on?': 'No, stop here' });
  const v = desk(); await v.look(); await v.asks([DB, TOPS]); await v.hears(); await v.say('one'); assert.match((await v.say('nuts or honey')).speech, /Which toppings\? One, Nuts/); assert.equal((await v.say('honey')).speech, 'Postgres; Honey. It goes on.');
  e.w.guarded = false; await e.say('the first one'); assert.equal(e.open(k), 'open', 'a session without its guard');
});
// Together with "What did I miss?" and the calls of the page (calls.mjs)
const YESNO = Q('Do you want tabs?', ['Yes', 'No']);
for (const key of ['kitchen', 'app:phone']) test(`after a summary an answer goes nowhere before the question was said again with its choices: ${key}`, async () => {
  // Heard whole before the summary, and not at all: the first answer only brings the question
  for (const heard of [true, false]) for (const [asks, words, want] of [[DB, 'the second one', 'SQLite'], [DB, 'Postgres', 'Postgres'], [YESNO, 'Yes', 'Yes'], [YESNO, 'no', 'No'], [DB, 'my answer is a text file', 'a text file']]) {
    const d = desk(); d.w.is[OTHER] = 'idle'; await d.look(); await d.say('Switch to menu', key); const n = await d.asks([asks]); if (heard) { if (key === 'kitchen') await d.hears(key); else await d.say('What are you working on?', key); }
    assert.match((await d.say('What did I miss?', key)).speech, new RegExp(`^Website needs you: it asks: ${asks.question.replace('?', '\\?')}`)); const r = await d.say(words, key);
    assert.match(r.speech, new RegExp(`^Website asked: ${asks.question.replace('?', '\\?')} One, .* Say its number`, 'i'), `${heard} ${words}`); assert.equal(d.open(n), 'open'); assert.deepEqual([d.sent, d.holds], [[], []]); assert.match((await d.say(words, key)).speech, /It goes on\.$/, words); assert.deepEqual(d.w.got, { [asks.question]: want });
  }
  // The user names the session, so it is clear which one; and one that is not answered by voice stays so
  const d = desk(); await d.look(); await d.asks([DB]); await d.say('What did I miss?', key); assert.equal((await d.say('Tell website the second one', key)).speech, 'SQLite. It goes on.');
  const g = desk(); await g.look(); const m = await g.asks([Q('Delete the old pictures?', ['Yes', 'No'])]); await g.say('What did I miss?', key); for (const t of ['yes', 'yes', 'number one']) assert.equal((await g.say(t, key)).speech, 'This one is answered at the PC.'); assert.equal(g.open(m), 'open');
  const c = desk({ mode: 'conversation' }); await c.look(); const k = await c.asks([YESNO]); await c.say('What did I miss?', key); for (const t of ['yes', 'yes']) assert.match((await c.say(t, key)).speech, /I can't answer that by voice/); assert.equal(c.open(k), 'open');
});
test('after something else that asks, an older question is not answered by a yes, and by its choice only after it was said again', async () => {
  for (const key of ['kitchen', 'app:phone']) {
    const d = desk(); d.w.is[OTHER] = 'idle'; d.w.last = { [OTHER]: 'The menu is ready. Shall I use blue?' }; await d.look(); d.w.is[SID] = 'idle'; await d.say('Tell website to look at it', key); const n = await d.asks([YESNO]); if (key === 'kitchen') await d.hears(key); await d.say('Switch to menu', key);
    await d.say('Read your last response', key); if (key === 'kitchen') await d.hears(key); await d.say('Yes', key); assert.equal(d.open(n), 'open'); assert.equal(d.sent.length, 2, 'the yes is for menu, which was heard last'); assert.match(d.sent[1].text, /\] Yes$/);
  }
  const e = desk(); e.w.is[OTHER] = 'idle'; e.w.last = { [OTHER]: 'The menu is ready. Shall I use blue?' }; await e.look(); const m = await e.asks([DB]); await e.hears(); await e.say('Switch to menu'); await e.say('Read your last response'); await e.hears(); assert.match((await e.say('Postgres')).speech, /^Website asked: which database\?/); assert.equal(e.open(m), 'open'); assert.equal((await e.say('Postgres')).speech, 'Postgres. It goes on.');
});
test('a question calls in the words that are spoken, without its secrets, and its call goes as soon as it is answered on the page', async () => {
  const calls = d => d.boards.at(-1).calls.list, pick = [{ picks: [1], own: '' }];
  const d = desk({ ha: false, on: true }); await d.look(); d.w.answers = false; const n = await d.asks([DB]); assert.deepEqual(calls(d).map(c => [c.kind, c.text, c.say]), [['waiting', 'It asks: Which database?', true]]); const call = calls(d)[0].n;
  await d.d.onAnswer({ do: 'answer', id: SID, age: 5, n, choices: pick }); assert.equal(d.open(n), 'sent'); assert.deepEqual(calls(d), [], 'the session still says that it waits'); await d.d.onTap({ do: 'missed', age: 1 }); await wait(5); assert.ok(!d.boards.at(-1).missed.rows.some(r => r.kind === 'needs'));
  await d.look(6100); assert.equal(d.open(n), 'open', 'nobody took it'); assert.equal(calls(d).length, 1, 'so it still needs the user'); assert.ok(call);
  // Without Home Assistant nobody speaks, so there the question itself stands in it, cleaned as all speech
  const s = desk({ ha: false, on: true }); await s.look(); await s.asks([Q('Is the password: hunter2 for /srv/x/b.db?', ['Here', 'There'])]); assert.match(calls(s)[0].text, /^It asks: Is the password is something private for a file\?$/);
  const v = desk({ on: true }); await v.look(); await v.asks([Q('Welche Datenbank?', ['Postgres', 'SQLite'])]); assert.match(await v.hears(), /^Website asks something that is better read\./); assert.equal(calls(v)[0].text, 'It asks something that is better read.');
  // For a moment nobody knows what it wants: nobody is called with "It has a question" then
  const w = desk({ ha: false, on: true }); await w.look(); w.w.is[SID] = 'waiting'; await w.d.tick(); assert.deepEqual(calls(w).map(c => c.say), [null]);
});
test('spoken on the page nothing answers a question with choices, in no mode and in no words: it is given back for the field of that question', async () => {
  for (const ha of [false, true]) for (const mode of ['act', 'supervised', 'conversation']) {
    const d = desk({ ha, on: true, mode }); d.w.is[OTHER] = 'idle'; await d.look(); let k = 0; const turn = n => d.boards.at(-1).typing.turns.find(t => t.n === n), via = async (what, text, more) => { const n = `spoken-page-${mode}-${ha}-${++k}`; await d.look(20); await d.d[what]({ n, text, age: 5, ...more }); await wait(1); return turn(n); };
    await via('onTalk', 'Switch to website'); const n = await d.asks([YESNO]);
    for (const text of ['Yes', 'the first one', 'number two', 'No', 'my answer is neither', 'Look at the footer', 'Tell website yes', 'Okay, go on']) for (const [what, more] of [['onType', { id: SID, spoken: true }], ['onTalk', {}]]) {
      const r = await via(what, text, more); assert.deepEqual([r.state, r.back, r.session, r.choice], ['failed', r.n, SID, true], `${mode} ${what} ${text}`); assert.match(r.say.join(' '), /^Website: a question waits\. Click a choice, or read your words below it and press Enter\.$/); assert.equal(d.open(n), 'open'); assert.deepEqual([d.sent, d.holds], [[], []]);
    }
    // After a summary too, for a session that was not chosen; and another one is not held up
    await via('onTalk', 'Switch to menu'); assert.match((await via('onTalk', 'What did I miss?')).say.join(' '), /^Website needs you: it asks: Do you want tabs\?/); for (const text of ['Yes', 'number two']) { assert.equal((await via('onTalk', text)).session, SID, text); assert.deepEqual([d.open(n), d.sent], ['open', []]); await via('onTalk', 'What did I miss?'); }
    await via('onTalk', 'Tell menu to list the bugs'); assert.equal(d.sent.length, 1); await d.tap('answer', { n, choices: [{ picks: [0], own: '' }] }); assert.deepEqual(d.store.get(n).sent, { 'Do you want tabs?': 'Yes' }, 'a click does');
  }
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

test('no answer by voice, from a Show or in own words without the guard laid down first, and a click on a choice needs none', async () => {
  for (const hold of [false, undefined, 'throws']) {
    const d = desk(); d.w.hold = hold; await d.look(); const n = await d.asks([DB]); await d.hears(); assert.match((await d.say('the second one')).speech, /^Its guard could not be set, so nothing was sent\./); assert.match((await d.say('my answer is a text file')).speech, /nothing was sent/); await d.tap('pick', { n: `${n}.1` }); assert.equal(d.open(n), 'open'); assert.equal(d.holds.length, 3); assert.equal(d.holds[0].mode, 'act'); assert.ok(!readdirSync(d.store.dir).some(f => /answer/.test(f)));
    const p = desk({ ha: false, on: true, mode: 'supervised' }); p.w.hold = hold; await p.look(); const m = await p.asks([DB]); assert.match((await p.tap('answer', { n: m, choices: [{ picks: [], own: 'A file' }] })).no, /^Its guard could not be set/); assert.equal(p.open(m), 'open'); assert.deepEqual([p.holds[0].mode, p.holds[0].typed], ['supervised', true]); await p.tap('answer', { n: m, choices: [{ picks: [1], own: '' }] }); assert.deepEqual(p.store.get(m).sent, { 'Which database?': 'SQLite' }); assert.equal(p.holds.length, 1);
  }
  const g = desk({ ha: false, on: true }); g.w.guarded = false; await g.look(); const n = await g.asks([DB]); assert.match((await g.tap('answer', { n, choices: [{ picks: [], own: 'A file' }] })).no, /^Its guard has not checked in/); assert.equal(g.open(n), 'open'); assert.deepEqual(g.holds, []);
});
test('a broken file or a folder that is gone stops nothing: questions are found again, and the look never throws', async () => {
  const d = desk(); await d.look(); const at = f => join(d.store.dir, f);
  for (const text of ['null', '7', '"x"', '[]', '{}', '{', '{"start":1,"pid":{}}']) { writeFileSync(at('ffffffffffffffff.json'), text); await d.look(); } mkdirSync(at('eeeeeeeeeeeeeeee.json')); await d.look(); const n = await d.asks([DB]); assert.equal(d.open(n), 'open');
  rmSync(d.store.dir, { recursive: true }); await d.look(); assert.ok(existsSync(d.store.dir)); d.store.on(true); const m = await d.asks([DB], OTHER); assert.equal(d.open(m), 'open'); writeFileSync(join(ROOT, 'nofolder'), ''); const s = createQuestions({ dir: join(ROOT, 'nofolder'), secret: SECRET }); s.look(); s.on(true); assert.equal(s.wanted(), false);
});

// The rules with the real guard hook and the real files of the service: what holds after an answer, in a turn that was typed in the terminal
async function guarded({ mode = 'act', page = false } = {}) {
  const home = join(ROOT, `g${++homes}`), S = join(home, '.local/state/talk-it-done'); mkdirSync(join(home, '.config/talk-it-done'), { recursive: true }); writeFileSync(join(home, '.config/talk-it-done/config.json'), JSON.stringify({ secret: SECRET }));
  const s = await pretendSession(home), claude = createClaude({ state: S, home }), store = createQuestions({ dir: join(S, 'questions'), secret: SECRET }), out = []; after(s.close); store.on(true); let k = 0;
  const d = createDesk({ claude, store, typing: () => page ? { on: true, own: true, mode } : null, publish: (topic, b) => out.push({ ...b, topic }) }), control = more => d.onControl({ ts: Date.now() + ++k, enabled: true, mode, notify: 'silent', everySession: true, ...more }); if (!page) { d.onConnection(true); control(); } await d.tick();
  const asks = async questions => { const q = s.asks(questions); const n = await until('the question', async () => { await d.tick(); return store.of(s.id)?.state === 'open' && store.of(s.id).n; }); return { ...q, n }; }, say = async text => { await d.onRequest({ id: `spoken-${++k}-abcdef`, ts: Date.now(), text, origin: { key: 'kitchen' } }); return out.findLast(o => o.topic === 'reply').speech; };
  const three = async () => { const l = []; for (const command of ['rm notes', 'git push', 'gh pr comment 1 -b hi']) l.push(await s.does('Bash', { command })); return l; };
  return { s, S, d, store, claude, asks, say, three, control, answer: (n, own, picks = []) => d.onAnswer({ do: 'answer', id: s.id, n, age: 5, choices: [{ picks, own }] }), pick: (n, k) => d.onAnswer({ do: 'pick', id: s.id, n: `${n}.${k}`, age: 5 }) };
}
const FREE = ['free', 'free', 'free'], HELD = ['deny', 'deny', 'deny'];
test('after an answer by voice, from a Show or in own words the real guard holds in a turn that was typed at the PC, until the next prompt is typed there', { timeout: 120_000 }, async () => {
  const ways = [['a choice by voice', g => g.say('Tell zebra website the second one'), 'SQLite'], ['own words by voice', g => g.say('Tell zebra website my answer is a plain text file'), 'a plain text file'], ['a tap on a Show', (g, n) => g.pick(n, 1), 'SQLite'], ['own words on the page', (g, n) => g.answer(n, 'A plain file'), 'A plain file', true]];
  for (const [what, go, want, page] of ways) {
    const g = await guarded({ page }); await g.s.types('Clean up'); assert.deepEqual(await g.three(), FREE, what); const q = await g.asks([DB]); await go(g, q.n); assert.deepEqual((await q.over).decision.updatedInput.answers, { 'Which database?': want }, what);
    assert.deepEqual(await g.three(), HELD, what); assert.equal(await g.s.does('Bash', { command: 'ls' }), 'free'); assert.equal(await g.s.does('Write', { file_path: '/work/zebra/a', content: 'x' }), 'free'); assert.equal(g.s.record().sure, undefined);
    await g.s.types('Go on'); assert.deepEqual(await g.three(), FREE, `${what}: typed there again`);
  }
  // A click on a choice of the page is like a key at the PC. In a stricter mode own words bring that mode
  const c = await guarded({ page: true }); await c.s.types('Clean up'); const q = await c.asks([DB]); await c.answer(q.n, '', [1]); await q.over; assert.deepEqual(await c.three(), FREE); assert.equal(c.s.record(), null);
  const r = await guarded({ page: true, mode: 'conversation' }); await r.s.types('Clean up'); const p = await r.asks([DB]); await r.answer(p.n, 'A file'); await p.over; assert.equal(await r.s.does('Write', { file_path: '/work/zebra/a', content: 'x' }), 'deny'); assert.equal(await r.s.does('Read', { file_path: '/work/zebra/a' }), 'free');
});
test('a yes from before does not live through an answer, a stricter mode stays, the off switch counts, and without the guard nothing goes out', { timeout: 120_000 }, async () => {
  const lay = (g, rec, seen = rec.id) => { writeFileSync(join(g.S, `voice/${g.s.id}.json`), JSON.stringify(rec)); writeFileSync(join(g.S, `seen/${g.s.id}.json`), JSON.stringify({ id: seen, size: 0 })); }, tag = 'a'.repeat(16), said = g => appendFileSync(join(g.s.file), `${JSON.stringify({ type: 'user', origin: { kind: 'peer' }, message: { content: `[Talk It Done voice ${tag}] Yes` } })}\n`);
  for (const [page, go] of [[false, g => g.say('Tell zebra website the second one')], [true, (g, n) => g.answer(n, '', [1])]]) { const g = await guarded({ page }); said(g); lay(g, { id: tag, mode: 'act', sure: ['delete'] }); assert.deepEqual(await g.three(), ['free', 'deny', 'deny']); const q = await g.asks([DB]); await go(g, q.n); await q.over; assert.deepEqual(await g.three(), HELD); assert.equal(g.s.record().id, tag, 'the turn is still the same one'); }
  const m = await guarded(); said(m); lay(m, { id: tag, mode: 'conversation' }); const q = await m.asks([DB]); await m.say('Tell zebra website the second one'); await q.over; assert.equal(m.s.record().mode, 'conversation'); assert.equal(await m.s.does('Write', { file_path: '/work/zebra/a', content: 'x' }), 'deny');
  const o = await guarded(); await o.s.types('Clean up'); const p = await o.asks([DB]); await o.say('Tell zebra website the second one'); await p.over; assert.equal(await o.s.does('Write', { file_path: '/work/zebra/a', content: 'x' }), 'free'); o.control({ enabled: false }); assert.equal(await o.s.does('Write', { file_path: '/work/zebra/a', content: 'x' }), 'deny');
  // The folder cannot be written, a prompt is on its way there, the transcript is gone, the guard has not checked in
  for (const [what, spoil, back] of [['voice/', g => chmodSync(join(g.S, 'voice'), 0o500), g => chmodSync(join(g.S, 'voice'), 0o700)], ['seen/', g => chmodSync(join(g.S, 'seen'), 0o500), g => chmodSync(join(g.S, 'seen'), 0o700)], ['on its way', g => lay(g, { id: 'b'.repeat(16), mode: 'act' }, 'c'.repeat(16))], ['transcript', g => { g.store.of(g.s.id).path = '/gone'; }], ['no guard', g => g.s.uncheck()]]) {
    const g = await guarded(); await g.s.types('Clean up'); const q = await g.asks([DB]), was = g.s.record(); spoil(g); const now = g.s.record() ?? was; assert.match(await g.say('Tell zebra website the second one'), /othing was sent/, what); await g.pick(q.n, 1); back?.(g); assert.equal(q.child.exitCode, null, what); assert.equal(g.store.of(g.s.id).state, 'open', what); assert.deepEqual(g.s.record(), now, what); q.pc(null); await q.over;
  }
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
  const two = s.asks([DB]); await until('this question', () => tab(`${PANEL}&&document.querySelector('#type .qt').textContent==='Which database?'`)); two.pc({ 'Which database?': 'Postgres' }); assert.equal(await two.over, null); await says(/^It was answered at the PC\.$/); const three = s.asks([DB]); await until('the question', () => tab(PANEL)); three.pc(null); assert.equal(await three.over, null); await says(/^It was closed at the PC/); assert.deepEqual(b.left(), []);
  // Two in one, with several choices and own words, back and forth
  const four = s.asks([DB, TOPS]); await until('the question', () => tab(PANEL)); await wait(900); await h.click(CHOICE(0)); await until('the second', async () => /toppings/.test(await tab("document.querySelector('#type .qt').textContent"))); assert.equal(await tab(`${GO}.disabled`), true); await wait(900); await h.click("document.querySelector('#type .qf button')"); await wait(900); await h.click(CHOICE(1)); await wait(900); await h.click(CHOICE(0)); await h.click(CHOICE(2)); await h.click(CHOICE(1)); await h.click(CHOICE(1)); assert.equal(four.child.exitCode, null);
  await h.click(OWN); await h.text('and figs'); assert.match(await tab("document.querySelector('#type .qw').textContent"), /^Own words count like a request typed here/); await h.click(GO); assert.deepEqual((await four.over).decision.updatedInput.answers, { 'Which database?': 'SQLite', 'Which toppings?': 'Nuts, "Salt, coarse", and figs' }); await says(/^SQLite; Nuts, Salt, coarse, and figs\. It goes on\.$/);
  const five = s.asks([DB]); await until('the question', () => tab(PANEL)); await wait(900); await h.click(OWN); await h.text('Neither: a "plain" file'); await h.enter(); assert.deepEqual((await five.over).decision.updatedInput.answers, { 'Which database?': 'Neither: a "plain" file' }); await says(/It goes on\.$/);
  // Code beside a choice stands there whole and as text, and an answer to a question that is over is refused at once
  const look = '<i>+--+</i>\n|  |\n+--+', pre = s.asks([Q('Which box?', [])].map(q => ({ ...q, options: [{ label: 'Small', description: 'One', preview: look }, { label: 'Large', description: 'Two' }] }))); await until('the question', () => tab(PANEL)); assert.equal(await tab("document.querySelector('#type .qo code').textContent"), look); assert.equal(await tab("document.querySelectorAll('#type .quest i').length"), 0); await wait(900); await h.click(CHOICE(1)); await pre.over; await says(/^Large\. It goes on\.$/);
  const old = n => tab(`fetch('/say',{method:'POST',headers:{authorization:'Bearer ${KEY}'},body:JSON.stringify({tab,do:'answer',id:'${SID}',n:'${n}',choices:[{picks:[0],own:''}]})}).then(r=>r.json()).then(r=>r.no)`); assert.match(await old('f'.repeat(16)), /no longer open, so nothing was sent/);
  // It fits in a small window too, also with four long ones. The service ends: the hook goes on, and is gone with the session
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }); const six = s.asks([Q(`Which ${'long '.repeat(60)}?`, ['a', 'b', 'c', 'd'].map(l => [l.repeat(60), 'words '.repeat(40)]))]); await until('the question', () => tab(PANEL)); assert.deepEqual(await tab("(()=>{const r=document.querySelector('#type .quest').getBoundingClientRect(),q=document.querySelector('#type .qb');return[r.left>=0,r.right<=innerWidth,r.bottom<=innerHeight+.5,q.scrollWidth<=q.clientWidth+1,q.clientHeight>150]})()"), Array(5).fill(true));
  b.main.kill('SIGTERM'); await until('nobody can answer', () => !existsSync(join(b.S, 'questions/on'))); await wait(600); assert.equal(six.child.exitCode, null, 'a new start of the service is no end'); six.child.kill('SIGTERM'); await six.over; assert.deepEqual(b.left(), []);
  assert.equal(await tab('window.bad===undefined'), true); assert.doesNotMatch(b.log(), /Postgres|SQLite|database|topping|figs|plain|k{43}/i);
});
test('beside the calls of the page: the card names the question, its own field sends no "What did I miss?", and a click on a choice takes the call away', { skip: noChrome, timeout: 110_000 }, async t => {
  const b = await box({ mode: 'act' }), { s } = b, c = await startChrome(b.address, join(ROOT, 'c9'), ['--window-size=1200,800']), tab = c.first, h = hand(tab), CARD = "document.querySelectorAll('.over')[1]"; t.after(c.close);
  await until('the session', () => tab(`!!${IN}.fed&&${IN}.oneOpen('${SID}')==='${SID}'`).catch(() => false)); await tab("localStorage.setItem('talk-it-done-calls',JSON.stringify({on:true,loud:0})),1"); const q = s.asks([DB]); await until('the question', () => tab(PANEL)); await until('its call', () => tab("document.title==='(1) Talk It Done'"));
  await h.click("document.querySelector('#type .qf input')"); await h.text('What did I miss?'); await wait(900); await h.enter(); await until('the card', () => tab(`${CARD}.open&&/It asks: Which database\\?/.test(${CARD}.innerText)`)); assert.equal(q.child.exitCode, null, 'it is no answer'); assert.equal(await tab("document.querySelector('#type .qf input').value"), ''); await wait(900); await tab(`${CARD}.close()`);
  await h.click(CHOICE(1)); await q.over; await until('no call any more', () => tab("document.title==='Talk It Done'")); await until('the field is back', async () => !await tab(PANEL));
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
    // What does not fit with every word, choice and number has no button. Nothing of the rest is cut, in either look
    const long = 'This is a long question about the way the pages of the website should be laid out for people. ', opt = (label, about = '') => ({ label, about }), one = (text, options, multi = false) => ({ head: '', text, multi, options }), about = 'It says in a few more words than are needed what this choice would mean for you, and why.';
    const whole = () => tab("(()=>{const L=document.getElementById('choices'),r=e=>e.getBoundingClientRect(),o=r(L);return[...L.querySelectorAll('.ch-ask,.ch-one')].every(e=>{const b=r(e),g=document.createRange();g.selectNodeContents(e);return[...g.getClientRects()].every(t=>t.top>=b.top-9&&t.bottom<=b.bottom+9&&t.left>=o.left&&t.right<=o.right)&&[...e.querySelectorAll('*')].every(k=>k.scrollHeight<=k.clientHeight+8||getComputedStyle(k).display==='inline')&&(e.className==='ch-ask'||[...e.children].every(k=>r(k).top>=b.top&&r(k).bottom<=b.bottom))})&&[...L.querySelectorAll('.ch-one b')].every(b=>b.dataset.n||/Next|Done/.test(b.textContent))})()");
    const cases = [[true, [one('Which one?', ['A', 'B', 'C', 'D', 'E', 'F'].map(l => opt(l.repeat(12))))]], [true, [one(long, [opt('First', about), opt('Second', about), opt('Third', about)])]], [false, [one(long.repeat(4), [opt('A'), opt('B')])]], [false, [one('Which one?', Array.from({ length: 4 }, (_, i) => opt(`${i} ${'a longer label '.repeat(6)}`, about.repeat(2))))]],
      [false, [one('Which one?', Array.from({ length: 12 }, (_, i) => opt(`Choice ${i}`, about)))]], [false, [one('Which one?', [opt('W'.repeat(110)), opt(`${'x'.repeat(100)}`, about.repeat(3)), opt('C', about), opt('D', about), opt('E', about)])]], [false, [one('First?', [opt('A'), opt('B')]), one(long.repeat(4), [opt('A'), opt('B')])]]];
    for (const [k, [fits2, list]] of cases.entries()) { await board({ n: `fit${k}`, now: true, list }); assert.equal(await tab("document.querySelectorAll('#choices .ch-one').length>0"), fits2, `${who} ${k}`); if (fits2) assert.equal(await whole(), true, `${who} ${k}`); else assert.match(await words(), /This one is answered at the PC\./); }
    await board({ n: 'def', no: 'This one is answered at the PC.' });
    // Opened by hand: there it stands, without a button when it is not for here, and the cross puts it away
    await tab("openPage('sessions')"); await wait(700); await h.click(who === 'line' ? "document.querySelector('[data-do=one]')" : "document.querySelector('.job')"); await until('it stands there', up); assert.match(await words(), /This one is answered at the PC\./); assert.equal(await tab("document.querySelectorAll('#choices .ch-one').length"), 0); await wait(500); await h.click("document.querySelector('#choices .ch-x')"); await until('put away', async () => !await up()); await wait(700); assert.equal(await up(), false); await c.close();
  }
});
