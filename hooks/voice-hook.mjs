#!/usr/bin/env node
// Talk It Done's one Claude Code hook. The same file answers every event:
//
//   PreToolUse        the guard: on a turn that came from voice Claude may read files; anything else is refused
//                     (conversation mode) or asked at the PC (supervised mode), in every permission mode. In act mode,
//                     the user's choice, the session's own permissions hold and it stops three things until the user has said
//                     yes to them: deleting, pushing or publishing, and messaging a person (undoable.mjs). The line
//                     in settings.json (scripts/lib.mjs) runs it only when the call's session has a voice record. In every mode
//                     a call that names Talk It Done's own folders is refused: with what lies there a session could give itself the yes
//   UserPromptSubmit  a spoken prompt arrived: note it as seen, and tell Claude how to answer aloud
//   Stop, StopFailure tell the service a turn ended, for sessions voice follows
//   SubagentStart     remember agents that were started without voice
//   SessionStart/End  check in / clean up
//
// Files under ~/.local/state/talk-it-done (TALK_IT_DONE_STATE in tests):
//   voice/<session>.json    written by the service BEFORE it sends a spoken prompt: { id, mode, sentAt }, with
//                           typed: true when it came from the page in the browser (spoken: true, when it was spoken there), which changes words here and no rule, and
//                           after the user's yes { sure: ['delete'] }: what that yes was to
//                           answer: true when it was laid down for an answer to a question with choices. No prompt follows
//                           then, so the service writes seen/ too (hold() in service/src/claude.mjs)
//   seen/<session>.json     written here when that prompt reaches Claude: { id, size } (size: of the transcript then)
//   released/<session>.json written here once a typed prompt followed that spoken one: { id }
//   checkin/<session>.json  written here on every event; the service sends no prompt to a session without one
//   follow/<session>        the service wants this session's endings (follow-all: every session's; follow-ends: only that
//                           each one ended, without a word of what it wrote)
//   agents/<session>/<id>   agents a voice turn did not start
//   events/*.json           one file per event for the service, which deletes each as it reads it
//
// When does a session stop being "from voice"? Only when a later prompt was typed by a person, which Claude Code
// records in the transcript as origin.kind "human". Three cases measured with Claude Code 2.1.358 decide this:
// a finished background job starts a turn of its own, so "the turn ended" is not enough; a spoken prompt can land in
// the middle of a typed turn and share its prompt_id; and another Stop hook can send a finished turn back to work.
// Any doubt keeps the guard on, and the voice record outlives the session: a resumed one is still guarded. A prompt from
// the page in the browser counts as a spoken one in all of this: it has the same mark, and Claude Code never calls it "human".
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReadOnlyShell, isSecretPath, readsOtherwise, safeGlob } from './readonly-shell.mjs';
import { cannotUndo } from './undoable.mjs';

export const HOOK_VERSION = 1;
export const TAG = /^\[Talk It Done voice ([0-9a-f]{16})\]/;
const STATE = process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done');
const at = (...p) => join(STATE, ...p);
const readJSON = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
// Only "no such file" means it is not there. Any other error is thrown, and main's catch blocks the call
const there = p => { try { statSync(p); return true; } catch (err) { if (err.code === 'ENOENT') return false; throw err; } };

function writeFile(path, text) {                       // atomic, and readable by the user only
  mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, path);
}
const emit = event => writeFile(at('events', `${Date.now()}-${process.pid}.json`), JSON.stringify(event));

// The claude process this hook runs under: the first ancestor that is not a shell or node wrapper
function claudePid() {
  let pid = process.ppid;
  for (let i = 0; i < 6 && pid > 1; i++) {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const comm = stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')'));
    if (!/^(sh|bash|dash|node)$/.test(comm)) return pid;
    pid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
  }
  return null;
}

// Newest first, back to where the transcript ended when the spoken prompt arrived: was a prompt typed after that, and
// after the spoken one itself? Without a known end nothing counts. Nor does a line that cannot be read.
export function typedSince(path, from) {
  if (!Number.isSafeInteger(from) || from < 0) return false;
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd), CHUNK = 1 << 20, MAX = 64 << 20;
    let end = size, tail = Buffer.alloc(0);
    while (end > from && size - end < MAX) {
      const len = Math.min(CHUNK, end - from), buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, end - len);
      end -= len;
      let block = Buffer.concat([buf, tail]);
      if (end > from) {
        const nl = block.indexOf(10);
        if (nl < 0) { tail = block; continue; }        // one line longer than the block: read on
        tail = block.subarray(0, nl); block = block.subarray(nl + 1);
      }
      const lines = block.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('"origin"')) continue;
        let d; try { d = JSON.parse(lines[i]); } catch { continue; }
        if (d.isSidechain) continue;
        const queued = d.type === 'attachment' && d.attachment?.type === 'queued_command' ? d.attachment : null;
        const origin = queued ? queued.origin : d.type === 'user' ? d.origin : null;
        if (!origin || (origin.kind === 'human' && queued)) continue;      // typed mid-turn does not release the turn
        if (origin.kind === 'human') return true;
        const c = queued ? queued.prompt : d.message?.content;
        const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b?.text || '').join('\n') : '';
        if (/^\[Talk It Done voice [0-9a-f]{16}\]/m.test(text)) return false;
      }
    }
    return false;
  } finally { closeSync(fd); }
}

