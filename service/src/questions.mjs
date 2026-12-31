// A question that a session asks with choices (Claude Code's tool AskUserQuestion), while it stands in the terminal of the session. hooks/question-hook.mjs waits beside it and
// lays it down in the folder "questions" as <n>.json, with a number of its own. An answer goes back as <n>.answer, sealed with the secret of Talk It Done, and counts once.
// Both ends use this file: what is a question and what is a whole answer, how it sounds and what may be said to it, and what the transcript tells of it.
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cannotUndo } from '../../hooks/undoable.mjs';
import { seal } from './envelope.mjs';
import { ALLOWS, toSpeech } from './speech.mjs';
import { LONGEST, plain } from './typing.mjs';

export const SEAL = 'answer', FRESH_MS = 20_000;      // FRESH_MS: so old may the word be that somebody can answer (the file "on")
const text = (v, most) => typeof v === 'string' && v.trim() !== '' && v.length <= most, N = /^[0-9a-f]{16}$/, UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// ---- What is a question, and what a whole answer ----
// -> the questions with only what is used here, or null when they do not have the shape that is known. Then they stay in the terminal
export function sound(list) {
  if (!Array.isArray(list) || !list.length || list.length > 8) return null;
  const ok = list.every(q => text(q?.question, 8000) && Array.isArray(q.options) && q.options.length > 0 && q.options.length <= 12 && q.options.every(o => text(o?.label, 2000)) && new Set(q.options.map(o => o.label)).size === q.options.length);
  if (!ok || new Set(list.map(q => q.question)).size !== list.length) return null;      // the text of a question is the key of its answer
  return list.map(q => ({ question: q.question, header: typeof q.header === 'string' ? q.header : '', multi: q.multiSelect === true, options: q.options.map(o => ({ label: o.label, description: typeof o.description === 'string' ? o.description : '' })) }));
}
// choices: one { picks: [numbers from 0], own: 'free words' } for each question. -> { question: text } for all of them, or null when one is missing or wrong.
// Claude Code writes several labels with a comma between them, and one that has a comma itself in quotes
export function answersOf(questions, choices) {
  if (!Array.isArray(choices) || choices.length !== questions.length) return null;
  const out = [];
  for (const [i, q] of questions.entries()) {
    const picks = [...new Set(Array.isArray(choices[i]?.picks) ? choices[i].picks : [])].sort((a, b) => a - b), own = typeof choices[i]?.own === 'string' ? plain(choices[i].own) : '';
    if (picks.some(p => !Number.isInteger(p) || p < 0 || p >= q.options.length) || own.length > LONGEST || picks.length + (own ? 1 : 0) < 1 || !q.multi && picks.length + (own ? 1 : 0) > 1) return null;
    const labels = picks.map(p => q.options[p].label);
    out.push([q.question, q.multi ? [...labels.map(l => l.includes(',') ? `"${l}"` : l), ...(own ? [own] : [])].join(', ') : labels[0] ?? own]);
  }
  return Object.fromEntries(out);
}
// The hook looks once more: each question, by its exact text, and nothing but text
export const complete = (questions, answers) => !!answers && typeof answers === 'object' && !Array.isArray(answers) && Object.keys(answers).length === questions.length && questions.every(q => Object.hasOwn(answers, q.question) && text(answers[q.question], 20_000));

// ---- By voice, and by a tap on a Show, where anybody in the room can do it ----
const GRAVE = [...Object.values(ALLOWS).map(([re]) => re), /delet|destroy|overwrit|uninstall|publish|deploy/i,
  /\b(?:wip(?:e|ing)|drop(?:s|ping)?|discard|purg|reset|revert|roll ?back|clean(?:s|ing)? ?up|kill|terminat|format(?:ting)? (?:the|my|your) (?:disk|drive)|replac|forc(?:e|ing)|abandon|get rid|throw away|rm|lose|lost)/i,
  /\b(?:pay|paid|buy|purchas|checkout|subscri|charg|bill|invoic|refund|donat|money|cost|price|dollar|euro|transfer|order (?:it|one|them|now|the|a))|[$\u20ac\u00a3]\s?\d/i,
  /\b(?:permi(?:t|ssion)|allow|grant|rights?\b(?! (?:side|hand|now|one|way))|access|admin|root|sudo|approv|authori[sz]|bypass|password|credential|secret|token|api key|login|public|everyone|go live|live site|production|prod\b|upload|share|post(?:s|ed|ing)?\b|tweet|call\b|contact|notify|invit|submit|sign\b)/i,
  /l\u00f6sch|loesch|entfern|senden|schick|bezahl|kauf|supprim|efface|envoy|payer|achet|borrar|elimin|enviar|pagar|comprar|cancell|inviar|apag/i];
