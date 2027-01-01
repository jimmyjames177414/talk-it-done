// Everything that touches Claude Code on this PC: the sessions and the way into them (sessions.mjs), the guard's files and the
// transcripts. desk.mjs decides; this file only does.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { typedSince } from '../../hooks/voice-hook.mjs';
import { UUID, createSessions } from './sessions.mjs';

// The first Claude Code that blocks a tool call when a hook with onFailure: 'block' fails or hangs (code.claude.com/docs/en/hooks). An older one would let it through
export const CLAUDE_FROM = '2.1.295';
export const tooOld = version => { const [a, b] = [version, CLAUDE_FROM].map(v => /^(\d+)\.(\d+)\.(\d+)/.exec(v || '')?.slice(1).map(Number)); return !!a && (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) < 0; };
const STRICT = ['conversation', 'supervised', 'act'];      // the modes, the strictest one first
const HOOK_VERSION = 1;                              // hooks/voice-hook.mjs HOOK_VERSION
const readJSON = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

export function writePrivate(path, text) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, path);
}

export function createClaude({ state, home = homedir(), ...more }) {
  const at = (...p) => join(state, ...p), all = createSessions({ home, ...more });
  for (const d of ['voice', 'seen', 'released', 'checkin', 'follow', 'agents', 'events']) mkdirSync(at(d), { recursive: true, mode: 0o700 });
  
  // Is the guard hook running in this session, in this very process? Without it a spoken prompt would run unguarded.
  function guarded(s) {
    const c = UUID.test(s.id) && readJSON(at('checkin', `${s.id}.json`));
    if (!c || c.v !== HOOK_VERSION || c.pid !== s.pid) return false;
    if (tooOld(all.entry(s)?.version)) return false;                        // started before the last update of Claude Code
    const settings = readJSON(join(home, s.root, 'settings.json')) || {};
    if (process.env.TALK_IT_DONE_TEST === '1') return true;                 // the live tests pass their hooks on the command line
    // The entry must be able to run (Node updates remove old folders) and must block when it fails
    const runs = h => /voice-hook\.mjs/.test(h.command || '') && h.onFailure === 'block' && [...h.command.matchAll(/"(\/[^"]+)"/g)].every(m => existsSync(m[1]));
    return !settings.disableAllHooks && (settings.hooks?.PreToolUse || []).some(g => (!g.matcher || g.matcher === '*') && (g.hooks || []).some(runs));
  }

  const voiceFile = s => at('voice', `${s.id}.json`);
  // Puts the record of a spoken prompt down, and returns the one it replaced if that still guards the session
  function mark(s, rec) {
    const was = readJSON(voiceFile(s)), free = readJSON(at('released', `${s.id}.json`))?.id;
    writePrivate(voiceFile(s), JSON.stringify(rec));
    return was?.id && was.id !== free ? was : null;
  }
  // The prompt was not sent after all: back to how it was
  const unmark = (s, id, was) => { if (readJSON(voiceFile(s))?.id !== id) return; if (was) writePrivate(voiceFile(s), JSON.stringify(was)); else rmSync(voiceFile(s), { force: true }); };
  // Voice went off, or stricter, while this session still works on a spoken prompt that may act: from here on it may only read
  const restrain = id => { const rec = UUID.test(id) && readJSON(at('voice', `${id}.json`)); if (rec?.mode === 'act') writePrivate(at('voice', `${id}.json`), JSON.stringify({ ...rec, mode: 'conversation' })); };
  // The same for every request that was typed in the browser, also one that is answered: a job it left behind may start a turn of its own
  const restrainTyped = () => { for (const f of readdirSync(at('voice'))) if (f.endsWith('.json') && readJSON(at('voice', f))?.typed) restrain(f.slice(0, -5)); };
  // The prompt the user's yes went with is answered: what follows in this session needs a yes of its own
  const unsure = id => { const rec = UUID.test(id) && readJSON(at('voice', `${id}.json`)); if (rec?.sure) writePrivate(at('voice', `${id}.json`), JSON.stringify({ ...rec, sure: undefined })); };
  // An answer to a question of this session goes out next, by voice, from a Show, or as own words from the page. From here on the turn is guarded as one that came from there, until the user types in
  // the terminal: also one that was typed there. A record that still holds stays, with the stricter of both modes. No yes from before survives. -> false, or an error: it is not guarded, so nothing may go out.
  // path: the transcript, as the hook has it. seen/ is written here because no prompt brings the hook to write it
  function hold(s, { path, mode, typed = false }) {
    const file = voiceFile(s), rec = readJSON(file), seen = readJSON(at('seen', `${s.id}.json`)), { size } = statSync(path);
    if (!STRICT.includes(mode) || !rec && existsSync(file) || rec && rec.id !== seen?.id) return false;      // no mode, a broken record, or a prompt that is on its way there
    const holds = rec && readJSON(at('released', `${s.id}.json`))?.id !== rec.id && !typedSince(path, seen.size);
    if (holds) { writePrivate(file, JSON.stringify({ ...rec, mode: STRICT[Math.min(...[rec.mode, mode].map(m => Math.max(0, STRICT.indexOf(m))))], sure: undefined, answer: true })); return true; }
    const id = randomBytes(8).toString('hex'); writePrivate(file, JSON.stringify({ id, mode, sentAt: Date.now(), answer: true, ...(typed ? { typed: true } : {}) }));
    try { writePrivate(at('seen', `${s.id}.json`), JSON.stringify({ id, size })); } catch (err) { unmark(s, id, rec); throw err; }
    return true;
  }
  // Voice went off, or stricter: a turn that got an answer from there may only read from here on
  const restrainAnswered = () => { for (const f of readdirSync(at('voice'))) if (f.endsWith('.json') && readJSON(at('voice', f))?.answer) restrain(f.slice(0, -5)); };
  const follow = id => writeFileSync(at('follow', id), '', { mode: 0o600 });
  const unfollow = id => rmSync(at('follow', id), { force: true });
  // A record nobody has typed after stays: the session may be resumed, and is still guarded then
  function forget(id) {
    const voice = readJSON(at('voice', `${id}.json`))?.id, free = !voice || voice === readJSON(at('released', `${id}.json`))?.id;
    for (const p of [`follow/${id}`, `checkin/${id}.json`, `agents/${id}`, ...(free ? [`voice/${id}.json`, `seen/${id}.json`, `released/${id}.json`] : [])]) rmSync(at(p), { recursive: true, force: true });
  }
  const followAll = on => on ? writeFileSync(at('follow-all'), '', { mode: 0o600 }) : rmSync(at('follow-all'), { force: true });

  // That a session has finished, of every session and without a word of it: for "What did I miss?" and the calls of the page
  const followEnds = on => on ? writeFileSync(at('follow-ends'), '', { mode: 0o600 }) : rmSync(at('follow-ends'), { force: true });

  // Claude's newest written answer, read from the end of the transcript
  async function lastAnswer(s) {
    const path = all.transcript(s);
    if (!path) return '';
    const fh = await open(path, 'r');
    try {
      const { size } = await fh.stat();
      for (let want = 1 << 18; ; want *= 4) {
        const len = Math.min(size, want), buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, size - len);
        const lines = buf.toString('utf8').split('\n');
        if (len < size) lines.shift();
        for (const line of lines.reverse()) {
          if (!line.includes('"type":"assistant"')) continue;
          let d; try { d = JSON.parse(line); } catch { continue; }
          if (d.isSidechain || d.type !== 'assistant') continue;
          const text = (Array.isArray(d.message?.content) ? d.message.content : []).filter(b => b?.type === 'text').map(b => b.text).join('\n').trim();
          if (text) return text;
        }
        if (len === size || want >= 1 << 26) return '';
      }
    } finally { await fh.close(); }
  }

  function events() {                                       // what the hook wrote since last time, oldest first
    const out = [];
    for (const f of readdirSync(at('events')).filter(n => n.endsWith('.json')).sort()) {
      const e = readJSON(at('events', f));
      rmSync(at('events', f), { force: true });
      if (e && UUID.test(e.session || '')) out.push(e);
    }
    return out;
  }
  function tidy(liveIds) {
    all.tidy(liveIds);
    for (const f of readdirSync(at('events'))) try { if (Date.now() - statSync(at('events', f)).mtimeMs > 3_600_000) rmSync(at('events', f)); } catch {}                                  // files of sessions that closed without saying so
    const old = p => { try { return Date.now() - statSync(p).mtimeMs > 86_400_000; } catch { return false; } };
    for (const d of ['checkin', 'follow']) for (const f of readdirSync(at(d))) {
      const id = f.replace(/\.json$/, '');
      if (UUID.test(id) && !liveIds.has(id) && old(at(d, f))) forget(id);
    }
  }
  return { sessions: all.list, status: all.status, turnedBack: all.turnedBack, guarded, mark, unmark, restrain, restrainTyped, restrainAnswered, unsure, hold, follow, unfollow, followAll, followEnds, send: all.send, stop: all.stop, lastAnswer, past: all.past, resume: all.resume, events, tidy, eventsDir: at('events') };
}
