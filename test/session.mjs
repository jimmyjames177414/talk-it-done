// A stand-in for one Claude Code session in a pretend home: its entry, its transcript, its socket, and the real hook, run at the moments when Claude Code runs it.
// No model and no Claude Code: what it is asked is only written down, and the test says what it does and answers
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { HOOK, entry } from '../scripts/lib.mjs';

export async function pretendSession(home, { id = '11111111-0000-4000-8000-000000000000', name = 'Zebra website', pid = process.pid, checked = true } = {}) {
  const at = (...p) => join(home, ...p), put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true }); writeFileSync(at(`${p}.new`), JSON.stringify(d), { mode: 0o600 }); renameSync(at(`${p}.new`), at(p)); };       // whole or not at all, or the service would now and then read half of one
  const sock = at('socks', `${id.slice(0, 4)}.sock`), file = `.claude/projects/-work-zebra/${id}.jsonl`, state = at('.local/state/talk-it-done'), got = [], outs = [];
  mkdirSync(dirname(sock), { recursive: true, mode: 0o700 }); let status = 'idle', label = name;
  const is = (next, more = {}) => { status = next; put(`.claude/sessions/${pid}.json`, { pid, sessionId: id, name: label, cwd: '/work/zebra', kind: 'interactive', version: '2.1.358', status, statusUpdatedAt: Date.now(), messagingSocketPath: sock, ...more }); };
  const line = d => { mkdirSync(dirname(at(file)), { recursive: true }); appendFileSync(at(file), `${JSON.stringify({ timestamp: new Date().toISOString(), ...d })}\n`); };
  const check = () => put(`.local/state/talk-it-done/checkin/${id}.json`, { v: 1, pid, at: Date.now() });
  // As Claude Code runs it: PreToolUse through the line in settings.json, the others by themselves. It takes this test for no Claude, so it is checked in again after.
  // Never spawnSync: this process holds the socket of the session, and while it stands still nobody can reach the session
  const hook = async (event, more = {}) => {
    const input = JSON.stringify({ session_id: id, hook_event_name: event, transcript_path: at(file), cwd: '/work/zebra', ...more }), env = { HOME: home, PATH: process.env.PATH };
    const p = event === 'PreToolUse' ? spawn('sh', ['-c', entry(event).hooks[0].command], { env, stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(process.execPath, [HOOK, event], { env, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = ''; p.stdout.on('data', d => { out += d; }); p.stdin.on('error', () => {}).end(input); const code = await new Promise(r => p.on('close', r));
    if (checked) check(); return code !== 0 ? { blocked: code } : out ? JSON.parse(out).hookSpecificOutput : null;
  };
  put('.claude/settings.json', { hooks: { PreToolUse: [entry('PreToolUse')] } }); if (checked) check();
  line({ type: 'user', origin: { kind: 'human' }, message: { content: 'Paint the giraffe' } }); line({ type: 'assistant', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'The giraffe has its spots now.' }] } }); line({ type: 'system', subtype: 'turn_duration' }); is('idle');
  put(`.claude/sessions/${pid}.${createHash('sha256').update(sock.toLowerCase()).digest('hex')}.key`, { peerToken: `token-${id.slice(0, 4)}` });
  const server = createServer(c => {
    let buf = '', auth = '', turn = Promise.resolve(); c.on('error', () => {}).on('data', d => {
      buf += d; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const m = JSON.parse(buf.slice(0, i)); if (m.type === 'auth') { auth = m.token; continue; } if (auth !== `token-${id.slice(0, 4)}`) return c.destroy();
        const text = m.message.content;
        turn = turn.then(async () => {
          is('busy'); outs.push(await hook('UserPromptSubmit', { prompt: text })); line({ type: 'user', origin: { kind: 'peer' }, message: { content: text } }); is('busy');
          const back = createConnection(m.from.slice(4)); back.on('error', () => {}); back.end(`${JSON.stringify({ type: 'control', action: 'peer_message_status', orig_msg_id: m.msg_id, status: 'delivered' })}\n`); got.push(text);
        });
      }
    });
  });
  await new Promise(r => server.listen(sock, r));
  return { id, got, outs, hook, file: at(file), is, status: () => status, named: next => { label = next; is(status); }, uncheck() { checked = false; writeFileSync(join(state, 'checkin', `${id}.json`), '{}'); },
    does: async (tool_name, tool_input) => { const r = await hook('PreToolUse', { tool_name, tool_input }); return r?.permissionDecision || (r?.blocked ? 'blocked' : 'free'); }, reason: async (tool_name, tool_input) => (await hook('PreToolUse', { tool_name, tool_input }))?.permissionDecisionReason,
    // The end of a turn, with what it wrote
    async says(text) { line({ type: 'assistant', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text }] } }); await hook('Stop', { last_assistant_message: text }); line({ type: 'system', subtype: 'turn_duration' }); is('idle'); },
    // It asks with choices: the question stands in its terminal, and the real question hook waits beside it. -> { child, over: what the hook gave, pc(answers): answered there, or closed with null }
    asks(questions) {
      const use = `toolu_${Math.random().toString(16).slice(2)}`; line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: use, name: 'AskUserQuestion', input: { questions } }] } }); is('waiting', { waitingFor: 'input needed' });
      const child = spawn('sh', ['-c', entry('PermissionRequest').hooks[0].command], { env: { HOME: home, PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'ignore'] }); let out = '', done = false; child.stdout.on('data', d => { out += d; });
      const pc = answers => { if (done) return false; done = true; line({ type: 'user', toolUseResult: answers ? { questions, answers } : 'closed', message: { content: [{ type: 'tool_result', tool_use_id: use, is_error: !answers, content: JSON.stringify(answers) }] } }); is('busy'); return true; };
      child.stdin.on('error', () => {}).end(JSON.stringify({ session_id: id, hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion', tool_input: { questions }, transcript_path: at(file), cwd: '/work/zebra' }));
      const over = new Promise(r => child.on('close', () => { const o = out ? JSON.parse(out).hookSpecificOutput : null; if (o) pc(o.decision.updatedInput.answers); r(o); })); return { child, over, pc };
    },
    // The person at the keyboard of its terminal
    async types(text) { line({ type: 'user', origin: { kind: 'human' }, message: { content: text } }); await hook('UserPromptSubmit', { prompt: text }); }, record: () => { try { return JSON.parse(readFileSync(join(state, 'voice', `${id}.json`), 'utf8')); } catch { return null; } },
    close: () => new Promise(r => server.close(r)) };
}
