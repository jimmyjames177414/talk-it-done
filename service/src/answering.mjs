// Who may answer a question that a session asks with choices, and with which words. The questions themselves are in questions.mjs; desk.mjs calls this and holds the switches.
//   A click on the page in the browser counts in every mode, as long as typing is on: whoever has the key of the page sits at this PC.
//   A voice, and a finger on a Show, count in "Acts without a yes" only: there anybody in the room can speak or tap. And never for a question that speaks of deleting,
//   publishing, sending, paying or giving rights, nor for one that cannot be heard whole: those are answered on the page or at the PC.
// An answer allows nothing: what the guard holds back still waits for a yes of its own (hooks/voice-hook.mjs). So before one goes out by voice, from a Show, or as own words from the page, the guard is
// laid over the rest of that turn (hold() in claude.mjs), also when the turn was typed in the terminal. Where that cannot be done nothing is sent.
import { aloud, answersOf, choiceOf, grave, kept, taken, unclear } from './questions.mjs';
import { keysOut, toSpeech } from './speech.mjs';
import { plain } from './typing.mjs';

const KNOWN_MS = 3000, YN = /^\W*(?:yes|yeah|yep|sure|no|nope|okay|ok)\b/i;
const HEARD_MS = 10 * 60_000, STANDS_MS = 60_000, NEXT_MS = 60_000, AGE_MS = 10_000, SURE_MS = 6000;      // STANDS_MS: so long the choices come up by themselves on a Show once they were read out
const cap = s => s.charAt(0).toUpperCase() + s.slice(1), low = s => /^(?:Which|What|Should|Shall|How|Do|Does|Is|Are|Where|When|Who|Can|Would)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
export const BELOW = 'Click a choice below the page.', ELSEWHERE = typed => `This one is answered ${typed ? 'on the page or ' : ''}at the PC.`;

