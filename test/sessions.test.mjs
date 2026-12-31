// The sessions Claude Code registers, and the way into one of them (service/src/sessions.mjs): with a pretend home, pretend programs, a pretend
// socket and a pretend tmux. Nothing here looks at, or reaches, a real session.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, stat } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessions } from '../service/src/sessions.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'talk-s-')); after(() => rmSync(ROOT, { recursive: true, force: true }));
const uuid = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`; let homes = 0;
function world() {
  const home = join(ROOT, `h${++homes}`), proc = join(home, 'proc'), socks = join(home, 's'), at = (...p) => join(home, ...p); for (const d of [proc, socks, at('.claude/sessions'), at('w/site')]) mkdirSync(d, { recursive: true, mode: 0o700 });
  // a tmux that writes down what it was asked, and says whether its pane is scrolled back
  writeFileSync(at('tmux'), `#!/bin/bash\nprintf '%s|' "$@" >> "${at('tmux.log')}"; echo >> "${at('tmux.log')}"\ncase "$*" in *pane_in_mode*) cat "${at('mode')}" 2>/dev/null || echo 0;; *has-session*) [ ! -e "${at('gone')}" ];; esac\n`, { mode: 0o755 });
  const program = (pid, start = '77', env = {}) => { mkdirSync(join(proc, String(pid)), { recursive: true }); writeFileSync(join(proc, String(pid), 'stat'), `${pid} (a (b) c) S ${Array(18).fill(0).join(' ')} ${start} 0`); writeFileSync(join(proc, String(pid), 'environ'), Object.entries(env).map(e => e.join('=')).join('\0')); };
  const register = (n, { root = '.claude', pid = 100 + n, ...more } = {}) => { mkdirSync(at(root, 'sessions'), { recursive: true }); const d = { pid, sessionId: uuid(n), cwd: at('w/site'), procStart: '77', name: `job ${n}`, kind: 'interactive', status: 'idle', startedAt: n * 1000, statusUpdatedAt: 5000, ...more }; writeFileSync(at(root, 'sessions', `${pid}.json`), JSON.stringify(d)); program(pid); return d; };
  const lines = (n, list, root = '.claude') => { const dir = at(root, 'projects', at('w/site').replace(/[^A-Za-z0-9_-]/g, '-')); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `${uuid(n)}.jsonl`), list.map(l => typeof l === 'string' ? l : JSON.stringify(l)).join('\n') + '\n'); };
  return { home, at, socks, program, register, lines, live: createSessions({ home, proc, tmux: at('tmux') }), log: () => existsSync(at('tmux.log')) ? readFileSync(at('tmux.log'), 'utf8').trim().split('\n') : [] };
}

test('the list: every login, oldest first; not one that ended, whose number another program has, that runs without a person, or whose file is broken', () => {
  const w = world(); assert.deepEqual(w.live.list(), { fresh: true, sessions: [] }); assert.equal(createSessions({ home: join(ROOT, 'nobody') }).list().fresh, false);
  w.register(2, { status: 'busy' }); w.register(1, { root: '.claude-two', status: 'waiting', waitingFor: 'permission' }); w.register(3); rmSync(w.at('proc/103'), { recursive: true }); w.register(4); w.program(104, '78'); w.register(5, { kind: 'print' }); w.register(6, { sessionId: '../../x' }); writeFileSync(w.at('.claude/sessions/9.json'), '{');
  const { sessions } = w.live.list(); assert.deepEqual(sessions.map(s => [s.name, s.reg.status, s.reg.waitingFor, s.state, s.account, s.repo, s.since]), [['job 1', 'waiting', 'permission', 'waiting', 'two', 'site', 5], ['job 2', 'busy', '', 'working', '', 'site', 5]]);
  assert.equal(w.live.status({ id: uuid(3), pid: 103, root: '.claude' }), null); assert.equal(w.live.status({ id: uuid(9), pid: 102, root: '.claude' }), null, 'another session has that number now');
});
test('what it was asked, which tool runs, model, branch and name come from the end of the transcript, without what programs put there', () => {
  const w = world(), s = w.register(1, { name: undefined, status: 'busy' }), user = text => ({ type: 'user', message: { content: text } }), bot = (content, more) => ({ type: 'assistant', message: { model: 'claude-opus-5-6[1m]', content }, gitBranch: 'main', ...more });
  w.lines(1, [{ type: 'custom-title', customTitle: 'garden' }, user('Paint <the> fence'), bot([{ type: 'tool_use', id: 't1', name: 'Bash' }]), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'x' }] } }, bot([{ type: 'tool_use', id: 't2', name: 'Read' }]), user('<system-reminder>x</system-reminder>'), user('[Request interrupted by user]'), { ...user('A helper'), isSidechain: true }, '{"type":"user", broken']);
  const [x] = w.live.list().sessions; assert.deepEqual([x.name, x.doing, x.tool, x.model, x.branch], ['garden', 'Paint <the> fence', 'Read', 'Opus 5.6', 'main']); assert.ok(s);
  w.lines(1, [user(`[Talk It Done voice ${'a'.repeat(16)}] Water the garden`)]); assert.equal(w.live.list().sessions[0].doing, 'Water the garden');
});

