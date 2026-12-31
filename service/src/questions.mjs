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
  const ok = list.every(q => text(q?.question, 8000) && Array.isArray(q.options) && q.options.length > 0 && q.options.length <= 12 && q.options.every(o => text(o?.label, 2000) && [o.description, o.preview].every(v => v == null || typeof v === 'string' && v.length <= 20_000)) && new Set(q.options.map(o => o.label)).size === q.options.length);
  if (!ok || new Set(list.map(q => q.question)).size !== list.length) return null;      // the text of a question is the key of its answer
  // preview: code or a drawing that the terminal shows beside a choice
  const word = v => typeof v === 'string' ? v : '';
  return list.map(q => ({ question: q.question, header: word(q.header), multi: q.multiSelect === true, options: q.options.map(o => ({ label: o.label, description: word(o.description), preview: word(o.preview) })) }));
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
// A net with holes, and wide on purpose: it refuses many a harmless question. What gets through still meets the guard, which is laid down with every such answer (answering.mjs)
const GRAVE = [...Object.values(ALLOWS).map(([re]) => re),
  // to lose something
  /delet|destroy|overwrit|uninstall|publish|deploy|obliterat|annihilat|irrevers|vanish|disappear|\b(?:wip(?:e|ing)|nuk(?:e|ing)|empt(?:y|ie)|truncat|scrap|scratch|squash|rebas|rewrit|amend|drop(?!-?down)|discard|purg|reset|revert|undo|roll(?:s|ed|ing)? ?back|clean|clear|flush|prun|trash|shred|kill|terminat|format(?:ting|s)? (?:it|the|my|your|this|that|all|disk|drive)|replac|forc(?:e|ing)|abandon|get(?:s|ting)? rid|throw|toss|dump|zap|gut(?:s|ted)?\b|axe\b|sweep|strip(?:s|ping)?\b|cut(?:s|ting)?\b|rm\b|los(?:e|ing|s|t)|gone\b|gets? rid|no longer|start(?:s|ing)? (?:over|again|afresh|fresh|anew|from)|permanent|for good|migrat|cannot be|can ?not be|cant be)/i,
  // to put something out
  /\b(?:ship|roll(?:s|ed|ing)?(?: \w+){0,4} out\b|rollout|launch|live\b|online|on the (?:web|internet|air)|releas|pull request|prs?\b|merg|push|appl(?:y|ies|ied)|execut|upload|submit|post(?:s|ed|ing)?\b|tweet|blog|broadcast|announc|public|production|prod\b|staging)/i,
  // to pay
  /\b(?:pay|paid|buy|bought|purchas|check ?out|subscri|charg|bill|invoic|refund|donat|money|cost|price|dollar|euro|pounds?\b|transfer|wir(?:e|ing) |order|book(?:s|ed|ing)?\b|reserv|renew|upgrad|downgrad|hir(?:e|ing)|rent|sell|sold|trad(?:e|ing)|invest|bid\b|tip\b|expens|budget|fees?\b|fund|wallet|credit|trial)|[$\u20ac\u00a3\u00a5]\s?\d|\d\s?[$\u20ac\u00a3\u00a5]/i,
  // to reach a person
  /\b(?:tell|let(?:s|ting)? (?:\w+ ){1,3}know|answer|repl(?:y|ies)|respond|comment|ticket|issues?\b|review|messag|e?mail|dms?\b|ping|text (?:him|her|them|every\w+)|ask|writ(?:e|es|ing) (?:to|back)|inform|report|forward|reach(?:es|ing)? out|contact|call(?:s|ed|ing)?\b|notif|invit|shar(?:e|ing)|escalat|assign|mention|complain|apologi|send|sign(?:s|ed|ing|ature)?\b)/i,
  // to give rights, and to take a protection away
  /\b(?:permi(?:t|ssion)|allow|grant|revok|rights?\b(?! (?:side|hand|now|one|way))|access|admin|owner|member|collaborat|roles?\b|root|sudo|privileg|chmod|chown|approv|authori[sz]|authent|bypass|password|passphrase|passcode|credential|secret|tokens?\b|keys?\b|accounts?\b|log ?in|sign ?in|everyone|everybody|any(?:one|body)|strangers?|visible|expos|firewall|secur|protect|safe|guard|sandbox|encrypt|decrypt|certificat|trust|verif|validat|confirm|checks?\b|checking|hooks?\b|ports?\b|unlock|unblock|disabl|deactivat|disarm|suppress|ignor|skip|turn(?:s|ed|ing)?(?: [\w']+){0,6} off\b|switch(?:es|ed|ing)?(?: [\w']+){0,6} off\b|off\b|shut|reboot|restart|power|halt|suspend|crash|stop(?:s|ped|ping)? (?:the|all|every|it|them|those|asking)|yes to|unattended|automatic|everything (?:you|it|without)|without (?:asking|a yes|me|limit))/i,
  // to do what stands somewhere else
  /\b(?:follow(?:s|ing)? (?:the|its|those|these|what)|do(?:es|ing)? (?:what|whatever|as|everything)|whatever|instructions?)\b/i,
  /l\u00f6sch|loesch|entfern|senden|schick|bezahl|kauf|ver\u00f6ffentlich|freigeb|supprim|efface|envoy|payer|achet|publi|borrar|elimin|enviar|pagar|comprar|cancell|inviar|apag/i];