// enabled(), acts(), typed(), mode(): is voice or typing on at all, is the mode the one that acts, can somebody type on a page now, and which mode is it. say: makes the reply. chose(s, key): the user speaks to this session now
export function createAnswers({ store, claude, enabled, acts, typed, mode, wake, say, chose = () => {}, wait, now, log = () => {} }) {
  const heard = new Map(), halves = new Map(), soon = new Map(), why = new Map();      // question -> { key: when it was read out there }; the Echo -> { n, choices, until }; session -> looks; question -> kept()
  // doubt: questions after which the user heard another one, so an answer that names no session could be meant for that. It is asked again first. told: the one that a summary named last, without its choices
  const doubt = new Set(), told = new Map();
  // What each Echo was told last, and the last summary, for all of them: { n, at }. A name or a number with no session is meant for that, or for the session the user switched to
  const last = new Map(); let sum = null;
  const newest = key => { const l = last.get(key); return sum && !(l?.at > sum.at) ? sum : l; };
  // With more than one that asks, the reply says whose answer it was
  const many = () => claude.sessions().sessions.filter(s => claude.status(s) === 'waiting').length > 1, whose = name => many() ? `${cap(name)}: ` : '';
  const reason = q => { if (!why.has(q.n)) why.set(q.n, kept(q.questions, wake)); return why.get(q.n); };
  const read = (q, key) => now() - (heard.get(q.n)?.[key] ?? -Infinity) < HEARD_MS;      // this very question, with its choices, on this Echo
  const clean = t => toSpeech(t, wake), open = id => { const q = store.of(id); return q?.state === 'open' ? q : null; };
  const became = (q, words) => ({ on: `${words ? `${cap(words)}. ` : ''}It goes on.`, pc: 'It was answered at the PC.', shut: 'It was closed at the PC, without an answer from here.', lost: 'No word came back whether the answer was taken. Look at the session.', sent: 'The answer is on its way, and the session has not confirmed it yet.' })[q.state] || q.no;

  // A click on a choice of the page counts like a key at the PC: it lays down no guard, and a yes from before ends with it all the same. -> '' when the answer may go, else why not
  function covered(q, s, choices, page) {
    try {
      if (page && !choices.some(c => c.own)) { claude.unsure(s.id); return ''; }
      if (!claude.guarded(s)) return page ? 'Its guard has not checked in, so own words are not sent from here. Take a choice, or answer at the PC.' : `Its guard is not running, so nothing was sent. ${ELSEWHERE(typed())}`;
      if (claude.hold(s, { path: q.path, mode: mode(), typed: page }) === true) return '';
    } catch (err) { log(`no guard for an answer: ${err.code || err.name}`); }
    return 'Its guard could not be set, so nothing was sent. Answer at the PC.';
  }
  // Once, whole, and only while it stands in the terminal. page: from the page in the browser. -> '' when it is on its way, else why not
  function send(q, s, choices, page = false) {
    const answers = answersOf(q.questions, choices);
    if (!answers) return 'That was not a whole answer, so nothing was sent.';
    if (!s || claude.status(s) !== 'waiting' || q.state !== 'open') return 'That question is no longer open, so nothing was sent.';
    const no = covered(q, s, choices, page); if (no) return no;
    if (!store.send(q, answers)) return 'That question is no longer open, so nothing was sent.';
    q.took = choices; log(`an answer to ${s.id.slice(0, 8)}, ${q.questions.length} questions`); return '';
  }
  async function sent(q, words) { for (let i = 0; q.state === 'sent' && i < SURE_MS / 150; i++) { await wait(150); store.look(); } return became(q, words); }

  // From the page (answer) or a Show (pick, n: "<number>.<choices of the first question>.<of the second>", such as "0123456789abcdef.1.0,2"). -> what to say of it
  async function tap({ do: what, id, n, choices, age }, sessions) {
    if (!(age >= 0 && age < AGE_MS)) return log('answer refused: old');
    const [number, ...some] = what === 'pick' && typeof n === 'string' ? n.split('.') : [n], q = store.get(number), s = sessions.find(s => s.id === id);
    if (!q || store.of(id) !== q) return 'That question is no longer open, so nothing was sent.';
    const not = what === 'pick' ? !enabled() || !acts() || !claude.guarded(s) ? 'Not from here now, so nothing was sent.' : reason(q) ? ELSEWHERE(typed()) : '' : !typed() ? 'Typing is off, so nothing was sent.' : '';
    if (not) { log('answer refused: not from there'); return not; }
    if (what === 'pick') { if (some.some(p => !/^\d{1,2}(?:,\d{1,2})*$/.test(p))) return log('answer refused: malformed'); choices = some.map(p => ({ picks: p.split(',').map(Number), own: '' })); }
    const no = send(q, s, choices, what === 'answer'); if (no) { q.no = no; return no; }
    const words = taken(q.questions, choices, clean); return what === 'pick' ? sent(q, words) : '';
  }

  // ---- By voice ----
  const elsewhere = (q, name) => acts() && !reason(q) && guards(q) ? '' : acts() ? ELSEWHERE(typed()) : `${cap(name)} is waiting for you at the PC, and I can't answer that by voice. Nothing was sent.`;
  const guards = q => { const s = claude.sessions().sessions.find(s => s.id === q.session); return !!s && claude.guarded(s); };
  const half = (q, key) => { const h = halves.get(key); return h?.n === q.n && h.until > now() ? h.choices : []; };
  async function spoken(q, s, name, key, text, named = false, older = false) {
    const who = whose(name), no = elsewhere(q, name); if (no) return say(acts() ? who + no : no, { code: 'waiting' });
    if (!named && (older || doubt.has(q.n) || !read(q, key))) return repeat(q, name, key);      // a number is for what was heard, and that could have been another one
    const before = half(q, key), i = before.length, one = choiceOf(text, q.questions[i], wake);
    if (!one) return null; halves.delete(key);
    if (one.own && grave(one.own)) return say(who + ELSEWHERE(typed()));
    const choices = [...before, one], next = q.questions[i + 1];
    if (next) { halves.set(key, { n: q.n, choices, until: now() + NEXT_MS }); hears(q.n, key); return say(`${who}${cap(taken([q.questions[i]], [one], clean))}. Next: ${low(aloud(next, wake))}`, { listen: true }); }
    const words = taken(q.questions, choices, clean), wrong = send(q, s, choices); if (wrong) return say(who + wrong);
    chose(s, key); return say(who + await sent(q, words), { pending: true });
  }
  // Nothing is sent, and the question is asked once more with its numbers
  const part = (q, key) => { const h = halves.get(key), i = half(q, key).length; if (i) h.until = now() + NEXT_MS; hears(q.n, key); return aloud(q.questions[i], wake); }, HOW = 'Say its number, or say, my answer is, and then your own words.';
  const again = (q, name, key) => say(`${whose(name)}I did not catch which one, so nothing was sent. ${part(q, key)} ${HOW}`, { listen: true }), repeat = (q, name, key) => say(`${cap(name)} asked: ${low(part(q, key))} ${HOW}`, { listen: true });
  // Something was said that names no session. lay(session): for words that answer nothing from where they were said, as on the page in the browser. It is an answer only when it clearly is one of the choices, and only to what this Echo read out: last, or before that when the user switched to its session or spoke to it from there since then (since). Any other one is asked once more first. null: it is none
  async function said(text, c, { key, check, sessions, all, current, since = 0, lay }) {
    if (!['prompt', 'select', 'ask'].includes(c.kind) || c.sure || check && YN.test(text)) return null;
    const mine = store.list().filter(q => open(q.session) === q && now() - Math.max(heard.get(q.n)?.[key] ?? -Infinity, told.get(q.n) ?? -Infinity) < HEARD_MS), own = current && open(current.id);
    // A yes or a no is for what was heard last, and not for a question from before that
    const all4 = [...mine, ...(own && !mine.includes(own) ? [own] : [])].filter(q => q === own || !doubt.has(q.n) || told.has(q.n) || !YN.test(text));
    const at = q => q.questions[half(q, key).length], clear = all4.filter(q => choiceOf(text, at(q), wake)), fit = clear.length ? clear : all4.filter(q => unclear(text, at(q), wake)); if (!fit.length) return null;
    if (c.kind === 'select' && [...all.values()].some(n => n === c.name)) return null;      // "use menu", and there is a session menu
    if (fit.length > 1) return say(`${cap(['', '', 'two', 'three', 'four'][fit.length] || String(fit.length))} sessions ask something, so nothing was sent. Say, tell ${all.get(fit[0].session)}, and then your answer.`);
    const s = sessions.find(s => s.id === fit[0].session); return s ? lay ? lay(s) : await spoken(fit[0], s, all.get(s.id), key, text, false, newest(key)?.n !== fit[0].n && !(fit[0] === own && since >= (newest(key)?.at ?? 0))) || again(fit[0], all.get(s.id), key) : null;
  }
  // It was said to this session, which waits. named: the user said its name. null: there is no question that is known here
  async function to(s, text, name, key, named) {
    const q = open(s.id); if (!q || !acts()) return null;
    return await spoken(q, s, name, key, text, named) || again(q, name, key);
  }
  // What is said when it comes up. '' when nothing is known of a question
  // page: for the page in the browser, where only a click answers
  function words(s, name, page = false) {
    const q = open(s.id); if (!q) return ''; const many = q.questions.length;
    if (reason(q) === 'unheard') return `${cap(name)} asks something that is better read. ${page ? BELOW : ELSEWHERE(typed())}`;
    const no = page ? ` ${BELOW}` : acts() && claude.guarded(s) && !reason(q) ? '' : ` ${ELSEWHERE(typed())}`;
    return `${cap(name)} asks${many > 1 ? ` ${many} things. First` : ''}: ${low(aloud(q.questions[0], wake))}${no}`;
  }
  // The session waits, and its hook is about to say for what: two looks long
  function comes(s) {
    if (s.reg?.waitingFor === 'permission prompt' || !store.wanted() || store.of(s.id)?.state === 'open') { soon.delete(s.id); return false; }
    const n = (soon.get(s.id) || 0) + 1; soon.set(s.id, n); if (n > 2) soon.delete(s.id); return n <= 2;
  }
  // Read out there, with its choices. Only that counts: a summary or a notification has the question alone
  const hears = (n, key) => { if (store.get(n)) { heard.set(n, { ...heard.get(n), [key]: now() }); last.set(key, { n, at: now() }); doubt.delete(n); told.delete(n); } };
  // The user heard something else that asks. session: the one whose question was the last of a summary
  function doubts(session = null) { told.clear(); for (const q of store.list()) doubt.add(q.n); const q = session && open(session); sum = q ? { n: q.n, at: now() } : null; if (q) told.set(q.n, now()); }
  // For a notification and a summary, in the words of words(): its text, and read: true when a voice says only that it is better read. null: no question is known, and the transcript may tell
  const asking = id => { const q = open(id); return q && { text: q.questions[0].question, read: reason(q) === 'unheard' }; };
  // It has its answer, though its session may still be called waiting: it needs nobody any more
  function settled(s) { const q = store.of(s.id); return !!q && s.reg?.waitingFor !== 'permission prompt' && (q.state === 'sent' || ['on', 'pc', 'shut'].includes(q.state) && s.since * 1000 <= q.since); }
  // It waits since a moment ago, and what for is not known yet
  const soonKnown = s => store.wanted() && s.reg?.waitingFor !== 'permission prompt' && !open(s.id) && !s.question && now() - s.since * 1000 < KNOWN_MS;

  // ---- For the board. The page in the browser has it as the session wrote it, a Show as it is spoken, and only while a finger there may answer, or is told that it may not ----
  // took: the questions of this session that have an answer from here, also while the next one stands there already. With a no, the last one that was sent to it was refused, so it has another one
  function row(s) {
    const q = store.of(s.id); if (!q) return {};
    const over = !['open', 'sent'].includes(q.state), web = typed(), read = web ? t => keysOut(plain(t)) : clean;
    if (!web && (!enabled() || !acts() || !claude.guarded(s))) return {};
    const no = web || !reason(q) ? '' : ELSEWHERE(false), all = !over && (web || reason(q) !== 'unheard');
    return { quest: { n: q.n, state: over ? 'over' : q.state, web, no: over ? became(q, q.took ? taken(q.questions, q.took, read) : '') : no || q.no, good: q.state === 'on' || q.state === 'pc', ...(web ? { took: store.list().filter(x => x.session === s.id && x.state === 'on' && !x.no).map(x => x.n) } : {}), now: !over && !web && !no && Object.values(heard.get(q.n) || {}).some(t => now() - t < STANDS_MS),
      list: all ? q.questions.map(x => ({ head: read(x.header), text: read(x.question), multi: x.multi, options: x.options.map(o => ({ label: read(o.label), about: read(o.description), ...(web && o.preview ? { code: keysOut(plain(`|${o.preview}`)).slice(1) } : {}) })) })) : [] } };
  }
  function look() { store.look(); for (const m of [heard, why, told, doubt]) for (const n of m.keys()) if (!store.get(n)) m.delete(n); }
  return { look, tap, said, to, words, comes, hears, doubts, asking, settled, soonKnown, row, open };
}