// A session's socket. how(frame, answer): what it does with a message; answer(status, detail) sends a receipt to where the message says
async function listens(w, n, how = (_, answer) => answer('delivered'), more = {}) {
  const path = join(w.socks, `${n}.sock`), got = [], d = w.register(n, { messagingSocketPath: path, ...more }), token = `key-${n}`;
  writeFileSync(w.at('.claude/sessions', `${d.pid}.${createHash('sha256').update(path.toLowerCase()).digest('hex')}.key`), JSON.stringify({ peerToken: token }), { mode: 0o600 });
  const server = createServer(c => { let buf = '', known = false; c.on('error', () => {}); c.on('data', b => { buf += b; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.type === 'auth') { known = m.token === token; continue; } got.push({ known, ...m }); how(m, (status, detail, id = m.msg_id) => { const back = createConnection(m.from.slice(4)); back.on('error', () => {}); back.end(`${JSON.stringify({ type: 'control', action: 'peer_message_status', orig_msg_id: id, status, status_detail: detail })}\n`); }); } }); });
  await new Promise(r => server.listen(path, r)); after(() => server.close()); return { got, s: { id: d.sessionId, pid: d.pid, root: '.claude' } };
}
test('a message: the key first, then the words, as a message from another session of the user, and the receipt; nothing stays behind', async () => {
  const w = world(), a = await listens(w, 1); assert.equal(await w.live.send(a.s, 'Water the "garden"\nnow'), 'delivered');
  const [m] = a.got; assert.deepEqual([m.known, m.type, m.message, m.session_id, m.priority], [true, 'user', { role: 'user', content: 'Water the "garden"\nnow' }, uuid(1), 'next']); assert.match(m.from, /^uds:\//); assert.deepEqual(readdirSync(w.socks), ['1.sock']);
  assert.ok(!/bypass|from_mode|attest/i.test(JSON.stringify(m)), 'it never says more about itself than it is');
});
test('held, refused, denied, expired, and a receipt for another message', async () => {
  const w = world(), said = async (n, how) => { const { s } = await listens(w, n, how); return w.live.send(s, 'x'); };
  assert.deepEqual(await Promise.all([said(1, (_, a) => { a('held'); setTimeout(() => a('delivered'), 80); }), said(2, (_, a) => a('expired', 'refused')), said(3, (_, a) => a('denied')), said(4, (_, a) => a('expired')), said(5, (_, a) => { a('delivered', '', 'another'); setTimeout(() => a('refused'), 80); })]), ['delivered', 'refused', 'denied', 'expired', 'refused']);
});
test('no receipt is not taken for a no, and held stays held', { timeout: 20_000 }, async () => {
  const w = world(), a = await listens(w, 1, () => {}), b = await listens(w, 2, (_, answer) => answer('held')); assert.deepEqual(await Promise.all([w.live.send(a.s, 'x'), w.live.send(b.s, 'x')]), ['timeout', 'held']); assert.equal(a.got.length, 1, 'it is sent once');
  const c = await listens(w, 4), late = new Promise(r => stat('/', () => { r(w.live.send(c.s, 'After a long sleep')); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6300); })); assert.equal(await late, 'delivered', 'the PC stood still before the message was out'); assert.equal(c.got.length, 1);
});
test('nothing is sent where there is no session, no socket, no key, nobody who listens, or a folder that others can write to', async () => {
  const w = world(), a = await listens(w, 1), s = n => ({ id: uuid(n), pid: 100 + n, root: '.claude' });
  assert.equal(await w.live.send(s(7), 'x'), 'no-session'); w.register(2); assert.equal(await w.live.send(s(2), 'x'), 'no-socket'); w.register(3, { messagingSocketPath: join(w.socks, '3.sock') }); assert.equal(await w.live.send(s(3), 'x'), 'no-key');
  writeFileSync(w.at('.claude/sessions/103.x.key'), '{"peerToken":"k"}'); assert.equal(await w.live.send(s(3), 'x'), 'unreachable'); chmodSync(w.socks, 0o755); assert.equal(await w.live.send(a.s, 'x'), 'unsafe-socket-dir'); assert.equal(a.got.length, 0);
  chmodSync(w.socks, 0o700); w.program(101, '78'); assert.equal(await w.live.send(a.s, 'x'), 'no-session', 'another program has its number');
});
test('stop: one Escape into its own tmux pane, only while it works, and never another key', async () => {
  const w = world(), d = w.register(1, { status: 'busy' }), s = { id: uuid(1), pid: d.pid, root: '.claude' }; assert.equal(await w.live.stop(s), 'not-tmux'); assert.deepEqual(w.log(), []);
  w.program(d.pid, '77', { TMUX: '/x/sock,1,0', TMUX_PANE: '%4' }); assert.equal(await w.live.stop(s), 'delivered'); assert.deepEqual(w.log().filter(l => /send-keys/.test(l)), ['-S|/x/sock|send-keys|-t|%4|Escape|']);
  writeFileSync(w.at('mode'), '1'); await w.live.stop(s); assert.deepEqual(w.log().filter(l => /send-keys/.test(l)).slice(1), ['-S|/x/sock|send-keys|-X|-t|%4|cancel|', '-S|/x/sock|send-keys|-t|%4|Escape|']);
  const n = w.log().length; w.register(1); assert.equal(await w.live.stop(s), 'not-busy'); assert.equal(w.log().length, n);
});
test('ended sessions: named ones a person had, newest first; one is reopened in tmux, always asking for permission', { timeout: 20_000 }, async () => {
  const w = world(), cwd = w.at('w/site'), named = (n, name, more) => w.lines(n, [{ type: 'custom-title', customTitle: name }, { type: 'user', cwd, message: { content: 'x' }, ...more }]);
  named(1, 'garden'); named(2, 'robot', { entrypoint: 'sdk-cli' }); named(3, 'running'); w.lines(4, [{ type: 'user', cwd, message: { content: 'x' } }]); w.lines(5, [{ type: 'custom-title', customTitle: 'moved' }, { type: 'user', cwd: '/not/there' }]);
  const past = w.live.past(new Set([uuid(3)])); assert.deepEqual(past.map(p => [p.id, p.name, p.cwd]), [[uuid(1), 'garden', cwd]]); assert.equal(await w.live.resume(past[0]), true);
  const [open] = w.log(); assert.match(open, /^new-session\|-d\|/); assert.ok(open.endsWith(`|claude|--resume|${uuid(1)}|--permission-mode|default|`), open); assert.ok(!/dangerously|bypass/.test(open)); assert.match(open, /\|-s\|talk-00000001\|/);
  writeFileSync(w.at('gone'), ''); assert.equal(await w.live.resume(past[0]), false, 'it ended at once'); assert.equal(await w.live.resume({ ...past[0], id: '$(x)' }), false); assert.equal(await w.live.resume({ ...past[0], root: '../x' }), false);
});
