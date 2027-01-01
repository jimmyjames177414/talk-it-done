// Who calls the user, and what the user missed. desk.mjs says what happened, by the judgement that it announces by; here it is kept until it is settled, and put into words.
// Kept on disk are only the id of a session, when it finished and how: no name and no word. The words are read from the transcript when they are needed.
// The page in the browser makes the sound and the notification (show/calls.js): each call has an `n` that stays the same after a new start, so nothing calls twice.
import { parts, toSpeech } from './speech.mjs';

const SPOKEN = /^\W*Spoken:\W*(.+?)\s*$/gim, NEEDS = /^\W*Needs yes:.*$/gim;
const STALE_MS = 10 * 60_000;                        // what is older is no news: it stands there, and calls nobody
const TALK = 420;                                    // characters in about half a minute of speech
const EACH = 140;                                    // and at most in what one session has to say
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'], many = n => COUNT[n] || String(n);
const low = s => s.charAt(0).toLowerCase() + s.slice(1), up = s => s.charAt(0).toUpperCase() + s.slice(1);
const short = t => { const s = parts(t, EACH)[0] || ''; return !s || /[.!?]$/.test(s) ? s : `${s.replace(/[,;:]$/, '')}${s === t ? '.' : '...'}`; };
// A question of a session, for the ear
export const asked = (text, wake) => short(toSpeech(text, wake));
// An answer in one sentence: its "Spoken:" line, or its beginning. asks: it ends with a question, and that counts more
export function gist(text, wake) {
  const line = [...String(text).matchAll(SPOKEN)].at(-1)?.[1], all = toSpeech(line || String(text).replace(NEEDS, ''), wake), list = (all.match(/.+?(?:[.!?]+(?=\s|$)|$)/gs) || []).map(s => s.trim()).filter(Boolean);
  if (/\?$/.test(list.at(-1) || '')) return { text: short(list.at(-1)), asks: true };
  let first = list.shift() || ''; while (first.length < 20 && list.length) first += ` ${list.shift()}`;        // "Done." says nothing yet
  return { text: short(first), asks: false };
}
export function when(at, now, half = false) {
  const d = new Date(at), t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' '), time = half ? t : t.replace(/ [AP]M$/, '');
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days < 1 ? time : days === 1 ? `yesterday at ${time}` : `${d.toLocaleDateString('en-US', days < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })} at ${time}`;
}