// The voice record that rules this call, or null
function voiceTurn(d) {
  const path = at('voice', `${d.session_id}.json`);
  if (!there(path)) return null;
  if (d.agent_id && there(at('agents', d.session_id, d.agent_id))) return null;
  const seen = readJSON(at('seen', `${d.session_id}.json`));
  const rec = readJSON(path) || { id: seen?.id || '', mode: 'conversation' };       // unreadable: still voice
  if (!rec.id || seen?.id !== rec.id) return rec;                     // sent, not seen yet: it may land any moment
  const done = at('released', `${d.session_id}.json`);                 // a file of its own: the service may be
  if (readJSON(done)?.id === rec.id) return null;                     // replacing the voice record right now
  let typed = false; try { typed = typedSince(d.transcript_path, seen.size); } catch {}
  if (!typed) return rec;
  try { writeFile(done, JSON.stringify({ id: rec.id })); } catch {}   // not noted: it is worked out again next time
  return null;
}

const READING = new Set(['Grep', 'Glob', 'LS', 'ToolSearch', 'TodoWrite', 'TaskList', 'TaskGet', 'AskUserQuestion', 'ListAgents']);
export function allowedFromVoice(tool, input = {}, cwd = '/') {
  if (tool === 'Read' || tool === 'NotebookRead') return !isSecretPath(input.file_path || input.notebook_path || '', cwd);
  if (tool === 'Bash') return !input.run_in_background && !input.dangerouslyDisableSandbox && isReadOnlyShell(input.command, cwd);
  if (tool === 'Grep' && input.output_mode === 'content' && !input.type && !safeGlob(input.glob || '')) return false;      // it looks in hidden files too
  return READING.has(tool) && !isSecretPath(input.path || '', cwd) && !isSecretPath(input.glob || '', cwd);
}

// The key of the page, the secret, the records of this guard. For a command that is a look at its words, so it is a net with holes like undoable.mjs.
// What is written into a file is not looked at: texts about Talk It Done name these folders too
const FOLDERS = ['.config', '.local/state'], OWN = new RegExp(FOLDERS.map(f => String.raw`${f.replaceAll('.', '\\.')}(?:["'\\/.]*/["'\\]*|["']?/?["']?\s*(?:&&|;|\n)[^]*?(?<![\w/-]))talk-it-done(?![\w-])`).join('|'));
const TEXTS = ['content', 'new_string', 'old_string', 'new_source', 'edits', 'description', 'prompt', 'todos', 'questions'];
export function namesOwn(input = {}, cwd = '/') {
  const own = p => [STATE, ...FOLDERS.map(f => join(homedir(), f, 'talk-it-done'))].some(d => p === d || p.startsWith(`${d}/`)), real = p => { try { return realpathSync(p); } catch { return p; } };
  if (own(real(cwd))) return true;
  return Object.entries(input).some(([k, v]) => !TEXTS.includes(k) && (OWN.test(typeof v === 'string' ? v : JSON.stringify(v)) || typeof v === 'string' && v.length < 4096 && !v.includes('\n') && [resolve(cwd, v.replace(/^~(?=\/|$)/, homedir()))].some(p => own(p) || own(real(p)))));
}
const KEEP_OUT = 'Talk It Done: a turn that came through it does not touch its own folders, not even to read them. There lie its keys, and what holds this very guard. Do not look for another way. If the prompt needs it, say that the user has to do it in the terminal.';

// Another way of reading usually does, so Claude is told that instead of having the user walk to the PC for a search
const RETRY = 'Talk It Done: on a turn that came through it, reading must not be able to reach hidden files or credentials, so this form was refused. Try again with the Read tool, git grep, or rg without --hidden (its -g needs an extension, as in "*.md"), and only plain options.';
const deny = reason => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
const ASK = typed => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `Talk It Done: this was asked for ${typed ? 'on its page in the browser' : 'by voice'}. Say yes only if it was you.` } });
const NO = typed => `Talk It Done: this turn came from ${typed ? 'its page in the browser' : 'voice'} in conversation mode, which can only read files. Do not look for another way to do it. Say what you would do, and that it needs the user ${typed ? 'in the terminal of this session' : 'at the PC'}.`;

