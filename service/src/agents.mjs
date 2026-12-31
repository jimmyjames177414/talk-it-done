// How many agents run on this PC now, for the page "Agents" on the Show (show/agents.js): the live Claude sessions and their sub-agents. Read only.
// `node service/src/agents.mjs` prints it. Of a transcript only the date and the last lines are looked at, for what kind of line stands there; no word of it comes out.
// The one text that does is an agent's task title, five words at most, through plain().
//
// A running agent and a finished one, in this order:
//   its session's program is gone, or was started after the agent's last sign      gone
//   agent-*.meta.json says "finished": true, and nothing was written after it      gone: Claude Code writes it when it tells the session that the agent is done
//   the last line is "[Request interrupted by user"                                gone: it was stopped
//   the last line ends its turn, and nothing came for 20 seconds                   gone
//   a command of it runs, for over a minute                                        waits; after 11 minutes, longer than a command may take: still
//   nothing written for 5 minutes, and no command runs                             still: nobody can know, so the number is "about"; gone after an hour
//   otherwise                                                                      works
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createSessions } from './sessions.mjs';

const MARK = '[Request interrupted by user';
const MIN = 60_000, STILL = 5 * MIN, RUNS = 11 * MIN, LOST = 60 * MIN;
export const MOST = 25;                              // so many are drawn; the number is always the true one

// --- a task title as it may stand on the Show. Every word must be on this list, else the whole title is "a task": a name must not get there ---
const KNOWN = new Set(`a about add adapt after agent agents all an and animate answer answers apply are as ask assess assistant at audit be before bring browser bug bugs build by captions change check choose claude clean clock code collect
color colors colour colours command compare continue copy correct crawl create critique cut dashboard debug deep deploy design desk do docs draft draw echo eight error errors every extract fact fetch file files fill film films final find finish first five fix follow
for four fresh from game gather give go grade grep headphones headset help hidden home house how hunt idea ideas implement improve in ingest inspect install into is it keep landing last learn line list listen look loop loops make map measure
merge missing moment more morning move music new next night nine no not notes of old on one open or our page pages paint pc phone picture pictures pixel plan plans play player polish prepare probe prototype prove publish put question questions quick re-review
read real rebuild record redesign redo refactor refresh release remove render repair replace report research review rework rewrite round run scan scope screen screens script scripts search second session sessions settle settings seven show simplify six skill skills small sort sound sounds
speech split start state step stop style summarize survey sweep take teams ten test tests that the their then these third this three tidy to trace trail translate triage trim try tune two update upgrade use verify video videos voice voices wait watch
weather web western what when where which why windows with word words work write `.split(/\s+/));
const LOOSE = /^(a|an|the|of|to|for|with|on|in|and|or|as|at|by|from|after|before|into|is|its|it|than|that|so|not)$/i;
const PRIVATE = /\d{3,}|#\s?\d|\bINC\d*\b|\bPR\b|\bAB#|https?:|www\.|[@\\~<>]|\w\/|\/\w|\w\.[a-z]\w*/i;       // work items, addresses, paths, file names
export function createPlain() {
  return (title, most = 5) => {
    const t = String(title ?? '').replace(/[\s\p{C}]+/gu, ' ').trim(), all = t.split(/[^\p{L}'\u2019-]+/u).map(w => w.replace(/['\u2019]s?$/, '')).filter(w => /\p{L}/u.test(w));
    if (!all.length || PRIVATE.test(t) || all.some(w => { const l = w.toLowerCase(); return !KNOWN.has(l); })) return 'a task';
    let w = t.split(/[:,;.(]/)[0].trim().split(' '); if (w.length < 2) w = t.replace(/[:,;.()]/g, '').split(' ');
    w = w.slice(0, most); while (w.length > 1 && LOOSE.test(w.at(-1))) w.pop();
    return w.join(' ').slice(0, 40).trim();
  };
}