// Without what nobody sees: signs of no width, accents of their own, and letters in another shape
const seen = t => String(t).normalize('NFKC').replace(/[\p{Cf}\p{DI}]|(?![\s])\p{Cc}/gu, '');
const bare = t => seen(t).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u0142\u0141]/g, 'l').replace(/[\u00f8\u00d8]/g, 'o').replace(/[\u0111\u0110]/g, 'd').replace(/\u0131/g, 'i').replace(/\u00df/g, 'ss').replace(/[\u00e6\u00c6]/g, 'ae').replace(/[\u0153\u0152]/g, 'oe');
// A digit or a sign in the place of a letter, as in "de1ete"
const LEET = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' }, letters = (t, one) => t.replace(/[\w@$]*[a-z][\w@$]*/gi, w => w.replace(/[03457@$]/g, c => LEET[c] ?? c).replace(/1/g, one));
// Does it speak of deleting, publishing, sending, paying or giving rights? The words of undoable.mjs and of the spoken yes, and more. In doubt it does: also with a letter that is
// none of the Latin ones, because it may only look like one of them
const strange = t => /[^\P{L}a-zA-Z]/u.test(bare(t));
export function grave(words) {
  const t = seen(words).replace(/([a-z])([A-Z])/g, '$1 $2'), plainer = bare(t); if (strange(t)) return true;
  const spelled = plainer.replace(/\b(?:[a-z][\s._*-]+){3,}[a-z]\b/gi, w => w.replace(/[\s._*-]/g, '')), all = [t, plainer, spelled, letters(plainer, 'l'), letters(plainer, 'i')].flatMap(x => [x, x.replace(/[_-]+/g, ' '), x.replace(/['\u2019]/g, ''), x.replace(/\s+/g, ' ')]), flat = plainer.replace(/[_-]+/g, ' ');
  return all.some(x => GRAVE.some(re => re.test(x))) || cannotUndo('Bash', { command: plainer }).length > 0 || cannotUndo(`mcp__q__${flat.toLowerCase().match(/[a-z]+/g)?.join('_') || ''}_`).length > 0;
}
const PLACES = /\b(?:a file|some code|a link|an ID|something private|an address|an email address|a long number)\b/g, count = t => (t.match(PLACES) || []).length;
const ENGLISH = /\b(?:which|what|should|shall|how|the|would|do|does|is|are|want|where|when|who|can|pick|choose|your?|prefer|with|of|for|to)\b/i;
const flatten = t => t.toLowerCase().replace(/['`\u00b4\u02bc\u2018\u2019\u2032]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), RECOMMENDED = /\s*\(recommended\)/i;
// Would the user hear what stands there? Not when something was taken out of it, or two choices sound the same, or it is long, or in a language these words do not know
function unheard(q, wake) {
  const all = [q.question, ...q.options.map(o => o.label)], heard = all.map(t => toSpeech(t, wake));
  return !ENGLISH.test(q.question) || all.some((t, i) => !flatten(heard[i]) || count(heard[i]) > count(t) || /```|[^\P{L}\p{Script=Latin}]/u.test(t)) || new Set(q.options.map((o, i) => flatten(heard[i + 1]))).size < q.options.length || heard[0].length > 400 || heard.slice(1).some(t => t.length > 120);
}
// '' when it may be answered by voice, else why not: 'grave' or 'unheard'. All of it has to be harmless, also what is only said below a choice. What stands beside a choice as code or a drawing
// is not heard, and has no room on a Show
export function kept(questions, wake) {
  const all = questions.flatMap(q => [q.question, q.header, ...q.options.flatMap(o => [o.label, o.description, o.preview])]); if (all.some(strange)) return 'unheard'; if (all.some(grave)) return 'grave';
  return questions.some(q => q.options.some(o => o.preview) || unheard(q, wake)) ? 'unheard' : '';
}
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1), end = s => /[.?!]$/.test(s) ? s : `${s}.`;
export const label = (o, wake) => toSpeech(o.label.replace(RECOMMENDED, ''), wake).replace(/[.?!]+$/, '');
// "Which database? One, Postgres. Two, SQLite."
export function aloud(q, wake) {
  return `${end(toSpeech(q.question, wake))} ${q.options.map((o, i) => `${cap(NUMBERS[i])}, ${label(o, wake)}${RECOMMENDED.test(o.label) ? ', recommended' : ''}.`).join(' ')}${q.multi ? ' You can name several.' : ''}`;
}
const LEAD = /^(?:(?:well|okay|ok|please|yes|um+|uh+|the answer is|answer|i(?:'d| would) (?:say|like|take|go with|pick|choose|prefer)|i(?:'ll| will)? (?:take|want|choose|pick|prefer)|let's (?:take|use|go with|do)|go (?:with|for)|take|use|pick|choose|select|it's|its)[\s,.:]+)+/i, OWN = /^(?:(?:well|okay|ok|please)[\s,.]+)*my answer is\b[\s,.:]*/i;
// Numbers in one form, for what is said and for what stands there: "two" and "2" are #2, "second" and "2nd" are #2nd
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100 }, digits = w => /^\d+$/.test(w) ? String(BigInt(w)) : '';
const form = w => { const n = NUMBERS.indexOf(w) + 1, o = ORDER.indexOf(w) + 1, d = digits(w) || TENS[w]; return n || d ? `#${n || d}` : o ? `#${o}th` : /^\d+(?:st|nd|rd|th)$/.test(w) ? `#${parseInt(w, 10)}th` : w; };
const wordsOf = t => flatten(t).split(' ').filter(Boolean).map(form), num = w => /^#\d{1,2}(?:th)?$/.test(w) ? parseInt(w.slice(1), 10) - 1 : -1;
// Words that turn a choice into its opposite, or hang a condition on it. What was said must not leave one of them out
const TURNS = new Set(`not dont doesnt didnt wont wouldnt cant cannot couldnt shouldnt isnt arent wasnt aint mustnt havent hasnt never no non none nothing nobody neither nor nope without except excluding exclude excludes besides instead unless until
  but if less minus skip skips skipping stop stops stopping cancel cancels abort quit end ends avoid avoids ignore ignores omit leave leaves remove drop refuse reject decline deny against wait hold pause later undo back off out disable un hardly rather nicht kein keine ohne nie pas sans jamais nunca sin senza ninguno`.split(/\s+/));
const FILL = new Set('do it that this them these those the a an i to is be so just please here now of one option'.split(' ')), turns = ws => ws.filter(w => TURNS.has(w)).length;
const run = (ws, some) => ws.some((_, i) => some.every((w, k) => ws[i + k] === w)), DOUBT = -2;      // run: do these words stand there, one after the other?
// One choice in the user's words. -> its number, -1 when it is none, or DOUBT when it could be one and it is not clear. Never a guess: only its number, its whole text, or a part that fits no
// other one, leaves out no word that turns the meaning, and is not only such a word
function one(words, q, wake) {
  const t = wordsOf(flatten(words).replace(/ (?:please|thanks|thank you)$/, '')); if (!t.length) return -1;
  const names = q.options.map(o => wordsOf(label(o, wake))), same = names.findIndex(n => n.join(' ') === t.join(' ')), line = t.join(' ');
  const fits = some => names.flatMap((n, i) => run(n, some) ? [i] : []), or = (at, others) => others.every(i => i === at) ? at : DOUBT;
  if (same >= 0) { const at = place(); return at === null || at === same ? same : DOUBT; }
  // As a place: "number two" is that, unless those very words stand in another choice. "The second one" and "two" may also mean a choice that has that number in its text
  function place() {
    if (/^(?:the )?last(?: #1| option| choice)?$/.test(line)) return q.options.length - 1;
    const m = /^(?:the )?(?:number|option|choice|answer) (#\S+)$/.exec(line) || /^(?:the )?(#\S+)(?: (?:#1|option|choice|answer))?$/.exec(line), n = m ? num(m[1]) : -1; return n >= 0 && n < q.options.length ? n : null;
  }
  const at = place();
  if (line === 'the #1') return DOUBT;
  if (at !== null) return or(at, /last/.test(line) ? fits(['last']) : fits(/number|option|choice|answer/.test(line) ? t.filter(w => w !== 'the') : [t.find(w => num(w) >= 0)]));
  const cut = t.at(-1) === '#1' && t.length > 1 ? t.slice(0, -1) : t, said = cut.filter(w => !['the', 'a', 'an', 'option'].includes(w)); if (said.join('').length < 2) return -1;
  const holds = names.flatMap((n, i) => said.every(w => n.includes(w)) ? [i] : []); if (!holds.length) return -1;
  const n = names[holds[0]], own = turns(said);
  return holds.length > 1 || turns(n) !== own || own && !run(n.filter(w => !['the', 'a', 'an', 'option'].includes(w)), said) || said.every(w => TURNS.has(w) || own && FILL.has(w)) || own && n.includes('yes') && !said.includes('yes') || said.join('').length < 3 && !said.some(w => w[0] === '#') ? DOUBT : holds[0];
}
// What the user said, without the wake word: all of it, the same without what leads to an answer, and whether it says "my answer is"
function heardAs(said, wake) { const from = plain(said).replace(new RegExp(`^\\s*(?:${wake.join('|')})[\\s,.!:]+`, 'i'), ''), all = from.replace(OWN, ''); return { own: OWN.test(from), all, t: all.replace(LEAD, '').trim() }; }
const several = t => t.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).filter(Boolean);
// What the user said to this question. -> { picks, own }, or null when it is no clear answer
export function choiceOf(said, q, wake) {
  const { own, all, t } = heardAs(said, wake), first = one(all, q, wake), whole = first === -1 ? one(t, q, wake) : first; if (whole >= 0) return { picks: [whole], own: '' };
  if (q.multi) {
    if (/^(?:all|all of them|everything|both|both of them)$/.test(flatten(t)) && (!/both/i.test(t) || q.options.length === 2)) return { picks: q.options.map((_, i) => i), own: '' };
    const some = several(t).map(p => one(p, q, wake)); if (some.length > 1 && some.every(p => p >= 0)) return { picks: [...new Set(some)], own: '' };
    if (some.includes(DOUBT)) return null;
  }
  const words = all.trim(); return own && whole !== DOUBT && /[\p{L}\p{N}]/u.test(words) && words.length <= 1000 ? { picks: [], own: words } : null;
}
// It is no clear answer, and yet it was meant as one: all its words are words of the choices, numbers and what stands between them. Then the question is asked again
const BETWEEN = new Set('and or both either all everything only yes yeah yep sure maybe number choice answer last my in for with'.split(' '));
export function unclear(said, q, wake) {
  const { all, t } = heardAs(said, wake); if (choiceOf(said, q, wake)) return false; if ([all, t, ...(q.multi ? several(t) : [])].some(p => one(p, q, wake) === DOUBT)) return true;
  const there = new Set(q.options.flatMap(o => wordsOf(label(o, wake)))), ws = wordsOf(t), names = w => num(w) >= 0 && num(w) < q.options.length || there.has(w) && !FILL.has(w) && !BETWEEN.has(w) && !TURNS.has(w);
  return ws.some(names) && ws.every(w => names(w) || there.has(w) || num(w) >= 0 || FILL.has(w) || BETWEEN.has(w) || TURNS.has(w));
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
  const all = new Map(), at = f => join(dir, f); let told = 0;
  // Whatever lies there, or is gone, stops only the questions: the service goes on with everything else. The folder comes back by itself
  const lying = () => { try { mkdirSync(dir, { recursive: true, mode: 0o700 }); return readdirSync(dir); } catch { return []; } }, away = f => { try { rmSync(at(f), { force: true }); } catch {} };
  for (const f of lying()) if (/\.answer$|\.taken$|\.tmp$/.test(f)) away(f);      // from before: too old by now
  const set = (q, state) => { q.state = state; q.since = now(); }, result = q => { try { return resultOf(q.path, q.use); } catch { return null; } };
  function look() {
    const files = new Set(lying().filter(f => /^[0-9a-f]{16}\.json$/.test(f)).map(f => f.slice(0, 16)));
    for (const n of files) {
      let d; try { d = JSON.parse(readFileSync(at(`${n}.json`), 'utf8')); } catch { files.delete(n); continue; }
      if (!d || typeof d !== 'object') d = {};      // no question: it goes, as one whose hook is gone
      const q = all.get(n), lives = d.start && started(d.pid) === d.start; if (q) { q.use ||= d.use || ''; if (!lives) { files.delete(n); away(`${n}.json`); } continue; }
      const questions = sound(d.questions); if (!lives) { away(`${n}.json`); continue; }
      if (questions && UUID.test(d.session)) all.set(n, { n, session: d.session, at: Number(d.at) || 0, path: String(d.transcript || ''), use: d.use || '', questions, state: 'open', since: now(), no: '' });
    }
    for (const q of all.values()) {
      const waits = files.has(q.n);
      if (q.state === 'sent' || q.state === 'open' && !waits) {
        const r = result(q);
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
    on(yes) { if (!yes) { if (told) away('on'); told = 0; } else if (Math.abs(now() - told) > 4000) try { put(at('on'), ''); told = now(); } catch { told = 0; } }, wanted: () => told > 0 };
}