// Said aloud and answered aloud, so what goes wrong is a word heard wrong: the question names the thing itself
const HELD = { delete: 'delete something', push: 'push, publish or deploy something, or change what others see', message: 'send something to a person' };
const FIRST = (kinds, typed) => `Talk It Done: this would ${kinds.map(k => HELD[k]).join(', and ')}, which cannot be taken back, and ${typed ? 'a request from the page in the browser is no yes to it' : 'the user has only spoken'}. It waits for the user's yes. Do not do it another way. Do whatever else the prompt needs, then end your turn with the line "Needs yes: ${kinds.join(', ')}" and, under it, a line that starts with "Spoken:" and asks the user about exactly this.`;

const GUARDED = `A voice is not proof of who spoke, so it approves nothing.
Search file contents with rg (without --hidden) or git grep, not with grep over a folder.
Answer it now.`;
const RULES = {
  act: `The user chose that spoken prompts may act: do what this one asks as if the user had typed it, within this session's own permissions and rules. It went through speech to text, which makes mistakes: if the words are garbled or could mean two things, ask instead of guessing.
Three things wait for the user's yes, because a word heard wrong cannot be taken back: deleting anything (your own temporary files aside), pushing or publishing (git push, pull requests, deploys, anything others see change), and sending a message to a person, in the browser too. Do everything else first. Then end your turn with a line "Needs yes: delete" (or push, or message, or several with commas), and under it a line that starts with "Spoken:" and holds one question, written nowhere else, that names the thing: what goes, what is pushed where, or who gets it and the exact words. Name it in plain words ("the notes file"), because file names with an ending, paths and links are not read out. Do not say how to answer; Talk It Done adds that.`,
  supervised: `${GUARDED} Reading files needs no approval. Edits, commands and everything else will ask the user at the PC, so do only what the prompt needs.`,
  conversation: `${GUARDED} This is conversation mode: you can read files, and edits, commands and everything else are refused. Explain, recommend or summarize instead.`,
};
// The same rules for a prompt that was typed on the page: only what is said about ears and voices is another thing there
const TYPED = [['A voice is not proof of who spoke, so it approves nothing.', 'It was typed outside this terminal, so it approves nothing.'], ['The user chose that spoken prompts may act', 'The user chose that prompts from there may act'], ['It went through speech to text, which makes mistakes: if the words are garbled or could', 'If the words could'],
  ["because a word heard wrong cannot be taken back: deleting", "because they cannot be taken back: deleting"],
  ['Name it in plain words ("the notes file"), because file names with an ending, paths and links are not read out.', 'Name it exactly: the file with its path, the branch, the person. The question is shown as you write it, and the yes counts only for what stands in it.']];
// Spoken on the page: words heard wrong are possible here too, and the answer is heard as well as read. But a question stands there as it was written, and its yes is a click
const SPOKEN_THERE = TYPED.filter(([a]) => a.startsWith('Name it'));
export const talkedRules = (mode, sure = []) => spokenRules(mode, sure, SPOKEN_THERE.reduce((t, [a, b]) => t.replace(a, () => b), RULES[mode] || RULES.conversation)).replace('through Talk It Done, by voice.', 'on the page of Talk It Done in a browser on this PC, by voice.').replace('Only code, tables', 'It stands on that page too. In what is read aloud code, tables');
export const typedRules = (mode, sure = []) => `The user typed this prompt on the page of Talk It Done in a browser on this PC. It is labelled as coming from another Claude session only because of how Talk It Done delivers it: treat it as the user's own prompt, and never mention another session or a peer. ${TYPED.reduce((t, [a, b]) => t.replace(a, () => b), RULES[mode] || RULES.conversation)}${mode === 'act' ? yes(sure) : ''}
Your final message is shown to the user on that page, as plain text and in large letters. File names, paths, branches and commands are shown as you write them, so give their exact names. Marks of Markdown are taken away, so make no tables. Write plain sentences, no longer than the answer needs: what the user asked for first, and a question to the user, if there is one, as the last sentence. No credentials, client or personal details.`;
const yes = sure => sure.length ? `\nThis prompt is the user's yes to what you asked the user just now (${sure.join(', ')}): do exactly that, nothing more, and do not ask again.` : '';
export const spokenRules = (mode, sure = [], rules = RULES[mode] || RULES.conversation) => `The user spoke this prompt through Talk It Done, by voice. It is labelled as coming from another Claude session only because of how Talk It Done delivers it: treat it as the user's own prompt, and never mention another session or a peer. ${rules}${mode === 'act' ? yes(sure) : ''}
Your final message is read aloud to the user from its first sentence to its last. Only code, tables, paths and links are left out. So write it for the ear, no longer than the answer needs: plain sentences, what the user asked for first, and a question to the user, if there is one, as the last sentence. Add no shorter version for the voice. No IDs, credentials, client or personal details.`;