// Does it speak of deleting, publishing, sending, paying or giving rights? The words of undoable.mjs and of the spoken yes, and more. In doubt it does
export function grave(words) {
  const t = String(words).normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1 $2'), flat = t.replace(/[_-]+/g, ' ');
  return GRAVE.some(re => re.test(t) || re.test(flat)) || cannotUndo('Bash', { command: t }).length > 0 || cannotUndo(`mcp__q__${flat.toLowerCase().match(/[a-z]+/g)?.join('_') || ''}_`).length > 0;
}
const PLACES = /\b(?:a file|some code|a link|an ID|something private|an address|an email address|a long number)\b/g, count = t => (t.match(PLACES) || []).length;
const ENGLISH = /\b(?:which|what|should|shall|how|the|would|do|does|is|are|want|where|when|who|can|pick|choose|your?|prefer|with|of|for|to)\b/i;
const flatten = t => t.toLowerCase().normalize('NFKD').replace(/['\u2019\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), RECOMMENDED = /\s*\(recommended\)/i;
// Would the user hear what stands there? Not when something was taken out of it, or two choices sound the same, or it is long, or in a language these words do not know
function unheard(q, wake) {
  const all = [q.question, ...q.options.map(o => o.label)], heard = all.map(t => toSpeech(t, wake));
  return !ENGLISH.test(q.question) || all.some((t, i) => !flatten(heard[i]) || count(heard[i]) > count(t) || /```|[^\P{L}\p{Script=Latin}]/u.test(t)) || new Set(q.options.map((o, i) => flatten(heard[i + 1]))).size < q.options.length || heard[0].length > 400 || heard.slice(1).some(t => t.length > 120);
}
// '' when it may be answered by voice, else why not: 'grave' or 'unheard'. All of it has to be harmless, also what is only said below a choice
export function kept(questions, wake) {
  if (questions.some(q => [q.question, q.header, ...q.options.flatMap(o => [o.label, o.description])].some(grave))) return 'grave';
  return questions.some(q => unheard(q, wake)) ? 'unheard' : '';
}
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1), end = s => /[.?!]$/.test(s) ? s : `${s}.`;
export const label = (o, wake) => toSpeech(o.label.replace(RECOMMENDED, ''), wake).replace(/[.?!]+$/, '');
// "Which database? One, Postgres. Two, SQLite."
export function aloud(q, wake) {
  return `${end(toSpeech(q.question, wake))} ${q.options.map((o, i) => `${cap(NUMBERS[i])}, ${label(o, wake)}${RECOMMENDED.test(o.label) ? ', recommended' : ''}.`).join(' ')}${q.multi ? ' You can name several.' : ''}`;
}
const LEAD = /^(?:(?:well|okay|ok|please|yes|um+|uh+|the answer is|answer|i(?:'d| would) (?:say|like|take|go with|pick|choose|prefer)|i(?:'ll| will)? (?:take|want|choose|pick|prefer)|let's (?:take|use|go with|do)|go (?:with|for)|take|use|pick|choose|select|it's|its)[\s,.:]+)+/i, OWN = /^(?:(?:well|okay|ok|please)[\s,.]+)*my answer is\b[\s,.:]*/i;
const num = w => { const i = Math.max(NUMBERS.indexOf(w), ORDER.indexOf(w)); return i >= 0 ? i : /^\d{1,2}(?:st|nd|rd|th)?$/.test(w) ? parseInt(w, 10) - 1 : -1; };
// One choice in the user's words. -> its number, or -1. Never a guess: what fits two of them fits none
function one(words, q, wake) {
  const t = flatten(words).replace(/ (?:please|thanks|thank you)$/, ''); if (!t) return -1;
  const there = i => i >= 0 && i < q.options.length ? i : -1, counted = /^(?:the )?(?:number|option|choice|answer) (\w+)$/.exec(t) || /^the (\w+)(?: (?:one|option|choice|answer))?$/.exec(t) || /^(\w+) (?:one|option|choice|answer)$/.exec(t);
  const names = q.options.map(o => flatten(label(o, wake))), same = names.indexOf(t);
  if (/^(?:the )?last(?: one| option| choice)?$/.test(t) && same < 0) return q.options.length - 1;
  if (counted && num(counted[1]) >= 0) return same >= 0 && same !== num(counted[1]) ? -1 : there(num(counted[1]));
  const said = t.split(' ').filter(w => !['the', 'a', 'option', 'one'].includes(w) || t === w), holds = said.length && said.join('').length > 2 ? names.flatMap((n, i) => said.every(w => n.split(' ').includes(w)) ? [i] : []) : [];
  const by = same >= 0 ? same : holds.length === 1 ? holds[0] : -1, at = num(t);
  return at < 0 ? holds.length > 1 && same < 0 ? -1 : by : by >= 0 && by !== at || holds.length > 1 && same < 0 ? -1 : there(at);
}
// What the user said to this question. -> { picks, own }, or null when it is no clear answer
export function choiceOf(said, q, wake) {
  const from = plain(said).replace(new RegExp(`^\\s*(?:${wake.join('|')})[\\s,.!:]+`, 'i'), ''), own = OWN.test(from), t = from.replace(OWN, '').replace(LEAD, '').trim();
  const first = one(from.replace(OWN, ''), q, wake), whole = first >= 0 ? first : one(t, q, wake); if (whole >= 0) return { picks: [whole], own: '' };
  if (q.multi) {
    if (/^(?:all|all of them|everything|both|both of them)$/.test(flatten(t)) && (!/both/i.test(t) || q.options.length === 2)) return { picks: q.options.map((_, i) => i), own: '' };
    const some = t.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).filter(Boolean).map(p => one(p, q, wake)); if (some.length > 1 && some.every(p => p >= 0)) return { picks: [...new Set(some)], own: '' };
  }
  const words = from.replace(OWN, '').trim(); return own && /[\p{L}\p{N}]/u.test(words) && words.length <= 1000 ? { picks: [], own: words } : null;
}
// What was taken, to say it back or to show it
export const taken = (questions, choices, clean) => questions.map((q, i) => [...(choices[i].picks || []).map(p => clean(q.options[p].label.replace(RECOMMENDED, ''))), ...(choices[i].own ? [clean(plain(choices[i].own))] : [])].map(t => t.replace(/[.\s]+$/, '')).join(', ')).join('; ');

// ---- What the transcript tells ----
function lines(path, from, to) {
  const fd = openSync(path, 'r'); try { const buf = Buffer.alloc(to - from); readSync(fd, buf, 0, to - from, from); return buf; } finally { closeSync(fd); }
}
const blocks = l => { try { const d = JSON.parse(l); return d.isSidechain || !Array.isArray(d.message?.content) ? [] : d.message.content.map(b => ({ ...b, d })); } catch { return []; } };
const shape = list => JSON.stringify((list || []).map(q => [q?.question, (q?.options || []).map(o => o?.label)]));
// For the hook, which is told no number of the call. -> look(): { use: its number once it stands there, over: is there an answer to it }. What was answered before the first look is another one
export function follow(path, questions) {
  const mine = shape(questions), open = new Set(), done = new Set(); let at = -1, rest = Buffer.alloc(0), use = '';
  return () => {
    let size; try { ({ size } = statSync(path)); } catch { return { use, over: false }; }
    const first = at < 0; if (first) at = Math.max(0, size - (8 << 20)); if (size < at) { at = size; rest = Buffer.alloc(0); }
    while (at < size) {
      const to = Math.min(size, at + (8 << 20)), buf = Buffer.concat([rest, lines(path, at, to)]), cut = buf.lastIndexOf(10) + 1; at = to; rest = buf.subarray(cut);
      for (const l of buf.toString('utf8', 0, cut).split('\n')) if (/AskUserQuestion|"tool_result"/.test(l)) for (const b of blocks(l)) {
        if (b.type === 'tool_use' && b.name === 'AskUserQuestion' && shape(b.input?.questions) === mine) { open.add(b.id); use = b.id; }
        if (b.type === 'tool_result') done.add(b.tool_use_id);
      }
    }
    if (first) { for (const id of done) open.delete(id); if (!open.has(use)) use = ''; }
    return { use, over: [...open].some(id => done.has(id)) };
  };
}
// For the service. -> { answers }, null in it when there were none; or null while nothing stands there
export function resultOf(path, use) {
  let size; try { ({ size } = statSync(path)); } catch { return null; }
  for (const l of lines(path, Math.max(0, size - (8 << 20)), size).toString('utf8').split('\n').reverse()) if (use && l.includes(use) && l.includes('"tool_result"')) for (const b of blocks(l)) {
    if (b.type === 'tool_result' && b.tool_use_id === use) { const a = b.d.toolUseResult?.answers; return { answers: a && !b.is_error && typeof a === 'object' && Object.keys(a).length ? a : null }; }
  }
  return null;
}

// ---- The folder ----
export const started = pid => { try { const s = readFileSync(`/proc/${pid}/stat`, 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; } catch { return ''; } };
export function put(path, body) { const tmp = `${path}.${process.pid}.tmp`; writeFileSync(tmp, body, { mode: 0o600 }); renameSync(tmp, path); }
// Is there somebody who could answer? The service says so every few seconds, or no hook waits
export const wanted = (dir, now = Date.now()) => { try { return Math.abs(now - statSync(join(dir, 'on')).mtimeMs) < FRESH_MS; } catch { return false; } };

const TAKE_MS = 6000, SURE_MS = 12_000, SHOW_MS = 15_000;
// The service's side: the questions that stand open now, and what became of each. state: open, sent (the answer is on its way), and then on (it has our answer), pc (it has another
// one, from the terminal), shut (closed there without one, or the session ended) or lost (nobody can tell)
export function createQuestions({ dir, secret, now = Date.now }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 }); const all = new Map(), at = f => join(dir, f); let told = 0;
  for (const f of readdirSync(dir)) if (/\.answer$|\.taken$|\.tmp$/.test(f)) rmSync(at(f), { force: true });      // from before: too old by now
  const set = (q, state) => { q.state = state; q.since = now(); };
  function look() {
    const files = new Set(readdirSync(dir).filter(f => /^[0-9a-f]{16}\.json$/.test(f)).map(f => f.slice(0, 16)));
    for (const n of files) {
      let d; try { d = JSON.parse(readFileSync(at(`${n}.json`), 'utf8')); } catch { files.delete(n); continue; }
      const q = all.get(n), lives = d.start && started(d.pid) === d.start; if (q) { q.use ||= d.use || ''; if (!lives) { files.delete(n); rmSync(at(`${n}.json`), { force: true }); } continue; }
      const questions = sound(d.questions); if (!lives) { rmSync(at(`${n}.json`), { force: true }); continue; }
      if (questions && UUID.test(d.session)) all.set(n, { n, session: d.session, at: Number(d.at) || 0, path: String(d.transcript || ''), use: d.use || '', questions, state: 'open', since: now(), no: '' });
    }
    for (const q of all.values()) {
      const waits = files.has(q.n);
      if (q.state === 'sent' || q.state === 'open' && !waits) {
        const r = resultOf(q.path, q.use);
        if (r) set(q, !r.answers ? 'shut' : q.state === 'sent' && Object.keys(q.sent).every(k => r.answers[k] === q.sent[k]) ? 'on' : 'pc');
        else if (q.state === 'open') { q.left ||= now(); if (now() - q.left > 2000) set(q, 'shut'); }      // the transcript may be a moment behind
        // It lies there and nobody takes it: back, and it can be answered again. Gone from there it was taken
        else if (now() - q.since > TAKE_MS && existsSync(at(`${q.n}.answer`))) { try { rmSync(at(`${q.n}.answer`)); set(q, 'open'); q.no = 'It was not taken. Try once more, or answer at the PC.'; } catch {} }
        else if (now() - q.since > SURE_MS) set(q, 'lost');
      } else if (!['open', 'sent'].includes(q.state) && now() - q.since > SHOW_MS && !waits) all.delete(q.n);
    }
  }
  // answers: from answersOf(). -> was it sent? Once: from then on it is no longer open
  function send(q, answers) {
    if (all.get(q?.n) !== q || q.state !== 'open' || !complete(q.questions, answers)) return false;
    q.sent = answers; q.no = ''; put(at(`${q.n}.answer`), seal(secret, SEAL, { n: q.n, ts: now(), answers })); set(q, 'sent'); return true;
  }
  const by = (a, b) => a.at - b.at || (a.n < b.n ? -1 : 1);
  return { dir, look, send, list: () => [...all.values()].sort(by), get: n => typeof n === 'string' && N.test(n) ? all.get(n) : undefined,
    // The one of this session that stands in its terminal: the oldest that is not answered. Else what became of the last one
    of(session) { const mine = [...all.values()].filter(q => q.session === session).sort(by); return mine.find(q => q.state === 'open' || q.state === 'sent') || mine.sort((a, b) => a.since - b.since).at(-1); },
    on(yes) { if (!yes) { if (told) rmSync(at('on'), { force: true }); told = 0; } else if (Math.abs(now() - told) > 4000) { told = now(); put(at('on'), ''); } }, wanted: () => told > 0 };
}