// --- one sentence out of the titles: only words that stand here ---
const TOPICS = [[/\b(films?|videos?|loops?)\b/i, 'films'], [/\bgames?\b/i, 'a game'], [/\b(speech|voices?)\b/i, 'speech'], [/\b(headset|headphones|microphone)\b/i, 'a headset'], [/\bweather\b/i, 'weather'],
  [/\b(screens?|show)\b/i, 'a screen'], [/\b(pictures?|draw|drawing)\b/i, 'pictures'], [/\bpages?\b/i, 'a page'], [/\b(review|audit|check|verify)\b/i, 'checks'], [/\btests?\b/i, 'tests'], [/\bplans?\b/i, 'a plan'], [/\b(ingest|notes)\b/i, 'notes'],
  [/\b(read|research|compare|find|search)\b/i, 'reading'], [/\b(fix|repair)\b/i, 'repairs'], [/\b(build|implement)\b/i, 'building']];
const N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], num = n => N[n] || String(n), s = (n, w) => `${w}${n === 1 ? '' : 's'}`, cap = t => t[0].toUpperCase() + t.slice(1);
export function sentence(sessions, about = false) {
  const run = sessions.flatMap(x => x.agents), n = run.length, needs = sessions.filter(x => x.state === 'needs').length, still = run.filter(a => a.state === 'still').length, some = `${about ? 'about ' : ''}${n} ${s(n, 'agent')}`;
  if (needs) return `${cap(num(needs))} ${s(needs, 'session')} ${needs === 1 ? 'needs' : 'need'} you.${n ? ` ${cap(some)} at work.` : ''}`;
  if (!n) { const w = sessions.filter(x => x.state === 'works').length; return w ? `No agents. ${cap(num(w))} ${s(w, 'session')} at work.` : 'All is quiet. Nobody is working.'; }
  const busy = sessions.filter(x => x.agents.length).length, t = [...new Set(run.flatMap(a => a.task === 'a task' ? [] : TOPICS.find(([re]) => re.test(a.task))?.[1] ?? []))];
  const head = `${cap(some)} for ${num(busy)} ${s(busy, 'session')}`, end = still ? ` ${cap(num(still))} ${still === 1 ? 'stands' : 'stand'} still.` : '';
  for (let k = Math.min(4, t.length); k; k--) { const line = `${head}: ${t.slice(0, k).join(', ')}${t.length > k ? ' and more' : ''}.${end}`; if (line.length <= 60) return line; }
  return `${head}.${end}`;
}

// --- what a transcript ends with ---
function tail(path, most) { const f = openSync(path, 'r'); try { const { size } = fstatSync(f), l = Math.min(most, size), b = Buffer.allocUnsafe(l), got = readSync(f, b, 0, l, size - l); return { t: b.toString('utf8', 0, got), whole: l === size }; } finally { closeSync(f); } }
// 'stopped', 'ended', 'command' (one runs), or '' (Claude thinks, or it cannot be told)
export function lastKind(path) {
  const { t, whole } = tail(path, 1 << 16), lines = t.split('\n'); if (!whole) lines.shift();
  for (const line of lines.reverse()) {
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (d?.type !== 'user' && d?.type !== 'assistant') continue;
    const c = d.message?.content, last = Array.isArray(c) ? c.at(-1) : { type: 'text', text: c };
    if (d.type === 'user') return last?.type === 'text' && String(last.text).startsWith(MARK) ? 'stopped' : '';       // a file that was read may hold the same words, but that is no text
    return last?.type === 'tool_use' ? 'command' : ['end_turn', 'refusal', 'stop_sequence'].includes(d.message?.stop_reason) ? 'ended' : '';
  }
  return '';
}