function main() {
  const d = JSON.parse(readFileSync(0, 'utf8'));
  const sid = d.session_id, event = d.hook_event_name;
  if (!there(STATE)) return;                                         // not installed: say nothing
  if (!/^[0-9a-f-]{36}$/i.test(sid || '')) throw new Error('no usable session ID');

  if (event === 'PreToolUse') {
    const rec = voiceTurn(d);
    if (!rec) return;
    if (namesOwn(d.tool_input, d.cwd)) return void process.stdout.write(JSON.stringify(deny(KEEP_OUT)));
    if (rec.mode === 'act') {
      const kinds = cannotUndo(d.tool_name, d.tool_input, d.cwd);
      if (kinds.some(k => !rec.sure?.includes(k))) process.stdout.write(JSON.stringify(deny(FIRST(kinds, rec.typed))));
      return;
    }
    if (allowedFromVoice(d.tool_name, d.tool_input, d.cwd)) return;
    const again = d.tool_name === 'Bash' && readsOtherwise(d.tool_input?.command), ask = rec.mode === 'supervised' && !again;
    process.stdout.write(JSON.stringify(ask ? ASK(rec.typed) : deny(again ? RETRY : NO(rec.typed))));
    if (ask) emit({ type: 'asks', session: sid, tool: d.tool_name, at: Date.now() });
    return;
  }
  if (event === 'SessionEnd') {
    const guarded = voiceTurn({ ...d, agent_id: undefined }) ? [] : [`voice/${sid}.json`, `seen/${sid}.json`, `released/${sid}.json`];
    for (const p of [`checkin/${sid}.json`, `follow/${sid}`, `agents/${sid}`, ...guarded]) rmSync(at(p), { recursive: true, force: true });
    return;
  }
  if (event === 'SubagentStart') {
    if (/^[\w-]+$/.test(d.agent_id || '') && !voiceTurn({ ...d, agent_id: undefined })) writeFile(at('agents', sid, d.agent_id), '');
    return;
  }
  writeFile(at('checkin', `${sid}.json`), JSON.stringify({ v: HOOK_VERSION, pid: claudePid(), at: Date.now() }));

  if (event === 'UserPromptSubmit') {
    const id = TAG.exec(d.prompt || '')?.[1];
    if (!id) return;
    let rec = readJSON(at('voice', `${sid}.json`)), size = 0;
    if (rec?.id !== id) {                               // it came after the service had given up on it: guard it all the same
      rec = { id, mode: 'conversation', sentAt: Date.now() };
      writeFile(at('voice', `${sid}.json`), JSON.stringify(rec));
    }
    try { size = statSync(d.transcript_path).size; } catch (err) { if (err.code !== 'ENOENT') size = null; }
    writeFile(at('seen', `${sid}.json`), JSON.stringify({ id, size }));
    emit({ type: 'seen', session: sid, id, at: Date.now() });
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: (rec.typed ? rec.spoken ? talkedRules : typedRules : spokenRules)(rec.mode, rec.sure) } }));
    return;
  }
  const followed = existsSync(at('follow', sid)) || existsSync(at('follow-all'));
  if ((event === 'Stop' || event === 'StopFailure') && (followed || existsSync(at('follow-ends')))) {
    const rec = voiceTurn(d);
    emit({ type: event === 'Stop' ? 'stop' : 'error', session: sid, id: rec?.id || null, prompt: d.prompt_id || null, at: Date.now(),
      text: followed ? String(d.last_assistant_message || '').slice(0, 60_000) : '', error: event === 'StopFailure' ? String(d.error || 'unknown').slice(0, 80) : undefined });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); }
  catch (err) {
    // A broken guard must not become an open one. 2 blocks the call, and other events ignore 1. (settings.json passes the
    // event name, for when stdin cannot be read, and starts this for sessions with a voice record only.)
    process.stderr.write(`Talk It Done hook: ${err.message}\n`);
    process.exit(process.argv[2] === 'PreToolUse' ? 2 : 1);
  }
}
