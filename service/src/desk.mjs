// The rules: who may be spoken to, what is sent where, and what is said back. Nothing here touches the network or Claude
// directly (main.mjs and claude.mjs do), so the tests can run all of it.
import { randomBytes } from 'node:crypto';
import { BELOW, createAnswers } from './answering.mjs';
import { leadingName, match, spokenList, spokenNames } from './names.mjs';
import { parse, steers, takenBack } from './intents.mjs';
import { asked as asksFor, createCalls, gist, lastAsks, tell as tellMissed } from './calls.mjs';
import { answer, keyword, needs, parts, toSpeech } from './speech.mjs';
import { LONGEST, plain, question, readable, wants as wantsTo } from './typing.mjs';

const REQUEST_MS = 10_000;            // a request older than this is refused
const CONTROL_MS = 70_000;            // Home Assistant repeats its switches every 20 s; silent this long = off
const SEEN_MS = 7_000;                // how long an acknowledgement waits for Claude to have the prompt
const LOST_MS = 120_000;              // a prompt an idle session never took
const HOLD_MS = 30 * 60_000;          // how long a prompt waits for a busy session
const ASKING_MS = 60_000;             // how long "which one?" stays open
const PROGRESS_MS = 5 * 60_000;
const HOLDS_MS = 30 * 60_000;         // how long a session the user chose stays chosen after the user last spoke to it, before the usual one is back
const CHECK_MS = 5 * 60_000;          // how long Claude's "shall I?" can be answered
const ASKED_MS = 10 * 60_000;         // how long one word can be the answer to a session's question
const LOOKS_MS = 10 * 60_000;         // how long the board carries what the sessions said, after the user last looked at it
const WORK_MS = 60_000;               // a spoken request that took this long was work, not a question
const STALE_EVENT_MS = 10 * 60_000;
const ON_IT = ['On it.', 'Got it.', 'Okay, on it.', 'Will do.', 'Right away.'];      // To the usual session something short instead of "Sent to", and not always the same
const LINE = 5;                       // requests that can wait for one busy session
const TURNS = 6, GONE_MS = 3 * 60_000;      // the user's requests on the Show: so many, and so long after the last word of each 
const BEGIN_MS = 30_000;              // an answer nobody began to speak in this time stands there as answered
const WAITS = 'An answer waits for your headset.';      // all that the Show says of it
const PIECE_MS = 60_000;              // one piece is never spoken longer than this: no word from the Echo any more
const PIECE = 220;                    // characters in one piece of what is read out. The user can break in at once, Voice off waits for the end of a piece
const CUT_MS = 10_000;                // a turn that ended without saying so (someone pressed Escape at the PC)
const NOT_SENT = new Set(['no-session', 'no-socket', 'no-key', 'unsafe-socket-dir', 'unreachable', 'no-reply-socket', 'refused', 'denied', 'expired']);      // see send() in sessions.mjs
const SPEAKS = { all: ['finished', 'waiting', 'error', 'progress', 'ready'], finished: ['finished', 'ready'], attention: ['waiting', 'error'], silent: [] };
const DOING = { Bash: 'running a command', Read: 'reading files', Grep: 'searching files', Glob: 'searching files', Edit: 'editing a file', Write: 'writing a file', NotebookEdit: 'editing a notebook', Agent: 'running an agent', WebSearch: 'searching the web', WebFetch: 'reading a web page' };
// What the user's finger can ask a session, in the words Claude gets
const TAPS = { go: 'Continue with what you were doing, or with what you recommended.', where: 'Where are we? Say what is done, what is left and what comes next.', need: 'Do you need anything from me? If you do, say exactly what.' };
const TAPPED = { go: 'Carry on', where: 'Where are we?', need: 'Need me?' };      // and what stands on the button
const WANTS = { Bash: 'run a command', Edit: 'edit a file', Write: 'write a file', NotebookEdit: 'edit a notebook', Agent: 'start an agent' };
// The whole request is a yes, or a no. "Yes, but leave the second one" is neither: Claude gets the words, and asks again
const YES = /^(?:(?:oh |okay |ok )?(?:yes|yeah|yep|yup|sure|confirmed|confirm|approved|go ahead|do it|please do)(?:[\s,.!]+(?:yes|please|sure|confirm|go ahead|do it|do that|delete it|push it|send it|computer))*)$/i, NO = /^(?:no|nope|don't|do not|not now|leave it|no,? (?:don't|do not|leave it|stop|cancel))(?: do (?:it|that))?(?:[\s,.!]+computer)?$/i;
const ANSWERS = /^(?:yes|yeah|yep|sure|no|nope|okay|ok|allow|approved?|continue|proceed|go|retry|again|correct|right|wrong|both|all|neither|either|first|second|third|last|one|two|three|four|five|help|\d+)$/i;
// After "never mind" to a request that was already sent
const TOOK_BACK = 'The user took the last request back, and you were stopped. Do nothing more for it, and undo nothing. Say in one short sentence what was already done for it, or that nothing was.', DROPPED = 'Okay, dropped.', TAKEN_MS = 120_000;
const wordsOf = s => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu));
const again = (first, then) => { const was = wordsOf(first), is = wordsOf(then); return [...was].filter(w => is.has(w)).length >= was.size / 2; };      // the same answer, written once more
// Typed on the page in the browser: its answer stands there and is never spoken. The key it has in place of an Echo's, one for each session
const PAGE = 'page:', onPage = origin => String(origin?.key).startsWith(PAGE);
// Spoken on that page while no session was open there. PAGE_TURNS: so many requests of the page, with what is to be read out of each, go with the board
const TALK = `${PAGE}talk`, PAGE_TURNS = 6, CLICK = 'Click Yes or No below the page.', PART = 'Part of the question can only be read on the page.';
// To tell whether the voice left something out: the letters and signs, without line ends, quotes, and the marks at the end of a word or a line
const bare = t => t.normalize('NFKC').toLowerCase().replace(/^[ \t]*[-*•·][ \t]+/gm, '').replace(/[`'"“”‘’()]/g, '').replace(/\s*[—–]\s*/g, ' ').replace(/(?<=[\p{L}\p{N}])[.,:;!?]+(?=\s|$)/gu, '').replace(/\s+/g, '');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const ready = status => status === 'idle' || status === 'shell';

// turns(list) gets the user's last requests with what became of each, whenever that changes.
// typing() -> { on, mode, own } while there is a page in the browser that may be typed on (typing.mjs), else null. own: there is no Home Assistant, so its mode holds
// store: the questions with choices that stand open in a terminal (questions.mjs), if they can be answered from here
// scene(name) plays one of Rachel's scenes and tells how many ms it takes: an answer waits for the scene before it
export function createDesk({ claude, config = {}, publish, show = () => {}, mood = () => {}, scene = () => 0, board = () => {}, turns: showTurns = () => {}, video = { state: () => 'gone', start: () => false, steer() {}, open: () => false }, media = { ready() {}, rest() {}, pause: async () => null }, typing = () => null, store = null, save = () => {}, saved = {}, now = Date.now, log = () => {}, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const wake = config.wakeWords || ['computer', 'alexa', 'echo', 'amazon', 'ziggy'];
  let control = null, connected = false, offset = 0, lastControl = saved.lastControl || 0, selected = saved.selected || null, used = saved.used || 0, place = saved.place || null;
  let started = now();
  const asked = new Map(Object.entries(saved.asked || {}));           // session -> the spoken prompt it is answering
  const follows = new Map(Object.entries(saved.follows || {}));       // session -> the Echo that last spoke to it
  const held = new Map(), opening = new Map(), asking = new Map(), ids = new Map(), waiters = new Map();
  const carried = new Map(), wants = new Map(), finishing = new Map(), before = new Map(), missing = new Map();
  const readings = new Map();                                        // what is on its way to an Echo: its pieces, and the last one that was begun
  const settled = new Map();                                         // session -> its last question that was answered, or that it went on from
  const checks = new Map(), questions = new Map();                    // the Echo -> what waits for its yes; session -> when it last asked the user something
  // After a summary: the session whose question was the last in it. said: that question, once it was said again
  let named = null;                                                  // { session, until, said }
  let onIts = 0, recent = [], queue = Promise.resolve(), lastState = '';
  // The board on the Show: what the user sees of the sessions there, and what the user's last tap did
  const told = new Map();
  let lastTap = '', tapAt = 0, looked = 0, telling = false, flash = null, ended = null, endedAt = 0, lastBoard = '', boardAt = 0;

  // The user's requests, oldest first. Only here: not in what is saved, not in the log, not on the broker. prompt: the id it went to a session with
  let turns = [], lastTurns = null, turnsAt = 0, turnsDue = false, wasOn = started;

  // The newest typed request of each session. Not among the turns: those are what is spoken. After a new start the ones that are at work are known again, without their words
  const typed = new Map([...asked].filter(([, a]) => a.typed).map(([id, a]) => [id, { n: a.typed, page: true, ...(a.spoken ? { spoken: true } : {}), ...(a.talk ? { talk: true } : {}), session: id, prompt: a.id, state: a.seen ? 'work' : 'heard', text: '', said: a.said || 0, at: a.at, since: a.at }]));
  // One that waited then is lost. The page still has its words
  for (const [id, n] of saved.waiting || []) typed.set(id, { n, page: true, session: id, state: 'failed', text: 'Talk It Done was started anew while this one waited, so it was not sent.', at: started, since: started, prior: typed.get(id) });
  const every = () => [...turns, ...[...typed.values()].flatMap(t => t.prior ? [t.prior, t] : [t])];      // prior: the one before it, that was still at work
  // Every request of the page, spoken or typed, the newest last. The page knows its own by their number, and reads out what became of them
  let pages = [...typed.values()];
  const listed = t => { pages.push(t); while (pages.length > PAGE_TURNS) { const i = pages.findIndex(o => !isOpen(o)); pages.splice(i < 0 ? 0 : i, 1); } };
  const aloud = (t, text) => { t.say = parts(toSpeech(text, wake), PIECE); t.said = (t.said || 0) + 1; };
  let known4 = '', ownAt = 0;                                       // the typing() of the last look

  const calls = createCalls({ saved: saved.calls, now, keep: () => keep() });      // who needs the user, and what the user missed
  const keep = () => save({ calls: calls.saved(), lastControl, selected, used, place, asked: Object.fromEntries(asked), follows: Object.fromEntries(follows), waiting: [...typed].filter(([, t]) => t.state === 'wait').map(([id, t]) => [id, t.n]) });
  const names = list => spokenNames(list, config.aliases);
  const live = () => claude.sessions();
  // spokeTo: which session the user last spoke to or switched to on each Echo, and when. Only words and fingers of the user's count, and a new start forgets it
  const spokeTo = new Map(), choose = (id, key) => { selected = id; used = now(); if (key) { spokeTo.delete(key); spokeTo.set(key, { id, at: used }); if (spokeTo.size > 50) spokeTo.delete(spokeTo.keys().next().value); } keep(); };
  const spokeAt = (key, s) => { const l = spokeTo.get(key); return s && l?.id === s.id ? l.at : -Infinity; };
  // The usual session: the newest one of that name (config.defaultSession: "nightly-build" finds today's)
  const usualOne = sessions => config.defaultSession ? sessions.filter(s => s.name.startsWith(config.defaultSession) && /^\W*(?:\d|$)/.test(s.name.slice(config.defaultSession.length)) && claude.guarded(s)).sort((a, b) => a.name < b.name ? 1 : -1)[0] : undefined;
  // Whom the user means when the user names nobody: the session the user chose, as long as the user keeps speaking to it, else the usual one.
  // One that ended while in use is not replaced
  function current(sessions) {
    if (!config.defaultSession || (selected && (now() - used < HOLDS_MS || asked.has(selected)))) return sessions.find(s => s.id === selected);
    const usual = usualOne(sessions);
    if (usual && usual.id !== selected) { selected = usual.id; keep(); }
    return usual || sessions.find(s => s.id === selected);
  }
  const minutes = d => d.getHours() * 60 + d.getMinutes();
  const clock = t => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? m[1] * 60 + Number(m[2]) : null; };
  function quiet(hours = control, at = now()) {
    const from = clock(hours?.quietFrom), to = clock(hours?.quietTo), t = minutes(new Date(at));
    return from !== null && to !== null && from !== to && (from < to ? t >= from && t < to : t >= from || t < to);
  }
  // Off unless Home Assistant said "on" lately, over a connection that is up
  const heard = () => connected && !!control && now() - control.heard < CONTROL_MS;
  const enabled = () => heard() && control.enabled;
  const speaks = kind => enabled() && !quiet() && (SPEAKS[control.notify] || []).includes(kind);
  const say = (speech, more = {}) => ({ speech, listen: false, pending: false, ...more });

  // What a session asks with choices, and who may answer it (answering.mjs)
  const quiz = store && createAnswers({ store, claude, wake, say, wait, now, log, enabled, acts: () => control?.mode === 'act' && !typing()?.own, typed: () => !!typing()?.on && enabled(), mode: () => control?.mode,
    chose: (s, key) => { named = null; choose(s.id, key); if (!follows.has(s.id)) { follows.set(s.id, { key }); claude.follow(s.id); keep(); } } });
  function onAnswer(t) {
    queue = queue.then(async () => { looked = now(); const text = await quiz?.tap(t, live().sessions); if (text && t.do === 'pick') { flash = { n: now(), text }; note(null, text); } })
      .catch(err => log(`answer failed: ${err.message}`)).then(() => { state(); drawBoard(); });
    return queue;
  }

  // Spoken in pieces: Home Assistant says when it begins one, and then its words go on the screen. ask: what waits for the user's yes. It
  // comes last, and can be answered from the moment it is spoken. aloud: the user asked to hear it, so no setting for announcements counts
  // turn: the request it answers. sums: it is a summary, see summed(). quest: the number of the question with choices in it. -> whether it goes to an Echo
  function announce(kind, { request = null, origin = null, speech, ask, sums, aloud = false, you = null, turn = null, n = turn?.n, quest }) {
    if (onPage(origin)) { if (ask) asks(origin.key, { ...ask, turn }); return !!ask; }      // the page has it on its board. Its question can be answered at once, and there only
    const speak = aloud ? enabled() : speaks(kind);
    if (!speak && !request) return false;                                   // nobody is waiting for it and it may not be spoken
    const reading = randomBytes(8).toString('hex'), pieces = parts(speech, PIECE);
    if (ask) ask = { ...ask, turn };
    if (ask) pieces.push(`${ask.text} Wake me, then say yes or no.`);
    speech = pieces.join(' ');
    for (const [id, r] of readings) if (now() - r.made > HOLD_MS) readings.delete(id);
    if (speak && checks.has(origin?.key)) checks.get(origin.key).again = true;      // the user hears something else now
    if (speak) readings.set(reading, { pieces, at: -1, ask, key: origin?.key, made: now(), you, turn, n, sums, quest });
    if (String(origin?.key).startsWith('app:')) { if (quest) { named = null; quiz.hears(quest, origin.key); } else if (sums === undefined && speech.includes('?')) quiz?.doubts(); }
    if (ask && String(origin?.key).startsWith('app:')) asks(origin.key, ask);      // a phone has all of it at once
    publish('announce', { kind, request, origin, speech, speak, ...(speak ? { reading, pieces } : {}), ...(ask && { asks: true }) });
    note(null, cut(speech, 300));
    return speak;
  }
  function onPiece({ key, reading, piece, seconds }) {
    const r = readings.get(reading), repeats = r?.waits && piece === r.at;      // the headset went in the middle of it
    if (!r || !enabled() || !Number.isInteger(piece) || piece <= r.at && !repeats || piece >= r.pieces.length) return;
    const first = Math.min(r.at + 1, piece), words = r.pieces.slice(first, piece + 1).join(' ');      // more than one: an Echo that takes only the whole
    if (r.quest) quiz.hears(r.quest, key);
    r.at = piece; r.waits = false; if (r.turn) r.turn.waits = false;
    if (r.sums !== undefined) summed(r.sums); else if (words.includes('?')) { named = null; if (!r.quest) quiz?.doubts(); }      // a question that came before the summary may have been spoken only now, or one after it
    if (r.turn && r.turn.state !== 'no') { set(r.turn, 'speaking'); r.turn.ear = key; }
    if (r.ask && piece === r.pieces.length - 1) show(null, typing() ? whole(r.ask) : r.ask.shown, asks(r.key, r.ask)); else show(r.you, words, undefined, seconds > 0 ? seconds : undefined, r.n);
  }
  // The user hears or reads what several sessions ask. From now on a yes goes nowhere before the question is said again by the one that asks it
  function summed(session) { quiz?.doubts(session); for (const c of checks.values()) c.again = true; named = session ? { session, until: now() + ASKED_MS, said: '' } : null; }
  function note(you, desk) { recent = [{ at: now(), you, desk }, ...recent].slice(0, 10); }

  // ---- The user's requests, and what became of each ----
  const OPEN = ['heard', 'work', 'wait', 'ask'], isOpen = t => OPEN.includes(t.state);
  const clean = t => toSpeech(t.replace(new RegExp(`^\\s*(?:${wake.join('|')})[,.!:]\\s*`, 'i'), ''), wake);
  // gist: what goes to the session, without "tell website to"
  function begin(said, state, { origin, tap, text = '', late }, gist = said) {
    if (String(origin?.key).startsWith('app:') || onPage(origin)) return null;          // a phone has its own screen, and the page its own list
    sweep();
    const you = cut(clean(said), 300), short = tap || clean(gist), others = turns.filter(isOpen);
    const t = { n: (turns.at(-1)?.n || 0) + 1, gist, you, ...keyword(tap || gist, short, turns.map(o => o.word)), short, tap, late, state, text, at: now(), since: now() };
    if (state !== 'unclear') for (const o of others) o.crowd = t.crowd = true;
    turns.push(t); set(t, state);
    return t;
  }
  function set(t, state, text) {
    if (!t) return;
    if (t.spoken && state === 'failed' && text && !(t.state === 'failed' && t.text === text)) aloud(t, text);      // who speaks hears why not
    const waited = [t.state, state].includes('wait'); Object.assign(t, { state, since: now(), loose: 0 }); if (text !== undefined) t.text = cut(text, 1500);
    const rests = o => !isOpen(o) && o.state !== 'speaking' && o !== t;
    while (turns.length > TURNS && turns.some(rests)) turns.splice(turns.findIndex(rests), 1);
    if (!t.page) return due();
    queueMicrotask(drawBoard); if (waited) keep();
  }
  const turnOf = prompt => prompt ? every().find(t => t.prompt === prompt) : undefined;
  const checkOf = t => [...checks.values()].find(c => c.turn === t && c.until > now());
  const over = t => set(t, checkOf(t) ? 'ask' : 'done');              // spoken to its end, or broken off
  const busier = () => { for (const t of turns.filter(isOpen)) t.crowd = true; };
  // Which question this answers, in front of the answer: only when the user could take it for another one's
  function about(t) {
    if (!t || !(t.crowd || turns.includes(t) && turns.at(-1) !== t)) return '';
    const twin = turns.some(o => o !== t && o.word.toLowerCase() === t.word.toLowerCase()), first = t.short.replace(/[.?!:]+$/, '').split(' ').slice(0, 6).join(' ').replace(/[,.;:?!]+$/, '');
    return `${toSpeech(t.tap ? `${first}, on ${names(live().sessions).get(t.session) || 'that session'}:` : t.telling && !twin ? `About the ${t.word} question:` : `About your request, ${first}:`, wake)} `;
  }
  // More than six are open: the ones in the middle of the line stay off the screen
  function drawTurns() {
    const list = [...turns]; while (list.length > TURNS) list.splice(Math.max(0, list.findLastIndex((t, i) => t.state === 'wait' && i < list.length - 1)), 1);
    const body = list.map(t => ({ n: t.n, you: t.you, word: t.word, state: t.state, text: isOpen(t) && t.state !== 'ask' ? '' : t.waits ? WAITS : t.state === 'ask' && checkOf(t) && typing() ? whole(checkOf(t)) : t.text, check: t.state === 'ask' && checkOf(t)?.n || null, at: t.at })), text = JSON.stringify(body);
    if (text === lastTurns && (!list.length || now() - turnsAt < 30_000)) return;
    lastTurns = text; turnsAt = now(); showTurns(body);
  }
  function due() { if (!turnsDue) { turnsDue = true; queueMicrotask(() => { turnsDue = false; drawTurns(); }); } }      // several steps at once are one change
  const forget = () => { turns = []; due(); };
  // What nobody reports: an answer that was never spoken, a question that ran out, and what has stood there long enough
  function sweep() {
    const at4 = new Set([...asked.values()].map(a => a.id));
    for (const t of every().filter(t => t.page)) {
      if (t.state === 'ask' && !checkOf(t)) { set(t, 'done'); t.why = 'Its question waited for five minutes, so nothing was done. Type yes, and it stands here again.'; }
      else if (['heard', 'work'].includes(t.state) && t.prompt && !at4.has(t.prompt)) { t.loose ||= now(); if (now() - t.loose > BEGIN_MS) set(t, 'failed', 'It stopped without an answer.'); }
    }
    if (enabled()) wasOn = now(); else if (control || now() - wasOn > CONTROL_MS) { if (turns.length) forget(); return; }
    const at = new Set([...asked.values()].map(a => a.id));
    for (const t of turns) {
      if (t.state === 'ask' && !checkOf(t)) set(t, 'done');
      else if (t.state === 'speaking' && now() - t.since > PIECE_MS) over(t);
      else if (['heard', 'work'].includes(t.state) && t.prompt && !at.has(t.prompt)) { t.loose ||= now(); if (now() - t.loose > BEGIN_MS) set(t, t.text ? 'done' : 'failed'); }
    }
    const left = turns.filter(t => isOpen(t) || t.state === 'speaking' || now() - t.since < GONE_MS);
    if (left.length !== turns.length) { turns = left; due(); }
  }

  // ---- Home Assistant's switches ----
  function onControl(body) {
    if (!(body.ts > lastControl)) return log('control refused: not newer than the last one');      // a replay
    lastControl = body.ts; offset = now() - body.ts; switches(body, 'voice');
  }
  function switches(body, what) {
    const was = control?.enabled;
    control = { enabled: body.enabled === true, mode: ['supervised', 'act'].includes(body.mode) ? body.mode : 'conversation',
      notify: SPEAKS[body.notify] ? body.notify : 'silent', quietFrom: body.quietFrom, quietTo: body.quietTo, everySession: body.everySession === true, heard: now() };
    claude.followAll(control.enabled && control.everySession);
    if (!control.enabled) { forget(); for (const t of typed.values()) if (t.state === 'wait') set(t, 'failed', 'It was switched off meanwhile, so this was not sent.'); held.clear(); asking.clear(); readings.clear(); named = null; if (checks.size) { checks.clear(); show(null, null, null); } }
    if (!control.enabled || control.mode !== 'act') { for (const id of asked.keys()) claude.restrain(id); claude.restrainAnswered?.(); }      // the off switch works during a task
    if (was !== control.enabled) log(`${what} ${control.enabled ? 'on' : 'off'}`);
    keep();
  }
  // Without Home Assistant the terminal holds the mode (scripts/screen --mode), and it is told here as Home Assistant tells its own. So everything that holds for its switches
  // holds for this one: off or stricter counts at once, also in the middle of a task. Looked at again with every tick
  function own() {
    const t = typing(), can = !!t?.on, is = `${can} ${t?.own} ${t?.mode}`, fresh = is !== known4;
    if (t?.own && (fresh || now() - ownAt > 20_000)) { ownAt = now(); connected = true; switches({ enabled: can, mode: t.mode, notify: 'silent' }, 'typing'); }
    if (!fresh) return;
    known4 = is; if (!can || t.own && t.mode !== 'act') claude.restrainTyped?.();
    if (can) return;
    for (const [id, a] of asked) if (onPage(a.origin)) claude.restrain(id);
    for (const [id, line] of held) { const left = line.filter(h => !onPage(h.origin)); for (const h of line) if (onPage(h.origin)) set(h.turn, 'failed', 'Typing was switched off meanwhile, so this was not sent.'); if (left.length) held.set(id, left); else held.delete(id); }
    for (const key of [...checks.keys()]) if (key.startsWith(PAGE)) checks.delete(key);
  }
  function onConnection(up) { connected = up; if (!up) control = null; }

  // ---- Rachel, on the Show ----
  // What the Echo is doing, from Home Assistant. When it is quiet and a session is at work on what the user said, she only looks it
  let ear = 'idle', heardEar = 0, looks = '', hearing = null;            // hearing: the request that is being listened to. since: when it began, as Home Assistant said it
  function onWaits({ reading }) { const r = readings.get(reading); if (r) r.waits = true; if (r?.turn) { r.turn.waits = true; due(); } show(null, WAITS); }
  function onEar(body) { if (body.state === 'waits') { if (enabled() && now() - (body.ts + offset) < REQUEST_MS) onWaits(body); return; } if (body.reading) { if (now() - (body.ts + offset) < REQUEST_MS) onPiece(body); } if (body.ts > heardEar && now() - (body.ts + offset) < REQUEST_MS) { heardEar = body.ts; ear = String(body.state); hears(body.ts); here(body.key); look(); if (!body.reading && ear !== 'responding') for (const t of turns) if (t.state === 'speaking' && t.ear === body.key) over(t); } }
  function hears(since) { hearing = ear === 'listening' ? { since, from: now(), tapped: false } : null; if (hearing && enabled()) media.ready(); else media.rest(); }
  // A tap while somebody is listened to: what plays on this PC stands still, and nothing here ever starts it again. Then the room is quiet, and the
  // request ends by itself. When nothing plays here, or something plays on, the listening ends instead, with what was said so far
  async function hold(age) {
    const h = hearing;
    if (!enabled() || !h || h.tapped || now() - age < h.from) return log('tap refused: nobody is listened to, or there was a tap already');
    h.tapped = true;
    const r = await media.pause().catch(() => null);
    if (r && r.playing > 0 && r.paused === r.playing) return log(`tap: paused ${r.paused}`);
    if (hearing !== h) return;
    log(`tap: the listening ends, ${r ? `paused ${r.paused} of ${r.playing}` : 'nothing here could pause'}`); publish('announce', { kind: 'enough', since: h.since });
  }
  const here = key => { if (/^assist_satellite\./.test(key || '') && key !== place) { place = String(key).slice(0, 120); keep(); } };
  function look() {
    const m = enabled() && { listening: 'listening', processing: 'thinking', responding: 'speaking' }[ear], next = m ? [m, false] : asked.size ? ['thinking', true] : ['resting', false];
    if (next.join() !== looks) { looks = next.join(); mood(...next); }
  }

  // ---- Requests ----
  // Typed on the page in the browser, which browser.mjs lets in with the key only. To exactly this session, as text: no word of it is a command to this program. Every rule of
  // deliver() holds as for a spoken one. What became of it stands on the board, under n, the number the page gave it
  // spoken: the words come from speech to text on that page, so the session is told another thing about them, and why one was not taken is read out
  function onType({ id, n, text, age, spoken, film }) {
    for (const [key, t] of ids) if (now() - t > 6 * REQUEST_MS) ids.delete(key);
    if (typeof id !== 'string' || typeof n !== 'string' || !/^[\w-]{8,64}$/.test(n) || typeof text !== 'string') return log('typed request refused: malformed');
    if (ids.has(n)) return log('typed request refused: repeated');
    if (!typing()?.on) return log('typed request refused: typing is off');
    ids.set(n, now());
    const origin = { key: PAGE + id }, turn = { n, page: true, session: id, state: 'heard', text: '', at: now(), since: now(), ...(spoken === true ? { spoken: true } : {}) };
    const take = () => { const was = typed.get(id); if (was && was !== turn && isOpen(was)) { turn.prior = was; was.prior = null; } typed.set(id, turn); }; listed(turn);
    // One that waits keeps its line on the page: what became of this one is told beside it
    const not = (why, to = 'failed') => { const was = typed.get(id); if (was !== turn && was?.state === 'wait') { was.no = { n, text: why }; set(turn, 'failed', why); return; } take(); set(turn, to, why); };
    looked = now();
    if (!(age >= 0 && age < REQUEST_MS) || now() - age < started) { log('typed request refused: expired'); return not('That request was too old, so nothing was sent.'); }
    text = plain(text); if (!text || text.length > LONGEST) return not(`A request has 1 to ${LONGEST} characters. Nothing was sent.`);
    queue = queue.then(async () => {
      if (!typing()?.on || !enabled()) return not(typing()?.own === false ? 'Voice is off in Home Assistant, so nothing was sent.' : 'Typing is switched off, so nothing was sent.');
      const { fresh, sessions } = live(), s = sessions.find(s => s.id === id);
      if (!fresh || !s) return not(fresh ? 'That session has ended, so nothing was sent.' : 'I found no Claude Code sessions folder on the PC, so nothing was sent.');
      const v = turn.spoken && film !== 'gone' && overVideo(text, checks.get(origin.key)?.until > now());
      if (v) { if (v.code) return not(v.speech); turn.why = v.speech; not('', 'done'); return aloud(turn, v.speech); }
      // A typed yes allows nothing: only the button under the question does. One whose time ran out comes back for it. For spoken words see stays()
      const word = turn.spoken ? '' : text.replace(/[\s.!?]+$/, '');
      if (YES.test(word) && !(checks.get(origin.key)?.until > now())) { const { ask } = await read(s, true); if (ask) asks(origin.key, { ...ask, turn }); }
      if (checks.get(origin.key)?.until > now() && (YES.test(word) || NO.test(word))) { const c = checks.get(origin.key); c.turn = turn; not('', 'ask'); turn.why = 'Click Yes or No for that. A typed one does not count.'; return; }
      if (typed.get(id)?.state === 'wait') return not('One request waits for this session already, so this one was not sent.');
      take();                                                         // whom the user speaks to stays as it is
      const r = await deliver(s, text, { origin, request: null, you: text, turn });
      if (turn.state === 'heard') set(turn, 'heard', r.speech);         // it has not said yet that it has it
    }).catch(err => { log(`typed request failed: ${err.message}`); not('Something went wrong on the PC. Look at the session before you send it again.'); }).then(() => { state(); drawBoard(); });
    return queue;
  }
  // Spoken on the page while no session was open there: the way of a request from an Echo, with the same names, commands and limits. Only a yes is another thing:
  // here it is a click, as for what is typed
  function onTalk({ n, text, age, film }) {
    if (typeof n !== 'string' || !/^[\w-]{8,64}$/.test(n) || typeof text !== 'string' || ids.has(n) || !typing()?.on) return log(`spoken request refused: ${ids.has(n) ? 'repeated' : 'malformed, or typing is off'}`);
    ids.set(n, now());
    const turn = { n, page: true, talk: true, spoken: true, session: null, state: 'heard', text: '', at: now(), since: now() }, not = why => set(turn, 'failed', why); listed(turn);
    if (!(age >= 0 && age < REQUEST_MS) || now() - age < started) { log('spoken request refused: expired'); return not('That request was too old, so nothing was sent.'); }
    text = plain(text); if (!text || text.length > 1000) return not('Please give me one short request. Nothing was sent.');
    queue = queue.then(async () => {
      if (!typing()?.on || !enabled()) return not(typing()?.own === false ? 'Voice is off in Home Assistant, so nothing was sent.' : 'Talking is switched off, so nothing was sent.');
      const words = parse(text).text || '', open = pageAsks();
      const v = film !== 'gone' && overVideo(text, !!open); if (v) { set(turn, v.code ? 'failed' : 'done', v.speech); if (!v.code) aloud(turn, v.speech); return; }
      if (open && (YES.test(words) || NO.test(words))) return void lays(open.session, turn);      // it is for the question, whichever session is chosen
      const r = await handle(text, { origin: { key: TALK }, request: null, you: text, turn });
      // It is the answer itself, or a word that it is on its way to a session, whose answer comes later
      if (!r.pending && turn.state !== 'failed') { if (turn.state !== 'ask') set(turn, 'done', r.speech); aloud(turn, r.speech); }
    }).catch(err => { log(`spoken request failed: ${err.message}`); not('Something went wrong on the PC. Look at your sessions before you say it again.'); }).then(() => { state(); drawBoard(); });
    return queue;
  }
  // The question for a click that came up last on the page, and a word that says no and is for nothing else: then the user hears that the question waits, and not "Okay" as if it were gone
  const pageAsks = () => [...checks].findLast(([key, c]) => key.startsWith(PAGE) && c.until > now())?.[1], okay = turn => { const c = turn?.talk && pageAsks(); return c ? lays(c.session, turn) : say('Okay.'); };
  function onRequest(body) {
    const age = now() - (body.ts + offset);
    for (const [id, t] of ids) if (now() - t > 6 * REQUEST_MS) ids.delete(id);
    if (typeof body.id !== 'string' || !/^[\w-]{8,64}$/.test(body.id)) return log('request refused: malformed');
    if (ids.has(body.id)) return log('request refused: repeated');
    ids.set(body.id, now());
    const reply = ({ page, shown, ...r }, n) => {
      publish('reply', { id: body.id, ...r });
      if (!page && typeof body.select !== 'string' && !String(body.origin?.key).startsWith('app:')) show(typeof body.text === 'string' ? body.text.trim().slice(0, 300) : '', shown || r.speech, undefined, undefined, n);     // a phone has its own screen; and a page the user asked for is the answer
    };
    if (!enabled()) return reply(say('Talk It Done is switched off.', { code: 'off' }));
    if (!(age <= REQUEST_MS && age > -REQUEST_MS) || body.ts + offset < started) { log('request refused: expired'); return reply(say('That request was too old, so nothing was sent.', { code: 'expired' })); }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const origin = { key: String(body.origin?.key || 'unknown').slice(0, 120) };
    here(origin.key);
    // Heard, but only after the Echo had stopped waiting: the user may have said it again by now, so it is not sent
    const gone = body.lost === true && takenBack(text)?.rest;
    if (gone) { log('request dropped: taken back'); keepLate(gone, origin, `${DROPPED} Nothing was sent.`); return state(); }      // the user did not want it anyway
    if (body.lost === true) { log('request lost: heard too late'); note(text, 'Not sent: heard too late.'); const n = keepLate(text, origin)?.n; return announce('error', { origin, n, aloud: true, you: text.slice(0, 300), speech: 'This one reached me too late, so I did not send it. Please say it again.' }); }
    const pick = typeof body.select === 'string' ? body.select : null;
    if (!pick && (!text || text.length > 1000)) return reply(say('Please give me one short request.', { code: 'length' }));
    const v = pick || origin.key.startsWith('app:') ? null : overVideo(text, checks.get(origin.key)?.until > now());
    if (v) return v.code ? reply(v) : publish('reply', { id: body.id, ...v });
    queue = queue.then(async () => {
      let r; const before = turns.at(-1)?.n || 0, asks4 = checks.get(origin.key)?.turn;
      try { r = !enabled() ? say('Talk It Done is switched off.', { code: 'off' }) : pick ? pickOne(pick, origin?.key) : await handle(text, { origin, request: body.id, you: text }); }
      catch (err) { log(`request failed: ${err.message}`); r = say('Something went wrong on the PC. Check there before you try again.', { code: 'error' }); }
      if (!pick) note(text, r.speech);
      reply(r, turns.at(-1)?.n > before ? turns.at(-1).n : checks.has(origin.key) ? undefined : asks4?.n); state();      // which of the user's requests this is about: a new one, or the question the user answered
    });
    return queue;
  }

  // A video is open: what steers it steers it, and while it plays nothing else that is heard may become a request, because the Show, and the microphone of the page, hear the video too.
  // asks4: a question waits there. -> what to say, or null
  function overVideo(text, asks4) {
    const film = video.state(); if (film === 'gone') return null;
    const to = asks4 && !/video/i.test(text) && steers(text)?.what === 'stop' ? null : steers(text);      // "cancel" is for the question first
    if (to) { video.steer(to.what, to.seconds); return say(to.what === 'stop' ? 'Stopped the video.' : 'Okay.'); }
    return film === 'on' ? say('That may have been the video, so nothing was sent. Say, pause the video, and then ask me.', { code: 'video' }) : null;
  }

  // Only what would have gone to a session can still be sent. A yes, a no or a command belonged to that moment
  function keepLate(text, origin, why = '') {
    if (!text || text.length > 1000 || YES.test(parse(text).text || '') || NO.test(parse(text).text || '') || stray(text)) return;
    const { sessions } = live(), to = meant(parse(text), sessions, names(sessions));
    if (to) return begin(text, 'late', { origin, text: why, late: { text: to.text, named: !!(to.id || to.options), id: to.id || (to.options ? null : current(sessions)?.id) } }, to.text);
  }
  // The request in a sentence, and the session it names: { text, id?, options? }, or null when it is not one for Claude
  function meant(c, sessions, all) {
    if (c.kind === 'prompt') return { text: c.text };
    if (c.kind === 'ask') return addressed(c, sessions, all);
    if (!['select', 'resume', 'status'].includes(c.kind) || c.sure || !c.name) return null;
    const m = match(c.name, all), old = c.kind === 'resume' && !m.id ? match(c.name, names(claude.past(new Set(all.keys())))) : {};
    return m.id || m.options || old.id || old.options ? null : { text: c.text };
  }
  function addressed(c, sessions, all) {
    let lead = leadingName(c.rest, all);
    if (!lead) {                                     // "tell the garden planet session to ...": named as a session, and heard almost right
      const [, name, rest] = /^((?:\S+ ){0,5}\S+?) sessions?,? (.+)$/i.exec(c.rest) || [], m = name ? match(name, all) : {};
      if (!m.id && !m.options) return { text: c.text };
      lead = { ...m, rest };
    }
    const text = lead.rest.replace(/^(?:to|that)\s+/i, '');
    if (lead.id) return { id: lead.id, text };
    const able = sessions.filter(s => lead.options.includes(s.id) && claude.guarded(s)).map(s => s.id);      // the others take no prompt
    return able.length === 1 ? { id: able[0], text } : { options: able.length ? able : lead.options, text };
  }
  // Half a sentence, or somebody else's: one word that answers nothing
  const stray = words => { const lone = /^\W*([\p{L}\p{N}']+)\W*$/u.exec(words)?.[1]; return lone && !ANSWERS.test(lone) ? lone : ''; };

  function pickOne(id, key) {
    const { sessions } = live(), s = sessions.find(x => x.id === id);
    if (!s) return say('That session has ended.');
    choose(id, key);
    return say(`Switched to ${names(sessions).get(id)}.`);
  }
  const askWhich = (ctx, options, then, lead, all) => {
    if (!options.length) { asking.delete(ctx.origin.key); return say(`${/[.?!]$/.test(lead) ? '' : `${lead.replace(/\. [^.]*$/, '.')} `}No sessions are running.`); }
    asking.set(ctx.origin.key, { options, then: { n: ctx.turn?.n, ...then }, until: now() + ASKING_MS });
    return say(`${lead} ${cap(spokenList(options.map(id => all.get(id)), 'or'))}?`, { listen: true });
  };

  // Nor does it while a question with choices waits there: the words go into the field of that question. So nothing spoken on the page ever answers one, in no mode
  function laysChoice(id, turn) {
    onto(id, turn); turn.back = turn.from || turn.n; turn.choice = true;
    const why = `${cap(names(live().sessions).get(id) || 'that session')}: a question waits. Click a choice, or read your words below it and press Enter.`; set(turn, 'failed', why); return say(why, { pending: true });
  }
  // While a question of a session waits for its Yes or No, nothing that is spoken on the page goes to that session, whatever the words are: there are more ways to say yes than a list can
  // hold, and whatever goes in takes the question away. One whose time ran out comes back for it, unless it was answered. -> what to say, or null when the words may go
  async function stays(s, turn) {
    if (quiz?.open(s.id)) return laysChoice(s.id, turn);
    for (let i = 0; i < 40 && finishing.get(s.id) && !asked.has(s.id); i++) await wait(250);      // its answer is just coming in, and may be a question
    if (!waitsFor(s.id) && claude.guarded(s)) { const { ask } = await read(s, true); if (ask && settled.get(s.id) !== ask.page && !waitsFor(s.id)) asks(PAGE + s.id, ask); }
    return waitsFor(s.id) ? lays(s.id, turn) : null;
  }
  // It is the last request of that session now, unless one waits there
  function onto(id, turn) { const last = typed.get(id); if (last !== turn && last?.state !== 'wait') { if (last && isOpen(last)) { turn.prior = last; last.prior = null; } typed.set(id, turn); } turn.session = id; }
  // The question stays, and the page puts the words into the field of that session: it has them, here they are only named by the number they came with
  function lays(id, turn) {
    const c = waitsFor(id), was = c.turn, why = `${cap(names(live().sessions).get(id) || 'that session')}: a question waits. Click Yes or No, or read your words in the field and press Enter.`;
    onto(id, turn); turn.back = turn.from || turn.n;
    if (checks.get(PAGE + id) !== c) set(turn, 'failed', why);       // asked on an Echo, and answered there or on the page above
    else { c.turn = turn; turn.why = why; if (was && was !== turn) set(was, 'done'); set(turn, 'ask', ''); aloud(turn, why); }
    return say(why, { pending: true });
  }

  // A request that was spoken goes on its way: to the session from an Echo, or from the page in the browser
  async function to(s, words, ctx) {
    if (!ctx.turn?.talk) return deliver(s, words, ctx);
    if (typed.get(s.id)?.state === 'wait') { const speech = `One request waits for ${names(live().sessions).get(s.id)} already, so this one was not sent.`; set(ctx.turn, 'failed', speech); return say(speech); }
    const { turn } = ctx, was = typed.get(s.id); if (was && was !== turn && isOpen(was)) { turn.prior = was; was.prior = null; } typed.set(s.id, turn);
    const r = await deliver(s, words, { origin: { key: PAGE + s.id }, request: null, you: words, turn });
    if (turn.state === 'heard') set(turn, 'heard', r.speech);
    return r;
  }

  // "Never mind": what the user said before it goes nowhere, but stays on the Show for a while, with a button that sends it after all.
  // On its own it is about the request before it, while that waits or is at work. null: the session has to hear it
  async function dropped({ rest, last, firm }, { origin, turn }, sessions, all) {
    const open = asking.get(origin.key), check = checks.get(origin.key), t = turn ? pages.findLast(o => o.talk && o !== turn && o.session) : turns.at(-1), near = t && (last || now() - t.at < TAKEN_MS), nothing = `${DROPPED} Nothing was sent.`;
    asking.delete(origin.key); log('request dropped: taken back');
    if (check?.until > now()) refuse(check.session);
    if (rest) { keepLate(rest, origin, nothing); return say(DROPPED); }
    if (open?.until > now()) { if (open.then.kind === 'prompt') begin(open.then.you, 'late', { origin, text: nothing, late: { text: open.then.text, named: false, id: null } }, open.then.text); return say(DROPPED); }
    if (check?.until > now()) return say('Okay, that was not done.');
    const name = all.get(t?.session), s = sessions.find(x => x.id === t?.session), again = text => { if (turn) return set(t, 'no'); t.late = { text: t.gist, named: true, id: t.session }; set(t, 'late', text); };
    if (near && t.state === 'wait') {
      const line = (held.get(t.session) || []).filter(h => h.turn !== t);
      if (line.length) held.set(t.session, line); else held.delete(t.session);
      again(nothing); return say(DROPPED);
    }
    if (['heard', 'work'].includes(t?.state) && s && asked.get(s.id)?.id === t.prompt) {
      if (!near) return say(`Okay. ${cap(name)} is still working on your last request. Say stop, if you want it stopped.`);
      if (claude.status(s) !== 'busy') return say(`That was already sent to ${name}, and I can't take it back from here.`);
      const r = await halt(s);
      if (claude.status(s) === 'busy' || asked.has(s.id)) return r;
      again(`Stopped ${name}, as you said.`);
      await to(s, TOOK_BACK, { origin, turn, request: null, you: 'What was already done?', tap: 'What was done?' });
      return say(`Okay, I stopped ${name}.${asked.has(s.id) ? ' It will say what was already done.' : ''}`, { pending: true });
    }
    return t?.state !== 'late' && (last || firm && near) ? null : okay(turn);
  }

  async function handle(text, ctx) {
    const { fresh, sessions } = live(), all = names(sessions), key = ctx.origin.key;
    const back = takenBack(text), gone = back && await dropped(back, ctx, sessions, all);
    if (gone) return gone;
    const open = asking.get(key); asking.delete(key);
    if (open && open.until > now()) {
      if (/^\W*(never ?mind|cancel|forget it|nothing|none|no|stop)\W*$/i.test(text)) return say('Okay.');
      const choices = open.then.kind === 'resume' ? names(open.then.past) : all;
      const m = match(text.replace(/^(?:switch to|use|select|ask|tell)\s+/i, ''), new Map(open.options.filter(id => choices.has(id)).map(id => [id, choices.get(id)])));
      if (m.id) return act(open.then, m.id);
      if (m.options) return askWhich(ctx, m.options, open.then, 'Which one?', choices);
      if (parse(text).kind === 'prompt') { const speech = 'I did not catch which session, so nothing was sent.'; if (open.then.kind === 'prompt') begin(open.then.you, 'unclear', { ...ctx, text: speech }, open.then.text); return say(speech); }
    }
    if (!fresh) return say('I found no Claude Code sessions folder on the PC, so nothing was sent.', { code: 'stale' });

    const c = parse(text), check = checks.get(key), yes = c.kind === 'prompt' && YES.test(c.text), last = named?.until > now() ? named : null;
    if (!yes) named = null; else if (last && !(check?.until > now() && check.session === last.session && sessions.find(s => s.id === last.session)?.reg?.status !== 'waiting')) return askAgain(last);
    if (check && check.until > now()) {
      const s = sessions.find(x => x.id === check.session), who = cap(all.get(check.session) || 'that session');
      if (c.kind === 'nothing' || NO.test(c.text || '') || /^\W*(?:stop|cancel)(?:\W+computer)?\W*$/i.test(text)) { refuse(check.session); return say('Okay, that was not done.'); }
      if (yes) {
        if (s && check.again) { check.again = false; named = null; return say(`${who} asked: ${check.ask} If you mean that, wake me and say yes once more.`, { asks: true }); }
        return agree(key, s, ctx);
      }
    }
    const chosen4 = quiz && await quiz.said(text, c, { key, check: check?.until > now(), sessions, all, current: current(sessions), since: spokeAt(key, current(sessions)), lay: ctx.turn?.talk ? s => laysChoice(s.id, ctx.turn) : null }); if (chosen4) return chosen4;
    const byName = (name, then) => {
      const m = match(name, all);
      return m.id ? act(then, m.id) : m.options ? askWhich(ctx, m.options, then, 'Which one?', all) : null;
    };
    switch (c.kind) {
      case 'nothing': return okay(ctx.turn);
      case 'list': busier(); return say(list(sessions, all));
      case 'missed': {
        busier(); const sum = await missed(), { speech, asks: sums } = tellMissed(sum); calls.told(sum.n); summed(sums);
        if (speech.length <= PIECE || key.startsWith('app:') || onPage(ctx.origin)) return say(speech);
        announce('finished', { origin: ctx.origin, aloud: true, speech, sums });
        return say('Here is what you missed.', { silent: true, page: true });
      }
      case 'video': {
        const v = video.start(c);
        return say(v ? c.day || c.part ? `Here is ${v}.` : 'Here is the latest video.' : c.day || c.part ? 'I have no such video.' : 'There is no video yet.');
      }
      case 'page': return video.open(c.page) ? say({ sessions: 'Here are your sessions.', today: "Here are today's videos.", past: 'Here are the videos of the days before.' }[c.page], { page: true }) : say('There is no screen to show that on.');
      case 'select': {
        const r = byName(c.name, { kind: 'select' });
        if (r) return r;
        if (c.sure) return askWhich(ctx, [...all.keys()], { kind: 'select' }, `I have no session called ${toSpeech(c.name, wake).replace(/\.$/, '')}. Did you mean`, all);
        return prompt(c.text);
      }
      case 'resume': {
        const running = match(c.name, all);
        if (running.id) { choose(running.id, key); return say(`${cap(all.get(running.id))} is already open. Switched to it.`); }
        const past = claude.past(new Set(all.keys())), old = names(past), m = match(c.name, old);
        if (m.id) return act({ kind: 'resume', past }, m.id);
        if (m.options) return askWhich(ctx, m.options.slice(0, 4), { kind: 'resume', past }, 'Which one?', old);
        return c.sure ? say('I found no past session with that name.') : prompt(c.text);
      }
      case 'status': {
        busier();
        if (!c.name) return withCurrent(s => say(describe(s, all.get(s.id))));
        return byName(c.name, { kind: 'status' }) || prompt(c.text);
      }
      case 'read': case 'full': return withCurrent(async s => {
        const r = await read(s, onPage(ctx.origin));
        if (!r.speech && !r.ask) return say(`${cap(all.get(s.id))} has not said anything yet.`);
        return readOut(s, r);
      });
      case 'stop': return withCurrent(s => halt(s));
      case 'ask': {
        const to = addressed(c, sessions, all), then = { kind: 'prompt', text: to.text, you: ctx.you };
        return to.id ? act(then, to.id) : to.options ? askWhich(ctx, to.options, then, 'Which one?', all) : prompt(c.text);
      }
      default: return prompt(c.text);
    }

    // The first yes after a summary, and the second one
    async function askAgain(n) {
      const s = sessions.find(x => x.id === n.session), who = cap(all.get(n.session) || '');
      if (!s) return say('That session has ended, so nothing was sent.');
      if (!claude.guarded(s) || claude.status(s) === 'waiting') return to(s, c.text, ctx);      // which says that only its terminal can
      const r = await read(s, onPage(ctx.origin)); if (r.ask) return readOut(s, { ...r, speech: `${who} asked:` });
      const { text: ask, asks } = gist(await claude.lastAnswer(s), wake);
      if (!asks || asked.has(s.id) || !ready(claude.status(s))) return say(`${who} has gone on since it asked that, so your yes was not sent.`);
      if (n.said !== ask) { n.said = ask; return say(`${who} asked: ${ask} If you mean that, ${onPage(ctx.origin) ? '' : 'wake me and '}say yes once more.`, { asks: true }); }
      named = null; choose(s.id, key); return to(s, c.text, ctx);
    }
    function readOut(s, r) {
      if ((onPage(ctx.origin) || key.startsWith('app:')) && (r.ask || r.speech.includes('?'))) quiz?.doubts();
      if (onPage(ctx.origin)) { if (r.ask) { ctx.turn.session = s.id; asks(PAGE + s.id, { ...r.ask, turn: ctx.turn }); } return say([r.speech, r.ask && heardWhole(r.ask)].filter(Boolean).join(' ')); }
      if (key.startsWith('app:')) {        // all of it goes there at once. What was asked before it has to be said again, as after announce()
        if (r.ask) asks(key, r.ask); else if (checks.has(key)) checks.get(key).again = true;
        return say([r.speech, r.ask && `${r.ask.text} Wake me, then say yes or no.`].filter(Boolean).join(' '));
      }
      announce('finished', { origin: ctx.origin, aloud: true, ...r });
      return say(`Reading out what ${all.get(s.id)} said.`, { silent: true, page: true });
    }
    function prompt(words) {
      const lone = stray(words);                       // not worth a turn, unless Claude asked
      return withCurrent(async s => {
        // A yes, and a question that waits for one, but not from here: too late, or the service was started anew. As a prompt it would allow nothing. The user hears the question again
        const r = YES.test(words) && await read(s, onPage(ctx.origin));
        if (r?.ask) return readOut(s, { ...r, speech: '' });
        if (!lone || questions.get(s.id) > now() - ASKED_MS) return to(s, words, ctx);
        const speech = `I only heard the word ${toSpeech(lone, wake).replace(/\.$/, '')}, so nothing was sent.`;
        scene('huh'); begin(ctx.you, 'unclear', { ...ctx, text: speech }); return say(speech);
      }, { kind: 'prompt', text: words, you: ctx.you });
    }
    // Runs fn on the current session, or asks which one. It never picks one of several by itself.
    function withCurrent(fn, then) {
      const s = current(sessions) || (!selected && sessions.length === 1 ? sessions[0] : null);
      if (s) { choose(s.id, key); return fn(s); }
      const lead = selected ? 'The session you were using has ended. Which one now?' : 'Which session?';
      return askWhich(ctx, [...all.keys()], then || { kind: 'select' }, lead, all);
    }
    function act(then, id) {
      if (then.kind === 'resume') return reopen(then.past.find(p => p.id === id), names(then.past).get(id), ctx);
      const s = sessions.find(x => x.id === id);
      if (!s) return say('That session has ended, so nothing was sent.');
      if (then.kind === 'status') return say(describe(s, all.get(id)));
      choose(id, key); if (ctx.turn) ctx.turn.from = then.n;           // the words were spoken before "which one?"
      return then.kind === 'prompt' ? to(s, then.text, { ...ctx, you: then.you, named: true }) : say(`Switched to ${all.get(id)}.${claude.guarded(s) ? '' : ' Status only: its voice guard is not running.'}`);
    }
  }

  // ---- What can be done with a session, by voice or with a finger ----
  async function agree(key, s, ctx) {
    const c = checks.get(key), { sure, turn } = c;
    if (!s) { checks.delete(key); const speech = 'That session has ended, so nothing was done.'; set(turn, 'failed', speech); return say(speech); }
    // Somebody may have gone on in its terminal, and the end of that turn is not here yet. Then "what you just asked me" would be another question
    const last = await claude.lastAnswer(s), is = question(last);
    if (checks.get(key) !== c) return say('That question is no longer open, so nothing was done.');
    if (last && is !== c.page && (is || !c.early)) { checks.delete(key); set(turn, 'done'); return say('It has gone on since it asked that, so your yes was not sent.'); }
    if (!onPage({ key })) scene('go');
    return deliver(s, 'Yes, go ahead with exactly what you just asked me.', { ...ctx, turn }, sure);
  }
  const closed = session => (calls.settle(session), [...checks]).filter(([key, c]) => c.session === session && settled.set(session, c.page) && checks.delete(key)).length;      // its question, on every Echo that was asked
  const refuse = session => { const asked2 = every().filter(t => checkOf(t)?.session === session); closed(session); for (const t of asked2) set(t, 'no'); scene('phew'); };
  // The user does not want them any more. n: only that one, which was typed on the page. -> how many
  function drop(id, n) {
    const line = held.get(id) || [], gone = line.filter(h => !n || onPage(h.origin) && h.turn.n === n), left = line.filter(h => !gone.includes(h));
    if (left.length) held.set(id, left); else held.delete(id);
    for (const h of gone) set(h.turn, 'no'); return gone.length;
  }
  function halt(s) {
    const name = names(live().sessions).get(s.id);
    if (!claude.guarded(s)) return say(`I can only give you the status of ${name}.`);
    drop(s.id);
    if (s.reg?.status !== 'busy') return say(`${cap(name)} is not working on anything.`);
    return claude.stop(s).then(async r => {
      if (r === 'not-tmux') return say(`I can't stop ${name} from here. Its terminal has to be stopped at the PC.`);
      if (r !== 'delivered') return say(`I could not stop ${name}. Check the PC.`);
      for (let i = 0; i < 8 && claude.status(s) === 'busy'; i++) await wait(400);
      if (claude.status(s) === 'busy') return say(`I asked ${name} to stop, but it is still working.`);
      set(turnOf(asked.get(s.id)?.id), 'no'); answered(s.id); scene('stop');
      return say(`Stopped ${name}.`);
    });
  }
  // All it said last, and the question that still waits for the user's yes
  async function read(s, page = false) {
    const name = cap(names(live().sessions).get(s.id)), last = await claude.lastAnswer(s), a = await answer(last, wake), q = question(last);
    const sure = enabled() && control.mode === 'act' && !asked.has(s.id) && ready(claude.status(s)) ? allows(a, last, page) : [];
    if (!a.full && !sure.length) return { speech: '' };
    return { speech: `${s.reg?.status === 'busy' ? `${name} is still working. So far: ` : ''}${sure.length ? a.body : a.full}`, ...(sure.length ? { turn: turns.findLast(t => t.session === s.id && t.asks), ask: { session: s.id, sure, text: a.ask, shown: a.ask, page: q } } : {}) };
  }
  // A question that waits for the user's yes. The hook must follow the session, or a later turn there could not end it. Its id goes to the Show, so that a tap can only answer the one the user had in front of the user
  // text: as it is spoken. page: as the session wrote it, for the eye. early: another answer came after it before that turn was over
  function asks(key, { session, sure, text, page, early, turn }) { claude.follow(session); settled.delete(session); if (!key?.startsWith(PAGE)) named = null; const n = randomBytes(4).toString('hex'), was = checks.get(key)?.turn; checks.set(key, { n, session, sure, turn, ask: text, page, early, until: now() + CHECK_MS }); if (was?.page && was !== turn && isOpen(was)) set(was, 'done'); if (turn) set(turn, 'ask'); return n; }

  // What a yes to the end of this answer allows, only when there is a question that the user can hear, or read on the page
  const allows = (a, text, page) => page ? question(text) ? needs(text) : [] : a.sure;
  // What the voice leaves out, as code, a path or a table, is said to be missing
  const heardWhole = c => { const all = whole(c), said = toSpeech(all, wake); return `${said} ${bare(said) === bare(all) ? '' : `${PART} `}${CLICK}`; };
  const whole = ({ sure, page }) => `${wantsTo(sure)}\n${page}`;           // all of it, for a page in the browser

  function describe(s, name) {
    const st = s.reg?.status, last = parts(toSpeech(s.doing || '', wake), 160)[0];
    const doing = st === 'waiting' ? 'is waiting for you at the PC' : st === 'busy' ? `is ${DOING[s.tool] || 'working'}` : st === 'shell' ? 'is idle, with a job still running in the background' : 'is idle';
    return `${cap(name)} ${doing}.${last ? ` The last thing you asked it: ${last}` : ''}`;
  }
  function list(sessions, all) {
    if (!sessions.length) return 'No sessions are running.';
    const word = s => ({ waiting: 'waiting for you at the PC', busy: 'working', shell: 'idle with a background job' })[s.reg?.status] || (s.state === 'finished' ? 'finished' : 'idle');
    return `${sessions.length === 1 ? 'One session' : `${sessions.length} sessions`}. ${sessions.map(s => `${cap(all.get(s.id))} is ${word(s)}.`).join(' ')}${sessions.length > 1 && current(sessions) ? ` You are on ${all.get(current(sessions).id)}.` : ''}`;
  }

  // ---- The Show: the sessions there, and the user's finger ----
  // A tap goes the way of a spoken request, so voice must be on and every rule for a prompt holds. What the Show sends is not
  // trusted: only these words, only a session that is there, and a yes only to the very question the user had in front of the user
  function onTap({ do: what, id, n, age }) {
    if (!(age >= 0 && age < REQUEST_MS)) return log('tap refused: old');
    if (what === 'hush') return publish('announce', { kind: 'hush' });      // the user's finger took the words away: the voice stops too
    if (what === 'pause') return hold(age);
    if (what === 'shown') return typing() ? calls.told(n) : undefined;      // that card stood on the page
    if (what === 'missed') return typing() ? missed().then(({ rows }) => { summed(lastAsks(rows)); drawBoard(); }).catch(err => log(`what was missed could not be read: ${err.code || err.name}`)) : undefined;
    if (what === 'look' || what === 'closed') {
      looked = now();
      if (what === 'closed') { const past = claude.past(new Set(live().sessions.map(s => s.id))).slice(0, 24); ended = { past, names: names(past) }; endedAt = now(); }
      drawBoard(); return readUp();
    }
    if (typing()?.own && !['yes', 'no', 'drop'].includes(what)) return log('tap refused: without Home Assistant the page has no such button');
    const tap = `${what} ${id} ${n}`;
    if (tap === lastTap && now() - tapAt < 1500) return;              // a finger that trembled
    lastTap = tap; tapAt = looked = now();
    queue = queue.then(async () => {
      let r;
      try { r = !enabled() ? say('Voice is off, so nothing was done.') : await tapped(what, id, n); }
      catch (err) { log(`tap failed: ${err.message}`); r = say('Something went wrong on the PC. Look there before you try again.'); }
      flash = { n: now(), text: r.speech }; note(null, r.speech); state(); drawBoard();
    });
    return queue;
  }
  async function tapped(what, id, n) {
    const { fresh, sessions } = live(), origin = { key: config.show || place || 'show' }, ctx = { origin, request: null };
    if (!fresh) { const speech = 'I found no Claude Code sessions folder on the PC, so nothing was done.'; if (what === 'resend') show(null, speech, undefined, undefined, n); return say(speech); }
    if (what === 'yes' || what === 'no') {
      const [key, c] = [...checks].find(([, c]) => c.n === n && c.until > now() && (!id || c.session === id)) || [];
      if (!c) return say('That question is no longer open, so nothing was done.');
      if (what === 'no') refuse(c.session);
      const r = what === 'no' ? say('Okay, that was not done.') : await agree(key, sessions.find(s => s.id === c.session), { ...ctx, origin: { key } });
      if (c.turn?.page && what === 'yes' && !r.pending) c.turn.why = r.speech;
      show(null, id ? null : r.speech, null);                          // the question goes; asked over everything else, answered there too
      return r;
    }
    if (what === 'open' && sessions.some(s => s.id === id)) { choose(id, origin.key); return say(`${cap(names(sessions).get(id))} is already open. What you say next goes there.`); }
    if (what === 'open') { const p = ended?.past.find(p => p.id === id); return p ? reopen(p, ended.names.get(id), ctx) : say('That one is not on the list any more, so nothing was done.'); }
    if (what === 'resend') return resend(n, sessions, ctx);
    const s = sessions.find(s => s.id === id), name = names(sessions).get(id);
    if (!s) return say('That session has ended, so nothing was done.');
    if (!can(s).includes(what)) return say(`${cap(name)} has moved on, so nothing was done.`);
    if (TAPS[what]) { choose(id, origin.key); return deliver(s, TAPS[what], { ...ctx, you: TAPPED[what], tap: TAPPED[what] }); }
    switch (what) {
      case 'choose': choose(id, origin.key); return say(`What you say next goes to ${name}.`);
      case 'stop': return halt(s);
      case 'drop': { const count = drop(id, typeof n === 'string' ? n : ''); return say(count ? `Dropped your ${count > 1 ? `${count} requests` : 'request'} to ${name}.` : 'That one waits no more, so nothing was dropped.'); }
      case 'tell': {
        if (tells(id)) { follows.delete(id); claude.unfollow(id); } else { follows.set(id, origin); claude.follow(id); }
        keep(); return say(tells(id) ? `I'll tell you when ${name} is done or needs you.${speaks('finished') ? '' : ' Announcements are off now, so you will not hear it.'}` : `I'll keep quiet about ${name}.`);
      }
      case 'read': {
        choose(id, origin.key);
        const r = await read(s);
        if (!enabled()) return say('Voice is off, so nothing was read out.');
        announce('finished', { origin, aloud: true, ...r, speech: r.speech || (r.ask ? '' : `${cap(name)} has not said anything yet.`) });
        return say(`Reading out what ${name} said.`);
      }
    }
  }
  // The user's words that came too late, after all: to the session they were for, and once
  function resend(n, sessions, ctx) {
    sweep();
    const t = Number.isInteger(n) && turns.find(t => t.n === n && t.state === 'late');
    if (!t) return say('That request is not there any more, so nothing was sent.');
    const { id, named, text } = t.late, s = sessions.find(s => s.id === id) || (named ? null : usualOne(sessions) || current(sessions));      // one the user named is not replaced by another
    if (!s) { const speech = id ? 'That session has ended, so nothing was sent.' : 'I do not know which session that was for, so nothing was sent.'; set(t, 'failed', speech); return say(speech); }
    // Words from before a question are no answer to it, also when they would fit. They can still be sent after it
    if (quiz?.open(s.id)) return say(`${cap(names(sessions).get(s.id))} asks something now and waits for an answer, so nothing was sent.`);
    for (const o of turns) if (o !== t && isOpen(o)) o.crowd = t.crowd = true;
    choose(s.id, ctx.origin.key); return deliver(s, text, { ...ctx, turn: t });
  }
  // Who hears what a session does by itself. One request typed there does not take it from the user who hears of every session
  const listener = id => { const o = follows.get(id); return onPage(o) && control?.everySession ? null : o; };
  const tells = id => follows.has(id) && !onPage(follows.get(id));      // an answer to the page is not told aloud
  // yes: only where the whole question fits beside the button. A longer one is read out, and then stands there in full
  const fits = c => { const t = typing() ? whole(c) : c.ask; return t.length + 40 * (t.split('\n').length - 1) <= 220; };
  const waitsFor = id => [checks.get(PAGE + id), ...checks.values()].find(c => c?.session === id && c.until > now());
  function can(s) {
    if (!claude.guarded(s)) return ['read'];
    const st = s.reg?.status, free = ready(st) && !asked.has(s.id) && !held.has(s.id);
    return ['choose', 'read', ...(free ? Object.keys(TAPS) : []), 'stop', 'drop', 'tell', 'yes', 'no'].filter(a => ({ choose: selected !== s.id, stop: st === 'busy', drop: held.has(s.id),
      tell: !control?.everySession && !asked.has(s.id) && !held.has(s.id) && !waitsFor(s.id), yes: !!waitsFor(s.id) && fits(waitsFor(s.id)), no: !!waitsFor(s.id) })[a] ?? true);      // the hook must follow a session that answers the user
  }
  const cut = (t, most) => t.length > most ? `${t.slice(0, most - 1).trimEnd()}\u2026` : t;
  const onBoard = name => cap(name).replace(/ from (\w{3})\w* (\d+)\b/, ', $2 $1');           // "Nightly build, 29 Dec": the day must be readable
  // For the page that is typed on: why this session takes nothing now, or '', and what became of the last typed request, without its words
  const untaken = s => !claude.guarded(s) ? 'Only its state is shown, because its guard has not checked in. Type something in its terminal once, or restart it.' : s.reg?.status === 'waiting' ? 'It waits for you in its terminal. Until you answer there it takes nothing.' : '';
  const news = t => t ? { n: t.n, state: t.state, text: ['ask', 'done'].includes(t.state) ? t.why || '' : t.text, no: t.no, back: t.back, before: t.prior?.state === 'failed' ? t.prior.text : undefined } : null;
  // One request of the page, without its words: what stands there about it, and what is to be read out. said counts up with each new thing to read
  const ofPage = t => { const name = cap(names(live().sessions).get(t.session) || 'the session'), c = checkOf(t);
    const q = ['heard', 'work'].includes(t.state) && t.quest && quiz?.open(t.session)?.n === t.quest;
    return { n: t.n, session: t.session, state: t.state, text: q ? `${name} asks something. ${BELOW}` : { heard: t.text, work: `${name} works on it.`, wait: `${name} is busy. Your request goes in when it is free.`, ask: [c && whole(c), t.why].filter(Boolean).join('\n'), done: t.why || t.text, no: 'Okay, that was not done.' }[t.state] ?? t.text, say: t.say || [], said: t.said || 0, back: t.back, ...(t.choice || q ? { choice: true } : {}) }; };
  // Its session stops with a question with choices in the middle of a request of the page: told once, and its page opens
  function stops() {
    for (const t of pages) {
      const q = ['heard', 'work'].includes(t.state) && t.session && quiz?.open(t.session), s = q && t.quest !== q.n && live().sessions.find(s => s.id === t.session); if (!s) continue;
      t.quest = q.n; aloud(t, quiz.words(s, names(live().sessions).get(s.id), true)); const a = asked.get(s.id); if (a?.typed === t.n) { a.said = t.said; keep(); }
    }
  }
  function drawBoard() {
    const ty = typing(), { sessions } = live(), all = names(sessions), looks = now() - looked < LOOKS_MS, clean = t => ty ? plain(t) : toSpeech(t, wake), on = current(sessions)?.id;
    const body = { voice: enabled() && !ty?.own, ...(ty ? { typing: { on: !!ty.on && enabled(), mode: control?.mode || 'conversation', own: !!ty.own, turns: pages.map(ofPage) }, calls: { why: whyStill(), list: calls.list(sessions, callRow, mayCall, stillAt) }, missed: calls.card() } : {}), note: flash, sessions: sessions.map(s => {
      const st = s.reg?.status, c = waitsFor(s.id);
      return { id: s.id, name: onBoard(all.get(s.id)), state: { waiting: 'waiting', busy: 'working', shell: 'background' }[st] || (s.state === 'finished' ? 'finished' : 'idle'),
        doing: st === 'busy' ? DOING[s.tool] || '' : st === 'waiting' ? s.reg.waitingFor === 'permission prompt' ? 'wants permission' : ty?.on && quiz?.open(s.id) ? '' : 'has a question' : '', since: Math.round(s.since * 1000) || null,
        asked: cut(clean(s.doing || ''), 300), said: looks && told.get(s.id)?.text || '', model: String(s.model || ''), effort: String(s.effort || ''), used: s.ctxMax ? Math.round(s.ctx / s.ctxMax * 100) : null,
        repo: String(s.repo || ''), branch: String(s.branch || ''), account: String(s.account || ''), chosen: s.id === on, yours: asked.has(s.id), held: cut(clean((held.get(s.id) || []).map(h => h.text.replace(/[^.!?]$/, '$&.')).join(' ')), 200),
        tell: !!control?.everySession || tells(s.id), ask: c ? { n: c.n, text: ty ? whole(c) : c.ask, ...(ty && checks.get(PAGE + s.id) === c ? { page: true } : {}) } : null, can: can(s), ...quiz?.row(s), ...(ty ? { no: untaken(s), typed: news(typed.get(s.id)) } : {}) };
    }), closed: ended && looks && now() - endedAt < LOOKS_MS ? ended.past.filter(p => !all.has(p.id)).map(p => ({ id: p.id, name: onBoard(ended.names.get(p.id)), at: Math.round(p.at) || null, repo: p.repo })) : null };
    const text = JSON.stringify(body);
    if (text === lastBoard && now() - boardAt < 30_000) return;
    lastBoard = text; boardAt = now(); board(body);
  }
  // ---- What calls the user on the page in the browser, and what the user missed (calls.mjs) ----
  // The settings of the announcements hold: those of Home Assistant, or without it the ones of scripts/settings. null: Home Assistant has not said yet
  const alone = () => !!typing()?.own, still4 = at => quiet({ quietFrom: config.quietHours?.from, quietTo: config.quietHours?.to }, at);
  const stillAt = at => alone() ? still4(at) : heard() ? quiet(control, at) : null;
  const mayKind = kind => alone() ? !still4() && (SPEAKS[config.notify || 'all'] || []).includes(kind) : heard() ? speaks(kind) : null;
  const mayCall = kind => kind === 'yes' ? mayKind('waiting') || mayKind('finished') : mayKind({ failed: 'error', done: 'finished' }[kind] || kind);
  const whyStill = () => !alone() && !heard() ? 'away' : !alone() && !enabled() ? 'off' : (alone() ? still4() : quiet()) ? 'quiet' : { all: '', silent: 'silent' }[alone() ? config.notify || 'all' : control.notify] ?? (alone() ? config.notify : control.notify);
  // Of a session without its guard only the state is told
  function callRow(s) {
    const told4 = claude.guarded(s), want = wants.get(s.id) || s.tool, q = quiz?.asking(s.id);
    return { name: toSpeech(names(live().sessions).get(s.id) || 'a session', wake).replace(/\.$/, ''), asked: asked.has(s.id) || follows.has(s.id), over: !!quiz?.settled(s), soon: !!quiz?.soonKnown(s),
      wants: !told4 ? 'It waits in its terminal.' : q ? q.read && !alone() ? 'It asks something that is better read.' : `It asks: ${asksFor(q.text, wake)}` : s.tool === 'AskUserQuestion' && s.question ? `It asks: ${asksFor(s.question, wake)}` : s.reg?.waitingFor === 'permission prompt' ? `It wants to ${WANTS[want] || 'do something that needs your approval'}.` : 'It has a question.' };
  }
  // A turn is over. Which ones count as asked: what came through here, and what the user wants to be told of
  async function turnOver(e, kind, words) {
    const s = live().sessions.find(s => s.id === e.session); if (!s || !claude.guarded(s)) return;       // one without a guard: see tick()
    let text = kind === 'failed' ? `It hit an error${/rate|limit|overload/i.test(e.error) ? ', a usage limit,' : ''} and stopped.` : '';
    if (kind === 'yes') text = `It asks for your yes: ${asksFor(words, wake)}`;
    else if (!text && typing()) { const g = gist(words || await claude.lastAnswer(s), wake); text = g.asks ? `It asks: ${g.text}` : g.text; }
    calls.end(e.session, { at: e.at, kind, asked: !!e.id || tells(e.session), text });
  }
  const missed = () => calls.missed(live().sessions, callRow, async s => claude.guarded(s) ? claude.lastAnswer(s) : '', wake);
  // What each session said last, while the user looks: it is read from the transcript and cleaned like everything spoken. On a page in the browser it is there to be read, with its names and paths
  const toRead = async text => typing() ? cut(readable(text), LONGEST) : cut((await answer(text, wake)).full, 1500);
  async function readUp() {
    if (telling || now() - looked > LOOKS_MS) return;
    telling = true;
    for (const s of live().sessions) {
      const was = told.get(s.id), mark = `${s.since} ${s.reg?.status}`; if (now() < was?.until) continue;
      if (was?.mark === mark && (s.reg?.status !== 'busy' || now() - was.at < 15_000)) continue;
      try {
        const last = await claude.lastAnswer(s), same = was?.last === last, text = same ? was.text : last ? await toRead(last) : '';
        if (told.get(s.id) !== was) continue;                         // its answer came meanwhile
        told.set(s.id, { mark, at: now(), last, text });
        if (!same) drawBoard();
      } catch (err) { told.set(s.id, { ...was, mark, at: now() }); log(`an answer could not be read: ${err.code || err.name}`); }
    }
    telling = false;
  }

  // ---- Prompts ----
  async function deliver(s, text, ctx, sure) {
    const turn = ctx.turn || (sure ? null : begin(ctx.you ?? text, 'heard', ctx, text));      // a yes goes on with the turn of its question
    const not = (speech, more) => { if (!sure) set(turn, 'failed', speech); return say(speech, more); };
    if (turn) turn.session = s.id;
    if (turn?.spoken && !sure) { const no = await stays(s, turn); if (no) return no; }
    if (!sure) { set(turn, 'heard'); ctx = { ...ctx, turn }; }
    const name = names(live().sessions).get(s.id) || 'that session', status = claude.status(s);
    if (!claude.guarded(s)) return not(`I can only give you the status of ${name}, because its voice guard is not running. Nothing was sent.`, { code: 'unguarded' });
    const took = status === 'waiting' && quiz && !sure && !onPage(ctx.origin) && !ctx.tap && await quiz.to(s, text, name, ctx.origin.key, ctx.named);
    if (took) { set(turn, 'done', took.speech); return took; }
    if (status === 'waiting') return not(`${cap(name)} is waiting for you at the PC, and ${onPage(ctx.origin) ? 'that can only be answered there' : "I can't answer that by voice"}. Nothing was sent.`, { code: 'waiting' });
    if (asked.has(s.id) || !ready(status) || held.has(s.id)) {
      if (sure) return say(`${cap(name)} is busy with something else, so your yes was not sent.`);      // kept for later it could be the answer to another question
      const line = held.get(s.id) || [];
      if (line.length >= LINE) return not(`${LINE} requests already wait for ${name}. This one was not sent.`, { code: 'full' });
      held.set(s.id, [...line, { ...ctx, text, at: now() }]); set(turn, 'wait');
      return say(line.length ? `${cap(name)} is still busy. That is number ${line.length + 1} in line.` : `${cap(name)} is busy. I'll pass that on when it finishes.`, { pending: true });
    }
    const sent = await push(s, text, { ...ctx, sure });
    if (sent === 'no') return not(`I could not reach ${name}, so nothing was sent.`, { code: 'unreachable' });
    const lead = sent === 'seen' ? `Sent to ${name}.` : sent === 'held' ? `${cap(name)} asks at the PC whether it may take what you said. Say yes there.` : `I sent that to ${name}, but it has not confirmed yet.`;
    if (onPage(ctx.origin)) return say(lead, { pending: true });
    const usual = sent === 'seen' && usualOne(live().sessions)?.id === s.id;
    return speaks('finished') ? usual ? say(ON_IT[onIts++ % ON_IT.length], { pending: true, shown: lead }) : say(lead, { pending: true }) : say(`${lead} Announcements are off, so ask me to read the answer.`, { pending: true });
  }
  const answered = id => { asked.delete(id); claude.unsure(id); keep(); };      // however it ended: the user's yes went with that prompt only
  const movedOn = id => {
    questions.delete(id); for (const r of readings.values()) if (r.ask?.session === id) r.ask = null;
    if (closed(id)) show(null, null, null); for (const t of every()) if (t.state === 'ask' && !checkOf(t)) set(t, 'done');
  };      // a yes is to the last thing it asked
  // The guard's record goes down before the prompt goes out, and comes back up only if it certainly was not sent.
  async function push(s, text, ctx) {
    try { return await pass(s, text, ctx); } catch (err) { set(ctx.turn, 'failed', 'Something went wrong on the PC.'); throw err; }
  }
  async function pass(s, text, { origin, request, sure, turn }) {
    const id = randomBytes(8).toString('hex');
    claude.follow(s.id); const was = claude.mark(s, { id, mode: control.mode, sentAt: now(), sure, ...(onPage(origin) ? { typed: true, ...(turn?.spoken ? { spoken: true } : {}) } : {}) });
    movedOn(s.id); if (turn) { turn.prompt = id; turn.asks = false; turn.why = ''; set(turn, 'heard', ''); }
    asked.set(s.id, { id, origin, request, at: now(), seen: false, was, sure: !!sure, ...(turn?.page ? { typed: turn.n, said: turn.said, ...(turn.spoken ? { spoken: true } : {}), ...(turn.talk ? { talk: true } : {}) } : {}) }); if (!onPage(origin) || !follows.has(s.id)) follows.set(s.id, origin); keep();
    log(`prompt ${id} to ${s.id.slice(0, 8)}, ${text.length} characters, ${control.mode}`);
    const seen = new Promise(r => waiters.set(id, r)).then(() => 'seen');
    const failed = claude.send(s, `[Talk It Done voice ${id}] ${text}`).then(r => { log(`prompt ${id}: ${r}`); return asked.get(s.id)?.seen ? new Promise(() => {}) : NOT_SENT.has(r) ? 'no' : r === 'held' ? 'held' : new Promise(() => {}); });
    const r = await Promise.race([seen, failed, wait(SEEN_MS).then(() => 'unsure')]);
    waiters.delete(id);
    if (r === 'no') { claude.unmark(s, id, was); asked.delete(s.id); keep(); set(turn, 'failed', `I could not reach ${names(live().sessions).get(s.id) || 'that session'}, so nothing was sent.`); }
    return r;
  }

  function reopen(p, name, { origin, turn }) {
    if (!p) return say('I found no past session with that name.');
    if (opening.has(p.id)) return say(`${cap(name)} is already opening.`);
    if (turn) { turn.session = p.id; origin = { key: PAGE + p.id }; }
    opening.set(p.id, { origin, name, turn, at: now() }); follows.set(p.id, origin); choose(p.id, origin.key);
    claude.follow(p.id);
    claude.resume(p).then(ok => { if (!ok && opening.delete(p.id)) opened('error', { origin, turn }, `${cap(name)} did not open. Check the PC.`); });
    return say(`Reopening ${name}, in normal permission mode. I'll tell you when it is ready.`);
  }

  // What came of opening it again
  function opened(kind, { origin, turn }, speech) { if (turn) { set(turn, 'done', speech); aloud(turn, speech); } announce(kind, { origin, speech }); }

  // ---- What Claude Code reports ----
  async function onEvent(e) {
    finishing.set(e.session, (finishing.get(e.session) || 0) + 1);
    try { await report(e); } finally { finishing.set(e.session, finishing.get(e.session) - 1); }
  }
  async function report(e) {
    if (e.type === 'seen') {
      const a = asked.get(e.session);
      if (a?.id === e.id) { a.seen = true; keep(); const t = turnOf(e.id); if (t?.state === 'heard') set(t, 'work', t.page ? '' : undefined); }
      return waiters.get(e.id)?.();
    }
    const find = () => live().sessions.find(x => x.id === e.session);
    let s = find();
    if (!s) return;
    if (e.type === 'asks') return void wants.set(e.session, e.tool);
    if (e.type === 'stop') {
      // Another Stop hook may send the turn back to work: then this was not the end, and the next stop is. They can take a
      // while. Nothing heard for 30 seconds: better an answer too early than none
      let back = null;
      for (let i = 0; back === null && i < 30; i++) {
        await wait(i ? 1000 : 900);
        s = find() || s;
        back = claude.status(s) === 'busy' && claude.turnedBack(s, e.at);
      }
      if (back) { carried.set(e.session, e.text); return; }
    }
    const first = carried.get(e.session) || '', name = cap(names(live().sessions).get(e.session) || 'a session');
    carried.delete(e.session);
    const a = asked.get(e.session), mine = a && a.id === e.id ? a : null;
    movedOn(e.session);
    if (mine) { if (selected === e.session) used = now(); answered(e.session); }      // the user has half an hour to answer it, however long it took
    const turn = turnOf(e.id)?.state === 'no' ? undefined : turnOf(e.id);      // stopped by the user: nothing more to say about it
    const how = e.type === 'error' ? 'failed' : 'done', own = mine || follows.has(e.session) || control?.everySession, old = now() - e.at > STALE_EVENT_MS;
    if (!own || old || e.type === 'error') await turnOver(e, how, e.text);
    if (!own) return;
    if (old) { if (turn) set(turn, e.type === 'error' ? 'failed' : 'done', e.type === 'error' ? '' : (await answer(e.text, wake)).full); return; }                        // too long ago to be news
    // The answer to a typed one goes on the board together with the word that it is there. The transcript may not have it yet
    if (turn?.page && e.type === 'stop') {
      const own = [again(first, e.text) ? '' : first, e.text].filter(t => t.trim()).join('\n\n');
      if (own) { looked = now(); told.set(e.session, { at: now(), until: now() + 5000, last: e.text.trim(), text: await toRead(own) }); } else turn.why = 'It finished without a written answer.';
    }
    const to = { request: mine?.request || null, origin: mine?.origin || (turn?.page ? follows.get(e.session) : listener(e.session)) || null };
    if (e.type === 'error') {
      const speech = `${name} hit an error${/rate|limit|overload/i.test(e.error) ? ', a usage limit,' : ''} and stopped.`; set(turn, 'failed', speech);
      if (enabled() && !onPage(to.origin)) { await wait(scene('or')); } announce('error', { ...to, speech: about(turn) + speech });
    }
    else {
      // Sent back to work it mostly writes the answer again. A few words instead, such as "the status is there now", go after the first one
      const b = await answer(first, wake), a = await answer(e.text, wake);
      const body = again(b.full, a.full) ? a.body : `${b.body} ${a.body}`.trim(), ask = a.ask || b.ask, full = `${body} ${ask}`.trim();
      // Its yes has to come from the Echo that asked, after the wake word. That word is never said here: the Echo would hear it
      // A turn that the user did not ask for by voice can end with one too: a job that finished later, a message from another session. The user hears it, so the user's yes counts
      const early = !a.sure.length && !question(e.text), from = early ? [b, first] : [a, e.text];      // the question, and what the yes to it allows, from the same answer
      const sure = control?.mode === 'act' && (mine || to.origin && !asked.has(e.session)) ? allows(...from, onPage(to.origin)) : [], kind = sure.length && !speaks('finished') ? 'waiting' : 'finished';
      await turnOver(e, sure.length ? 'yes' : 'done', sure.length ? ask : e.text);
      const back = parts(full, PIECE).at(-1)?.includes('?');      // it ends with a question to the user
      if (back) questions.set(e.session, now());
      // A piece of work is done: she cheers first, and then says what came of it
      // Its text is there at once, but it counts as answered when it is spoken, or will not be
      if (turn) { turn.text = cut(full || 'It finished without a written answer.', 1500); turn.asks = sure.length > 0; }
      const work = mine && !sure.length && !back && (mine.sure || now() - mine.at > WORK_MS);
      if (onPage(to.origin)) {} else if (work && enabled()) { await wait(scene('king')); } else if (mine && !sure.length && back) scene('ask');
      // e.id: the turn is under something the user said, if only by a job that finished later. Of a turn the user typed the user hears the beginning
      const said = sure.length ? e.id ? body : parts(body, 350)[0] || '' : e.id ? full : a.short;
      // The usual session answers without its name. Whatever else has an answer says who it is
      const which = about(turn), spoken = announce(kind, { ...to, turn, speech: mine ? `${which || (usualOne(live().sessions)?.id === e.session ? '' : `${name}. `)}${said || (sure.length ? '' : 'It finished without a written answer.')}`.trim() : `${which || `${name} finished. `}${said}`.trim(),
        ...(sure.length ? { ask: { session: e.session, sure, text: ask, shown: `${name}. ${ask}`, page: question(from[1]), early } } : {}) });
      if (turn && !spoken) set(turn, 'done');
      // The page reads it out when its user wants that. A question comes whole, and is answered there with a click
      if (turn?.page) { const c = sure.length && checkOf(turn); aloud(turn, `${turn.talk ? `${name}. ` : ''}${c ? `${body} ${heardWhole(c)}` : full || 'It finished without a written answer.'}`); }
    }
    state();
  }

  const fail = (t, speech) => { const which = about(t); set(t, 'failed', speech); return which + speech; };
  async function tick() {
    own(); quiz?.look(); stops(); if (now() < started) started = 0;      // the clock of the PC was set back: nothing that comes now is from before
    // With Home Assistant out of reach the hook's events stay on disk, so an answer that is ready is not lost
    if (heard()) for (const e of claude.events()) onEvent(e).catch(err => log(`event failed: ${err.message}`));
    const { fresh, sessions } = live();
    if (fresh) {
      const all = names(sessions), byId = new Map(sessions.map(s => [s.id, s])), known = before.size > 0;
      for (const s of sessions) {
        const st = s.reg?.status, a = asked.get(s.id);
        if (st === 'waiting' && before.has(s.id) && before.get(s.id) !== 'waiting' && (follows.has(s.id) || control?.everySession)) {
          if (quiz?.comes(s)) continue;
          const quest = quiz?.words(s, all.get(s.id)), want = s.reg.waitingFor === 'permission prompt' ? ` It wants to ${WANTS[wants.get(s.id)] || 'do something that needs your approval'}.` : ' It has a question.';
          wants.delete(s.id); scene('knock');
          announce('waiting', { request: a?.request || null, origin: a?.origin || listener(s.id) || null, ...(quest ? { speech: quest, quest: quiz.open(s.id).n } : { speech: `${cap(all.get(s.id))} is waiting for you at the PC.${want}` }) });
          if (a) { a.request = null; keep(); }                        // whoever was waiting for the answer has been told
        }
        if (before.get(s.id) === 'busy' && ready(st) && !claude.guarded(s)) calls.end(s.id, { at: now(), kind: 'done' });      // its hook tells nothing that counts
        if (known && !before.has(s.id)) scene('hello');
        before.set(s.id, st);
        if (a && (st === 'busy' || !heard() || finishing.get(s.id))) a.idle = 0;
        if (a && !a.seen && ready(st) && now() - a.at > LOST_MS) {
          claude.unmark(s, a.id, a.was); asked.delete(s.id); keep();
          announce('error', { request: a.request, origin: a.origin, speech: fail(turnOf(a.id), `${cap(all.get(s.id))} never took your last request. Please ask again.`) });
        } else if (a?.seen && ready(st) && heard() && !finishing.get(s.id)) {
          a.idle ||= now();
          if (now() - a.idle > CUT_MS) { answered(s.id); announce('error', { request: a.request, origin: a.origin, speech: fail(turnOf(a.id), `${cap(all.get(s.id))} was stopped before it answered.`) }); }
        } else if (a && !a.told && now() - a.at > PROGRESS_MS && st === 'busy') { a.told = true; scene('patience'); announce('progress', { origin: a.origin, speech: `${cap(all.get(s.id))} is still working on it.` }); }
      }
      for (const [id, a] of asked) {                                  // gone for a few looks in a row: it closed
        if (byId.has(id)) { missing.delete(id); continue; }
        missing.set(id, (missing.get(id) || 0) + 1);
        if (missing.get(id) < 4) continue;
        missing.delete(id); for (const h of held.get(id) || []) set(h.turn, 'failed', 'The session closed, so this was not sent.'); held.delete(id); answered(id);
        announce('error', { request: a.request, origin: a.origin, speech: fail(turnOf(a.id), 'The session closed before it answered.') });
      }
      for (const [id, line] of held) {
        const s = byId.get(id), h = line[0], left = l => l.length ? held.set(id, l) : held.delete(id);
        const old = line.filter(x => !s || now() - x.at > HOLD_MS);
        if (old.length) {
          left(line.filter(x => !old.includes(x))); for (const x of old) set(x.turn, 'failed', s ? 'It waited half an hour, so it was dropped.' : 'The session closed, so this was not sent.');
          announce('error', { request: h.request, origin: h.origin, speech: `I dropped your ${old.length > 1 ? `${old.length} waiting requests` : 'waiting request'}${s ? ` for ${all.get(id)}` : ', because the session closed'}.` }); continue;
        }
        const free = () => !asked.has(id) && ready(claude.status(s)) && enabled(); if (!free()) continue;
        // It asks something now: spoken words that waited go into the field too
        if (h.turn?.spoken) { const no = await stays(s, h.turn), l = held.get(id) || []; if (no) { left(l.filter(x => x !== h)); continue; } if (l[0] !== h || !free()) continue; }
        left((held.get(id) || []).slice(1));
        if (!claude.guarded(s) || await push(s, h.text, h) === 'no') announce('error', { request: h.request, origin: h.origin, speech: fail(h.turn, `I could not reach ${all.get(id)}, so your waiting request was not sent.`) });
      }
      for (const [id, o] of opening) {
        const s = byId.get(id);
        if (s && claude.guarded(s) && ready(s.reg?.status)) { opening.delete(id); opened('ready', o, `${cap(o.name)} is ready.`); }
        else if (now() - o.at > 120_000) { opening.delete(id); opened('error', o, `${cap(o.name)} has not come up yet. Check the PC.`); }
      }
      calls.gone(byId); for (const m of [before, told, settled]) for (const id of [...m.keys()]) if (!byId.has(id)) m.delete(id);
      for (const id of [...follows.keys()]) if (!byId.has(id) && !opening.has(id) && !asked.has(id)) { follows.delete(id); keep(); }
    }
    look(); sweep(); drawTurns(); state(); drawBoard(); readUp();
  }

  // What the dashboard shows. Signed, never retained on the broker.
  function state(force = false) {
    const { fresh, sessions } = live(), all = names(sessions);
    const body = { fresh, selected: (fresh ? current(sessions)?.id : all.has(selected) && selected) || null, mode: control?.mode || null, enabled: enabled(),
      sessions: sessions.map(s => ({ id: s.id, name: all.get(s.id), state: ({ waiting: 'waiting at the PC', busy: 'working', shell: 'idle, background job' })[s.reg?.status] || (s.state === 'finished' ? 'finished' : 'idle'),
        voice: claude.guarded(s) ? 'yes' : 'status only', held: held.has(s.id) })), recent };
    const text = JSON.stringify(body);
    if (!force && text === lastState) return;
    lastState = text; publish('state', body);
  }
  return { onControl, onConnection, onType, onTalk, onAnswer, onRequest, onEar, onTap, onEvent, tick, state, health: () => { const ty = typing(); return { homeAssistant: heard() && !ty?.own, voice: enabled() && !ty?.own, quiet: quiet(), mode: control?.mode || null, typing: !!ty?.on && enabled() }; } };
}
