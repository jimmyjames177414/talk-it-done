#!/usr/bin/env node
// Talk It Done's second Claude Code hook: a question with choices (the tool AskUserQuestion) can be answered on the page while it stands in the terminal too.
//
//   PermissionRequest, only for AskUserQuestion. Claude Code runs it beside the open question, and whoever answers first wins. That it runs beside it is seen, not promised in the
//   documentation (Claude Code 2.1.358): test/live/question.mjs looks for it. No other permission prompt and no plan comes here.
//
// It lays the question down for the service (service/src/questions.mjs), waits for the sealed answer, gives it to Claude Code and ends. It ends without a word when the question was
// answered or closed in the terminal, when the session is gone, and when nobody could answer any more. Whatever goes wrong here, it says nothing: then the question
// simply stays in the terminal. An answer is no yes to what the guard holds back: this file writes nothing that voice-hook.mjs reads.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unseal } from '../service/src/envelope.mjs';
import { SEAL, complete, follow, put, sound, started, wanted } from '../service/src/questions.mjs';

const STATE = process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done'), DIR = join(STATE, 'questions');
const CONFIG = process.env.TALK_IT_DONE_CONFIG || join(homedir(), '.config/talk-it-done/config.json');
const LOOK_MS = 250, ALONE = 240, CLOSED = 20, ANSWER_MS = 30_000, LATE_MS = 5000;      // so many looks in a row: a minute without the service, five seconds in which the session no longer waits
const readJSON = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

// The claude process this runs under: the first ancestor that is not a shell or node wrapper
function claudePid() {
  for (let pid = process.ppid, i = 0; i < 6 && pid > 1; i++) {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    if (!/^(sh|bash|dash|node)$/.test(stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')')))) return pid;
    pid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
  }
  return process.ppid;
}

function main() {
  const d = JSON.parse(readFileSync(0, 'utf8')), questions = d.hook_event_name === 'PermissionRequest' && d.tool_name === 'AskUserQuestion' && !d.agent_id && sound(d.tool_input?.questions);
  if (!questions || !/^[0-9a-f-]{36}$/i.test(d.session_id || '') || !wanted(DIR)) return;
  const { secret } = readJSON(CONFIG) || {}; if (!/^[0-9a-f]{64}$/.test(secret || '')) return;
  const n = randomBytes(8).toString('hex'), at = e => join(DIR, `${n}.${e}`), claude = claudePid(), born = started(claude), entry = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'sessions', `${claude}.json`);
  const look = follow(d.transcript_path, questions), me = { n, session: d.session_id, at: Date.now(), pid: process.pid, start: started(process.pid), transcript: d.transcript_path, use: look().use, questions: d.tool_input.questions };
  const end = out => { clearInterval(every); for (const e of ['json', 'answer', 'taken']) try { rmSync(at(e), { force: true }); } catch {} if (out) process.stdout.write(out, () => process.exit(0)); else process.exit(0); };
  let alone = 0, closed = 0, waited = false;
  // Is the question still open in the terminal?
  function open() {
    if (!born || started(claude) !== born) return false;
    const { use, over } = look(); if (over) return false; if (use && use !== me.use) { me.use = use; put(at('json'), JSON.stringify(me)); }
    // The transcript tells of every end that is known. This is for one that it does not tell, and for an answer at the PC that was there before this hook began: on a busy PC it may come late
    const status = readJSON(entry)?.status; if (status === 'waiting') { waited = true; closed = 0; } else if (status && (waited || Date.now() - me.at > LATE_MS)) closed++;
    alone = wanted(DIR) ? 0 : alone + 1; return closed < CLOSED && alone < ALONE;
  }
  // Only what the service sealed for this very question, whole and new
  function answer() {
    if (!existsSync(at('answer'))) return null;
    renameSync(at('answer'), at('taken')); const text = readFileSync(at('taken'), 'utf8'); rmSync(at('taken'));
    const a = unseal(secret, SEAL, text); return a?.n === n && Math.abs(Date.now() - a.ts) < ANSWER_MS && complete(questions, a.answers) ? a.answers : null;
  }
  const every = setInterval(() => {
    try {
      if (!open()) return end();
      const answers = answer(); if (answers) end(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow', updatedInput: { ...d.tool_input, answers } } } }));
    } catch { end(); }
  }, LOOK_MS);
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => end());
  try { mkdirSync(DIR, { recursive: true, mode: 0o700 }); put(at('json'), JSON.stringify(me)); } catch { end(); }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) try { main(); } catch { process.exit(0); }