// keep(): something changed that has to be there after a new start
export function createCalls({ saved = {}, now = Date.now, keep = () => {} }) {
  const ends = new Map(Object.entries(saved.ends || {}).flatMap(([id, e]) => Number.isFinite(e?.at) ? [[id, { at: e.at, kind: e.kind === 'failed' ? 'failed' : 'done', asked: e.asked === true, over: e.over === true, text: '' }]] : []));      // the last end of each session
  const waits = new Map(); let since = Number.isFinite(saved.since) ? saved.since : now(), last = null, made = [];      // made: the numbers of the last summaries
  const settle = id => { const e = ends.get(id); if (e && !e.over) { e.over = true; e.text = ''; keep(); } };
  return {
    saved: () => ({ since, ends: Object.fromEntries([...ends].map(([id, { at, kind, asked, over }]) => [id, { at, kind: kind === 'failed' ? kind : 'done', asked, over }])) }),
    // kind: done, failed, or yes: it ended with a question that waits for the user's yes. asked: through Talk It Done
    end(id, { at, kind, asked = false, text = '' }) { ends.set(id, { at, kind, asked: !!asked, over: false, text }); keep(); },
    settle,
    gone(live) { let any = false; for (const id of ends.keys()) if (!live.has(id)) any = ends.delete(id); for (const id of waits.keys()) if (!live.has(id)) waits.delete(id); if (any) keep(); },
    // What calls now. row(s) -> { name, asked, wants }: wants is what a session that waits at the PC wants, over: it has its answer, soon: what it wants is known in a moment. say(kind) -> may it be heard now: true, false, or null when nobody can tell yet
    // still(time) -> whether that lies in quiet hours, null when nobody can tell. quiet: it needs the user since quiet hours, and calls when they end. Its ten minutes begin then
    list(sessions, row, say, still = () => false) {
      const may = (x, kind) => {
        const held = kind !== 'done' && !x.out && still(x.at) === true; if (held && still(now()) === false) x.out = now();
        return { at: x.at, say: now() - (x.out || x.at) > STALE_MS ? false : say(kind), quiet: held && !x.out };
      };
      return sessions.flatMap(s => {
        const st = s.reg?.status, from = Math.round((s.since || 0) * 1000), e = ends.get(s.id);
        if (st === 'waiting') {
          const was = waits.get(s.id); if (!was || from && from !== was.from) waits.set(s.id, { at: from || now(), from });      // another time: answered, and it waits again
          settle(s.id); const w = waits.get(s.id), r = row(s); if (r.over) return [];
          return [{ n: `wait-${w.at}`, id: s.id, kind: 'waiting', name: r.name, asked: r.asked, text: r.wants, ...may(w, 'waiting'), ...(r.soon ? { say: null } : {}) }];
        }
        waits.delete(s.id);
        if (st === 'busy' && e && from > e.at) settle(s.id);        // somebody gave it something new to do
        if (!e || e.over) return [];
        return [{ n: `end-${e.at}`, id: s.id, kind: e.kind, name: row(s).name, asked: e.asked, text: e.text, ...may(e, e.kind) }];
      });
    },
    // Everything since the user was last told. Only told(n) moves that time: a summary that nobody saw is no news told. read(s) -> its last answer, '' for one of which only the state may be told
    async missed(sessions, row, read, wake) {
      const from = since, till = now(), rows = [], open = id => { const e = ends.get(id); return e && !e.over ? e : null; };
      for (const s of sessions) {
        const st = s.reg?.status, r = row(s), e = ends.get(s.id), base = { id: s.id, name: r.name };
        if (st === 'waiting' && !r.over) rows.push({ ...base, kind: 'needs', text: r.wants });
        else if (st === 'waiting' || st === 'busy' && !(open(s.id)?.at >= Math.round((s.since || 0) * 1000))) rows.push({ ...base, kind: 'works', text: '' });
        else if (open(s.id)?.kind === 'yes') rows.push({ ...base, kind: 'needs', text: e.text });
        else if (e?.at > from && e.kind === 'failed') rows.push({ ...base, kind: 'failed', text: 'It hit an error and stopped.' });
        else if (e?.at > from) { const g = gist(await read(s), wake); rows.push({ ...base, kind: 'done', ...g }); }
      }
      const order = ['needs', 'failed', 'done', 'works'];
      made = [...made.slice(-9), till]; return last = { n: till, from, till, rows: rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)), idle: sessions.length - rows.length };
    },
    told(n) { if (made.includes(n) && n > since) { since = n; keep(); } },
    // For the board, for a minute: then its words are gone again
    card: () => { if (last && now() - last.till > 60_000) last = null; return last && { n: last.n, since: when(last.from, last.till, true), idle: last.idle, rows: last.rows }; },
  };
}

// The last question in it: the session that a yes could be meant for
export const lastAsks = rows => rows.findLast(r => r.kind === 'needs' || r.asks)?.id || null;
// The same for the ear, half a minute at most: who is not told by name is counted. -> { speech, asks }: asks as lastAsks(), of what is really said
export function tell({ from, till, rows, idle }) {
  const of = kind => rows.filter(r => r.kind === kind), works = of('works'), news = rows.length > works.length;
  const working = !works.length ? '' : works.length < 3 ? `${up(works.map(r => r.name).join(' and '))} ${works.length > 1 ? 'are' : 'is'} still working.` : `${many(works.length)} are still working.`;
  if (!news) return { speech: [`Nothing new since ${when(from, till)}.`, working].filter(Boolean).join(' '), asks: null };
  const LINES = {
    needs: [r => `${up(r.name)} needs you${r.text ? `: ${low(r.text)}` : '.'}`, r => `${up(r.name)} needs you.`, (n, more) => `${many(n)}${more} ${n > 1 ? 'need' : 'needs'} you.`],
    failed: [r => `${up(r.name)} failed: ${low(r.text)}`, r => `${up(r.name)} failed.`, (n, more) => `${many(n)}${more} failed.`],
    done: [r => `${up(r.name)} is done${r.text ? `${r.asks ? ' and asks' : ''}: ${r.text}` : '.'}`, r => `${up(r.name)} is done.`, (n, more) => `${many(n)}${more} ${n > 1 ? 'are' : 'is'} done.`],
  };
  const tail = [working, idle ? `${many(idle)} ${idle > 1 ? 'are' : 'is'} idle.` : ''].filter(Boolean), out = [], said = [];
  let room = TALK - tail.join(' ').length - 3 * 24;      // what counts the rest of each kind has its place too
  for (const kind of ['needs', 'failed', 'done']) {
    const list = of(kind); let told = 0;
    for (const r of list) { const line = LINES[kind].slice(0, 2).map(f => f(r)).find(l => l.length < room); if (!line) break; out.push(line); said.push(r); room -= line.length + 1; told++; }
    if (told < list.length) out.push(LINES[kind][2](list.length - told, told ? ' more' : ''));
  }
  return { speech: [...out, ...tail].join(' '), asks: lastAsks(said) };
}
