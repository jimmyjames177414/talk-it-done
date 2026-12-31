// The Claude Code sessions that run on this PC, and the way into one of them.
//
// The list: Claude Code writes a file for each running session, ~/.claude/sessions/<pid>.json, with its id, name, folder and what it
// does now (busy, idle, waiting). What it was last asked, and which tool runs, stands at the end of its transcript.
//
// The way in: each session listens on a socket of its own, for messages from the user's other sessions. send() writes one there and waits
// for the receipt. **This format is not documented by Anthropic.** An update of Claude Code can change it: then a prompt does not arrive,
// and the service says so. The guard (hooks/voice-hook.mjs) does not depend on it. Whether a session takes such a message is up to the
// user's setting crossSessionInbound, which is documented; this file never tries to get round it.
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, unlinkSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, ROOT = /^\.claude[\w.-]*$/;
const RECEIPT_MS = 6000;                             // how long the receipt for a message may take
const TAG = /^\[Talk It Done voice [0-9a-f]{16}\]\s*/;
const readJSON = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const run = (cmd, args, options) => new Promise((done, no) => execFile(cmd, args, options, (err, out) => err ? no(err) : done(out)));

export function tailLines(path, max) {               // newest first, without the line the cut went through
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd), len = Math.min(size, max), buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    if (len < size) lines.shift();
    return lines.reverse();
  } finally { closeSync(fd); }
}
// "claude-opus-5-6[1m]" -> "Opus 5.6"
export function modelName(id) {
  const [, family, version] = /^claude-([a-z]+)-(\d+(?:-\d{1,2})?)(?!\d)/.exec(id || '') || [];
  return family ? `${family[0].toUpperCase()}${family.slice(1)} ${version.replace('-', '.')}` : '';
}
// What a person typed or said, without what programs put around it. '' for anything else
function typed(d) {
  if (d.type !== 'user' || d.isMeta || d.isCompactSummary) return '';
  const c = d.message?.content, blocks = Array.isArray(c) ? c : [{ type: 'text', text: c }];
  if (blocks.some(b => b?.type === 'tool_result')) return '';
  const text = blocks.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
  if (/^\[Request interrupted by user/.test(text)) return '';
  return /^</.test(text) ? '' : text.replace(TAG, '').slice(0, 2000);
}

export function createSessions({ home = homedir(), proc = '/proc', tmux = 'tmux', claude = 'claude' } = {}) {
  const tails = new Map(), paths = new Map();        // transcript -> what its end says; session -> its transcript

  // Is it still the same program? Numbers of programs are given out again
  function alive(pid, start) {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try { const f = readFileSync(join(proc, String(pid), 'stat'), 'utf8'); return !start || f.slice(f.lastIndexOf(')') + 2).split(' ')[19] === String(start); } catch { return false; }
  }
  // The folders of the logins: ~/.claude, and ~/.claude-work or the like for one that was started with CLAUDE_CONFIG_DIR
  const roots = () => { try { return readdirSync(home).filter(n => ROOT.test(n) && existsSync(join(home, n, 'sessions'))).sort(); } catch { return []; } };
  const entry = s => { const d = readJSON(join(home, s.root || '.claude', 'sessions', `${s.pid}.json`)); return d?.sessionId === s.id && alive(d.pid, d.procStart) ? d : null; };

  function transcript(s) {
    const known = paths.get(s.id); if (known && existsSync(known)) return known;
    const top = join(home, s.root || '.claude', 'projects'), own = join(top, (s.cwd || '').replace(/[^A-Za-z0-9_-]/g, '-'), `${s.id}.jsonl`);
    const path = existsSync(own) ? own : (existsSync(top) ? readdirSync(top) : []).map(d => join(top, d, `${s.id}.jsonl`)).find(p => existsSync(p)) || '';
    if (path) paths.set(s.id, path);
    return path;
  }
  // { turns: the lines that say where the turn stands, newest first; asked, tool, question (what it asks in its terminal), model, effort, branch, title }. Read again only when the file has grown
  const NOTHING = { size: -1, turns: [], asked: '', tool: '', model: '', effort: '', branch: '', title: '', question: '' };
  function tail(s) {
    const path = transcript(s); let size; try { ({ size } = statSync(path)); } catch { return NOTHING; }
    const was = tails.get(path); if (was?.size === size) return was;
    let t = read(path, 1 << 18); if (!t.asked && !was) t = read(path, 1 << 23);      // the first time also far back: a long turn hides what it was asked
    const is = { ...t, size }; for (const k of ['asked', 'title', 'model', 'effort', 'branch']) is[k] ||= was?.[k] || '';
    tails.set(path, is);
    return is;
  }
  function read(path, most) {
    const t = { turns: [], asked: '', tool: null, model: '', effort: '', branch: '', title: '', question: '' }, answered = new Set();
    for (const line of tailLines(path, most)) {
      if (!/"type":"(?:user|assistant|agent-name|custom-title|ai-title)"|"subtype":"turn_duration"/.test(line)) continue;
      let d; try { d = JSON.parse(line); } catch { continue; }
      if (d.isSidechain) continue;
      t.title ||= d.agentName || d.customTitle || d.aiTitle || '';
      const over = d.type === 'system' && d.subtype === 'turn_duration';
      if (over || d.type === 'user' || d.type === 'assistant') t.turns.push({ type: d.type, over, at: Date.parse(d.timestamp) });
      if (over) t.tool ??= '';
      if (d.type === 'user') { for (const b of Array.isArray(d.message?.content) ? d.message.content : []) if (b?.type === 'tool_result') answered.add(b.tool_use_id); t.asked ||= typed(d); }
      if (d.type === 'assistant') { if (t.tool === null) t.question = String((Array.isArray(d.message?.content) ? d.message.content : []).find(b => b?.name === 'AskUserQuestion' && !answered.has(b.id))?.input?.questions?.[0]?.question || '').slice(0, 300); t.tool ??= (Array.isArray(d.message?.content) ? d.message.content : []).find(b => b?.type === 'tool_use' && !answered.has(b.id))?.name ?? ''; t.model ||= modelName(d.message?.model); t.effort ||= typeof d.effort === 'string' ? d.effort : ''; }
      t.branch ||= d.gitBranch && d.gitBranch !== 'HEAD' ? d.gitBranch : '';
    }
    t.tool ??= '';
    return t;
  }

  // The registry says busy for as long as one of its helpers runs in the background, though the turn is over and the session
  // takes a prompt. The transcript knows: Claude Code ends a turn with a turn_duration line, after the last Stop hook.
  const settled = (s, st) => st === 'busy' && tail(s).turns[0]?.over ? 'shell' : st;
  const status = s => { const d = entry(s); return d ? settled(s, d.status || null) : null; };
  // After a Stop hook ran at that time: did another one send the turn back to work? null = the others still run
  const turnedBack = (s, since) => { const first = tail(s).turns.findLast(l => l.at >= since && l.type !== 'assistant'); return first ? !first.over : null; };

  // { fresh, sessions }. fresh: is there a list at all. reg: what the session does now: busy, idle, waiting (for the user, at the PC),
  // or shell: only a background job is running, so it can take a prompt
  function list() {
    const all = roots(), out = [];
    for (const root of all) {
      let files = []; try { files = readdirSync(join(home, root, 'sessions')); } catch { continue; }
      for (const f of files) {
        if (!/^\d+\.json$/.test(f)) continue;
        const d = readJSON(join(home, root, 'sessions', f));
        if (!UUID.test(d?.sessionId || '') || d.kind && d.kind !== 'interactive' || !alive(d.pid, d.procStart)) continue;
        const s = { id: d.sessionId, pid: d.pid, root, cwd: d.cwd || '' }, t = tail(s);
        s.reg = { status: settled(s, d.status || null), waitingFor: d.waitingFor || '' };
        out.push({ ...s, name: d.name || t.title || basename(s.cwd) || 'session', since: (d.statusUpdatedAt || d.updatedAt || d.startedAt || 0) / 1000, started: d.startedAt || 0,
          state: { busy: 'working', waiting: 'waiting' }[s.reg.status] || 'idle', repo: basename(s.cwd), branch: t.branch, account: root.slice('.claude-'.length), model: t.model, effort: t.effort, tool: t.tool, question: t.question, doing: t.asked });
      }
    }
    return { fresh: all.length > 0, sessions: out.sort((a, b) => a.started - b.started) };
  }
  function tidy(liveIds) {
    for (const [id, p] of paths) if (!liveIds.has(id)) { paths.delete(id); tails.delete(p); }
  }

  // ---- The way in ----
  function keyOf(s, sock) {
    const dir = join(home, s.root, 'sessions'), hash = createHash('sha256').update(sock.toLowerCase()).digest('hex');
    const own = readJSON(join(dir, `${s.pid}.${hash}.key`))?.peerToken; if (own) return own;
    try { return readJSON(join(dir, readdirSync(dir).find(f => f.startsWith(`${s.pid}.`) && f.endsWith('.key'))))?.peerToken; } catch { return null; }
  }
  // One message. Never typed into the terminal, where a "1" or a "y" would answer a prompt. Resolves to a word:
  //   delivered                    it is there
  //   held                         the session shows a notice and lets the user decide at the PC
  //   refused, denied, expired     it was not taken
  //   timeout                      no receipt: it may be there
  //   no-session, no-socket, no-key, unsafe-socket-dir, no-reply-socket, unreachable       nothing was sent
  function send(s, text) {
    const d = entry(s), sock = d?.messagingSocketPath;
    if (!d) return Promise.resolve('no-session');
    if (typeof sock !== 'string' || !sock.startsWith('/')) return Promise.resolve('no-socket');
    const token = keyOf(s, sock); if (!token) return Promise.resolve('no-key');
    // The folder of the sockets must belong to this user alone, or somebody else could be listening. Claude Code asks for the same
    const dir = dirname(sock);
    try { const st = statSync(dir); if (!st.isDirectory() || st.uid !== process.getuid() || st.mode & 0o077) return Promise.resolve('unsafe-socket-dir'); } catch { return Promise.resolve('no-socket'); }
    const id = randomUUID(), back = join(dir, `talk-${randomBytes(8).toString('hex')}.sock`);        // the receipt comes to a socket of ours beside the session's own
    return new Promise(resolve => {
      const open = new Set(); let held = false, over = false, wrote = false, timer;
      const end = word => { if (over) return; over = true; clearTimeout(timer); for (const c of open) c.destroy(); server.close(); try { unlinkSync(back); } catch {} resolve(word); };
      const line = l => {
        let r; try { r = JSON.parse(l); } catch { return; }
        if (r?.type !== 'control' || r.action !== 'peer_message_status' || r.orig_msg_id !== id) return;
        if (r.status === 'held') held = true; else end(r.status === 'expired' && r.status_detail === 'refused' ? 'refused' : String(r.status));
      };
      const listen = c => {
        open.add(c); let buf = '';
        c.on('data', more => { buf += more; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) line(buf.slice(0, i)); if (buf.length > 65536) c.destroy(); });
        c.on('end', () => { if (buf.trim()) line(buf); }); c.on('error', () => {});
      };
      const server = createServer(listen);
      // The time for the receipt runs once the message is out. A PC that stands still for a moment, or sleeps, must not end it before it was sent at all
      const late = again => { timer = setTimeout(() => wrote || again ? end(held ? 'held' : wrote ? 'timeout' : 'unreachable') : late(true), RECEIPT_MS); }; late(false);
      server.on('error', () => end('no-reply-socket'));
      server.listen(back, () => {
        try { chmodSync(back, 0o600); } catch { return end('no-reply-socket'); }
        if (over) return;
        const c = createConnection(sock); listen(c);
        c.on('error', () => end('unreachable'));
        c.on('connect', () => {
          c.write(`${JSON.stringify({ type: 'auth', token })}\n`);
          c.write(`${JSON.stringify({ msgV: 1, msg_id: id, type: 'user', message: { role: 'user', content: text }, priority: 'next', from: `uds:${back}`, session_id: s.id })}\n`);
          wrote = true; clearTimeout(timer); late(true);
        });
      });
    });
  }

  // One Escape into the session's terminal, only when that is in tmux and the session is at work. Two would open its rewind, and no other key
  // is ever sent: those could answer a prompt
  async function stop(s) {
    if (status(s) !== 'busy') return 'not-busy';
    let env; try { env = Object.fromEntries(readFileSync(join(proc, String(s.pid), 'environ'), 'utf8').split('\0').map(l => l.split(/=(.*)/s).slice(0, 2))); } catch { return 'no-session'; }
    const sock = (env.TMUX || '').split(',')[0], pane = env.TMUX_PANE || '';
    if (!sock.startsWith('/') || !/^%\d+$/.test(pane)) return 'not-tmux';
    const ask = (...args) => run(tmux, ['-S', sock, ...args], { timeout: 5000 });
    try {
      // Scrolled back with the wheel, keys go to tmux and not to Claude: out of that first
      if ((await ask('display-message', '-p', '-t', pane, '#{pane_in_mode}')).trim() === '1') await ask('send-keys', '-X', '-t', pane, 'cancel');
      if (status(s) !== 'busy') return 'not-busy';
      await ask('send-keys', '-t', pane, 'Escape');
      return 'delivered';
    } catch { return 'not-tmux'; }
  }

  // Ended sessions that can be reopened, newest first. A session that closes cleanly leaves no entry, so the names come from the
  // end of each transcript, where Claude Code repeats them.
  function past(liveIds, most = 150) {
    const files = [];
    let logins = []; try { logins = readdirSync(home).filter(n => ROOT.test(n) && existsSync(join(home, n, 'projects'))); } catch {}
    for (const root of logins) for (const dir of readdirSync(join(home, root, 'projects'))) {
      let names = []; try { names = readdirSync(join(home, root, 'projects', dir)); } catch { continue; }
      for (const f of names) {
        const id = f.replace(/\.jsonl$/, ''), path = join(home, root, 'projects', dir, f);
        if (id !== f && UUID.test(id) && !liveIds.has(id)) try { files.push({ id, root, path, at: statSync(path).mtimeMs }); } catch {}
      }
    }
    const out = [];
    for (const f of files.sort((a, b) => b.at - a.at).slice(0, most)) {
      let name = '', cwd = '', headless = false;
      for (const line of tailLines(f.path, 1 << 16)) {
        if (!/"type":"(?:agent-name|custom-title|ai-title)"|"cwd":/.test(line)) continue;
        let d; try { d = JSON.parse(line); } catch { continue; }
        name ||= d.agentName || d.customTitle || d.aiTitle || ''; cwd ||= d.cwd || ''; headless ||= String(d.entrypoint || '').startsWith('sdk');
        if (name && cwd) break;
      }
      if (name && !headless && cwd.startsWith('/') && existsSync(cwd)) out.push({ id: f.id, name, root: f.root, cwd, repo: basename(cwd), at: f.at });
    }
    return out;
  }
  // Reopens one of them in tmux, always in normal permission mode, whatever the settings say. "tmux attach -t talk-1a2b3c4d" shows it
  const terminal = s => `talk-${s.id.slice(0, 8)}`;
  async function resume(s) {
    if (!UUID.test(s.id) || !ROOT.test(s.root)) return false;
    const drop = Object.keys(process.env).filter(k => /^(?:CLAUDE|TALK_IT_DONE)/.test(k)).flatMap(k => ['-u', k]);
    try {
      await run(tmux, ['new-session', '-d', '-x', '160', '-y', '50', '-s', terminal(s), '-c', s.cwd, 'env', ...drop, ...(s.root === '.claude' ? [] : [`CLAUDE_CONFIG_DIR=${join(home, s.root)}`]), claude, '--resume', s.id, '--permission-mode', 'default'], { timeout: 10_000 });
      await new Promise(r => setTimeout(r, 1500));
      await run(tmux, ['has-session', '-t', `=${terminal(s)}`], { timeout: 5000 });
      return true;
    } catch { return false; }
  }
  return { list, status, turnedBack, transcript, send, stop, past, resume, tidy, alive, entry };
}

// `node service/src/sessions.mjs` prints the list, without what was asked
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename)
  for (const s of createSessions().list().sessions) console.log([s.name, s.reg.status, s.tool, s.repo, s.branch, s.model].filter(Boolean).join(' | '));