export function createAgents({ home = homedir(), now = Date.now, ...more } = {}) {
  const plain = createPlain(), live = createSessions({ home, ...more }), metas = new Map(), ends = new Map(), where = new Map();
  function folder({ id, cwd, root }) {
    const known = where.get(id); if (known) return known;
    const top = join(home, root, 'projects'), own = join(top, String(cwd || '').replace(/[^A-Za-z0-9_-]/g, '-'), id), at = d => { const f = join(d, 'subagents'); if (existsSync(f)) { where.set(id, f); return f; } };
    if (at(own)) return where.get(id); if (existsSync(own)) return null;          // it has none yet
    let all = []; try { all = readdirSync(top); } catch {}
    for (const p of all) if (at(join(top, p, id))) return where.get(id);
    return null;
  }
  function state(log, m, g, st, t) {
    const quiet = t - g.mtimeMs; if (quiet > LOST) return null;
    const after = m.done && g.mtimeMs - st.mtimeMs > 1500; if (m.done && !after) return null;        // written after its end: it was sent on, and works again
    if (!after && quiet < 3000) return 'works';
    let e = ends.get(log); if (e?.at !== g.mtimeMs || e.size !== g.size) ends.set(log, e = { at: g.mtimeMs, size: g.size, kind: lastKind(log) });
    if (e.kind === 'stopped' || e.kind === 'ended' && (after || quiet > 20_000)) return null;
    return e.kind === 'command' ? quiet > RUNS ? 'still' : quiet > MIN ? 'waits' : 'works' : quiet > STILL ? 'still' : 'works';
  }
  function agentsOf(x, from) {
    const dir = folder(x), list = [], t = now(); let files = []; if (dir) try { files = readdirSync(dir); } catch { where.delete(x.id); }
    for (const f of files) {
      const name = /^agent-([\w-]+)\.meta\.json$/.exec(f)?.[1]; if (!name) continue;
      const path = join(dir, f), log = join(dir, `agent-${name}.jsonl`);
      try {
        const g = statSync(log); if (g.mtimeMs < from || t - g.mtimeMs > LOST) continue;
        const st = statSync(path); let m = metas.get(path);
        if (m?.at !== st.mtimeMs) { const j = JSON.parse(readFileSync(path, 'utf8')); metas.set(path, m = { at: st.mtimeMs, task: plain(j?.description), done: j?.finished === true }); }
        const is = state(log, m, g, st, t); if (is) list.push({ id: name.slice(0, 12), task: m.task, minutes: Math.max(0, Math.round((t - (g.birthtimeMs || g.mtimeMs)) / MIN)), state: is, born: g.birthtimeMs });
      } catch { /* half written, or just taken away: the next look has it */ }
    }
    return list.sort((a, b) => a.born - b.born).map(({ born: _, ...a }) => a);
  }
  // null: it cannot be read. { agents, sessions, about, says, list }: the two numbers, is the first one sure, the sentence, and what is drawn
  return function look() {
    const { fresh, sessions } = live.list(); if (!fresh) return null;
    const list = sessions.map(x => ({ id: x.id.slice(0, 8), state: { waiting: 'needs', busy: 'works' }[x.reg.status] || 'rests', agents: agentsOf(x, x.started) }));
    for (const m of [metas, ends]) if (m.size > 3000) m.clear();
    const run = list.flatMap(x => x.agents), about = run.some(a => a.state === 'still'), says = sentence(list, about); let room = MOST;
    return { agents: run.length, sessions: list.length, about, says, list: list.map(x => { const agents = x.agents.slice(0, room); room -= agents.length; return { ...x, agents }; }) };
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const look = createAgents(), cost = []; let v;
  for (let i = 0; i < 6; i++) { const c = process.cpuUsage(), t = performance.now(); v = look(); const d = process.cpuUsage(c); cost.push(`${((d.user + d.system) / 1000).toFixed(1)} (${(performance.now() - t).toFixed(0)})`); }
  console.log(JSON.stringify(v, null, 1)); console.error('ms of processor (and by the clock), first and later looks:', cost.join(', '));
}
