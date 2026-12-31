// The rules, with a pretend Claude and a pretend clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClaude } from '../service/src/claude.mjs';
import { createDesk } from '../service/src/desk.mjs';

const ID = n => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const W = ID(1), M = ID(2), R1 = ID(3), R2 = ID(4), OLD = ID(5);
function setup({ sessions, control = {}, saved, past = [], usual, video, mood, media, show: onShow, sceneMs = 0 } = {}) {
  let t = new Date(2026, 11, 29, 14, 0).getTime();
  const about = [], scenes = [], waits = [], boards = [], lists = [], saves = [], shown = [], out = [], sent = [], marks = new Map(), did = [], logs = [];
  const world = { fresh: true, unguarded: new Set(), way: 'timeout', takes: true, speaks: true, answers: {}, events: [], stop: 'delivered', resumes: true, back: [true],
    sessions: sessions || [{ id: W, name: 'website', status: 'idle' }, { id: M, name: 'menu', status: 'idle' }] };
  const row = s => ({ repo: 'r', state: 'idle', doing: '', tool: '', pid: 1, ...s, reg: { status: s.status, waitingFor: s.waitingFor || '' } });
  const claude = {
    sessions: () => ({ fresh: world.fresh, sessions: world.sessions.map(row) }),
    status: s => world.sessions.find(x => x.id === s.id)?.status, turnedBack: () => world.back.length > 1 ? world.back.shift() : world.back[0], guarded: s => !world.unguarded.has(s.id),
    mark: (s, r) => { const was = marks.get(s.id) || null; marks.set(s.id, r); did.push(`mark ${r.id}`); return was; }, unmark: (s, id, was) => { if (marks.get(s.id)?.id === id) { if (was) marks.set(s.id, was); else marks.delete(s.id); } },
    restrain: id => did.push(`restrain ${id}`), unsure: id => { const m = marks.get(id); if (m?.sure) marks.set(id, { ...m, sure: undefined }); }, follow: id => did.push(`follow ${id}`), unfollow: id => did.push(`unfollow ${id}`), followAll: on => { world.all = on; },
    send: async (s, text) => { did.push('send'); sent.push({ to: s.id, text }); if (world.takes) { world.sessions.find(x => x.id === s.id).status = 'busy'; queueMicrotask(() => desk.onEvent({ type: 'seen', session: s.id, id: marks.get(s.id)?.id })); } return world.way; },
    stop: async s => { did.push('escape'); if (world.stop === 'delivered') world.sessions.find(x => x.id === s.id).status = 'idle'; return world.stop; },
    lastAnswer: async s => world.answers[s.id] || '', past: () => past, resume: async p => { did.push(`resume ${p.id}`); return world.resumes; },
    events: () => world.events.splice(0), tidy() {},
  };
  const desk = createDesk({ claude, config: { wakeWords: ['computer', 'alexa'], defaultSession: usual, show: onShow }, ...(video ? { video } : {}), ...(mood ? { mood } : {}), ...(media ? { media } : {}), board: b => boards.push(b), turns: l => lists.push(l), save: s => saves.push(s), scene: a => { scenes.push(a); return sceneMs; }, publish: (topic, body) => { out.push({ topic, ...body }); if (world.speaks) queueMicrotask(() => body.pieces?.forEach((_, piece) => begins(body.reading, piece))); }, show: (you, text, check, _s, n) => { shown.push(check ? [you, text, check] : [you, text]); about.push(n); }, now: () => t, saved, log: m => logs.push(m), wait: ms => waits.push(ms) && new Promise(r => setTimeout(r, ms > 5000 ? 5 : 0)) });
  // Home Assistant says that an Echo begins a piece
  const begins = (reading, piece, seconds) => desk.onEar({ ts: t, key: 'kitchen', state: 'idle', reading, piece, seconds });
  let n = 0;
  const switches = { enabled: true, mode: 'supervised', notify: 'all', quietFrom: null, quietTo: null, everySession: false, ...control };
  const beat = (more = {}) => desk.onControl({ ts: t, ...Object.assign(switches, more) });
  const later = (ms, look = true) => { t += ms; if (look) beat(); };
  desk.onConnection(true); later(1);
  const send = async (body) => { const id = body.id || `request-${++n}`; await desk.onRequest({ id, ts: t, origin: { key: 'kitchen' }, ...body }); return out.findLast(o => o.topic === 'reply' && o.id === id); };
  const ask = (text, key = 'kitchen') => send({ text, origin: { key } }).then(r => r?.speech);
  const finish = async (id, text) => { const rec = marks.get(id); world.sessions.find(x => x.id === id).status = 'idle'; await desk.onEvent({ type: 'stop', session: id, id: rec?.id, at: t, text }); return said(); };
  const said = () => out.filter(o => o.topic === 'announce').at(-1);
  const settle = () => new Promise(r => setTimeout(r, 150));       // answers go through python3 (voice.py)
  // The user's finger on the Show, and what the board says after it
  const tap = async (what, id, n) => { t += 2000; await desk.onTap({ do: what, id, n, age: 50 }); return boards.at(-1).note?.text; }, row1 = id => boards.at(-1).sessions.find(s => s.id === id);
  // The requests on the Show, short: "1 work deploy"
  const turns = async () => { await new Promise(r => setImmediate(r)); return (lists.at(-1) || []).map(t => `${t.n} ${t.state} ${t.word}`); }, turn = n => lists.at(-1).find(t => t.n === n);
  const quiet = (key = 'kitchen') => { t += 10; desk.onEar({ ts: t, key, state: 'idle' }); };      // the Echo has said it all
  return { about, lists, saves, turns, turn, quiet, scenes, waits, tap, row1, boards, settle, shown, desk, world, out, sent, marks, did, logs, ask, send, finish, said, begins, beat, later, now: () => t };
}

test('a prompt goes to the selected session, in order: guard first, then the message', async () => {
  const d = setup();
  assert.equal(await d.ask('Switch to website'), 'Switched to website.');
  assert.equal(await d.ask('Investigate the failing tests.'), 'Sent to website.');
  assert.match(d.sent[0].text, /^\[Talk It Done voice [0-9a-f]{16}\] Investigate the failing tests$/); assert.equal(d.sent[0].to, W);
  assert.match(d.did.slice(-3).join(' | '), /^follow .* \| mark [0-9a-f]{16} \| send$/);
  assert.equal(d.marks.get(W).mode, 'supervised');
  const a = await d.finish(W, 'Three tests fail because a date is wrong.');
  assert.deepEqual([a.kind, a.speech, a.speak, a.origin.key], ['finished', 'Website. Three tests fail because a date is wrong.', true, 'kitchen']);
});
test('no session chosen: it asks, and the answer sends the prompt', async () => {
  const d = setup();
  assert.equal(await d.ask('Investigate the failing tests'), 'Which session? Website or menu?'); assert.equal(d.sent.length, 0);
  assert.equal(await d.ask('Menu.'), 'Sent to menu.'); assert.equal(d.sent[0].to, M);
});
test('an answer to "which one" from another Echo does not count', async () => {
  const d = setup(); await d.ask('Investigate it', 'kitchen');
  assert.equal(await d.ask('menu', 'office'), 'Which session? Website or menu?'); assert.equal(d.sent.length, 0);
});
test('"which one" can be dropped, or missed, and nothing is sent', async () => {
  const d = setup(); await d.ask('Investigate it'); assert.equal(await d.ask('Never mind.'), 'Okay, dropped.');
  await d.ask('Investigate it'); assert.match(await d.ask('purple elephants'), /nothing was sent/);
  await d.ask('Investigate it'); d.later(61_000); assert.equal(await d.ask('menu'), 'Which session? Website or menu?'); assert.equal(d.sent.length, 0);
});
test('one running session needs no choosing', async () => { const d = setup({ sessions: [{ id: W, name: 'website', status: 'idle' }] }); assert.equal(await d.ask('Investigate it'), 'Sent to website.'); });
test('a name that fits two sessions, or none, sends nothing', async () => {
  const d = setup({ sessions: [{ id: R1, name: 'nightly-build 2026-12-28', status: 'idle' }, { id: R2, name: 'nightly-build 2026-12-29', status: 'idle' }] });
  assert.match(await d.ask('switch to the nightly build'), /^Which one\? Nightly build from December 28 or nightly build from December 29\?$/);
  assert.match(await d.ask('December 29'), /^Switched to nightly build from December 29/);
  assert.match(await d.ask('switch to payroll'), /no session called payroll/); assert.equal(d.sent.length, 0);
});
test('"tell website to ..." reaches that session and selects it', async () => {
  const d = setup(); await d.ask('switch to menu');
  assert.equal(await d.ask('Tell website to run the Login tests'), 'Sent to website.'); assert.match(d.sent[0].text, /\] run the Login tests$/);
  assert.equal(await d.ask('Tell me about the tests').then(() => d.sent.length), 1);      // website is busy now: held, not sent elsewhere
});
test('"tell the nightly build to ..." never goes to another session: the one that takes prompts, or it asks', async () => {
  const start = () => setup({ sessions: [{ id: W, name: 'website', status: 'idle' }, { id: R1, name: 'nightly-build 2026-12-28', status: 'idle' }, { id: R2, name: 'nightly-build 2026-12-29', status: 'idle' }] });
  const d = start(); await d.ask('switch to website');
  assert.match(await d.ask('Tell the nightly build to play the sound of a bell.'), /^Which one\? Nightly build from December 28 or nightly build from December 29\?$/); assert.equal(d.sent.length, 0);
  assert.equal(await d.ask('December 29'), 'Sent to nightly build from December 29.'); assert.equal(d.sent[0].to, R2); assert.match(d.sent[0].text, /\] play the sound of a bell$/);
  const e = start(); await e.ask('switch to website'); e.world.unguarded.add(R1);
  assert.equal(await e.ask('Tell the nightly build to play the sound of a bell.'), 'Sent to nightly build from December 29.'); assert.equal(e.sent[0].to, R2);
});
test('acts without a yes: only when chosen, and voice off or a stricter mode holds back the sessions still working on it', async () => {
  const d = setup({ control: { mode: 'act' } }), held = () => d.did.filter(x => x.startsWith('restrain')); await d.ask('switch to website'); await d.ask('Play a bell');
  assert.equal(d.marks.get(W).mode, 'act'); d.later(1000); assert.deepEqual(held(), []);
  d.beat(); d.later(1000, false); d.beat({ enabled: false }); assert.deepEqual(held(), [`restrain ${W}`]);
  const e = setup({ control: { mode: 'act' } }); await e.ask('switch to website'); await e.ask('Play a bell'); await e.finish(W, 'Spoken: Done.'); e.later(1000, false); e.beat({ enabled: false }); assert.ok(!e.did.some(x => x.startsWith('restrain')), 'finished: left alone');
  const f = setup({ control: { mode: 'anything' } }); await f.ask('switch to website'); await f.ask('Play a bell'); assert.equal(f.marks.get(W).mode, 'conversation');
});
test('"tell the ... session to" finds a name that was heard almost right, and other sentences stay prompts', async () => {
  const d = setup({ sessions: [{ id: W, name: 'website', status: 'idle' }, { id: M, name: 'garden-planner-seed-lists', status: 'idle' }] }); await d.ask('switch to website');
  assert.equal(await d.ask('Tell the Garden Planet Seed Lists session that we need shorter labels.'), 'Sent to garden planner seed lists.'); assert.equal(d.sent[0].to, M); assert.match(d.sent[0].text, /\] we need shorter labels$/);
  await d.ask('switch to website'); assert.equal(await d.ask('Tell me about the last session we had'), 'Sent to website.'); assert.match(d.sent[1].text, /\] Tell me about the last session we had$/);
});
test('what is spoken is shown too: their words with the reply, then the answer; not for a phone, and not what stays silent', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Play a bell.'); await d.finish(W, 'Spoken: I played it.');
  assert.deepEqual(d.shown, [['switch to website', 'Switched to website.'], ['Play a bell.', 'Sent to website.'], [null, 'Website. I played it.']]);
  await d.ask('What is running?', 'app:sam'); assert.equal(d.shown.length, 3); d.later(1000, false); d.beat({ notify: 'silent' }); await d.ask('Again'); await d.finish(W, 'Spoken: Quiet.'); assert.ok(!d.shown.some(x => /Quiet/.test(x[1])));
});
test('the chosen session closed: nothing is sent, and it asks', async () => {
  const d = setup(); await d.ask('switch to website'); d.world.sessions = [{ id: M, name: 'menu', status: 'idle' }];
  assert.match(await d.ask('Investigate it'), /has ended\. Which one now\? Menu\?/); assert.equal(d.sent.length, 0);
});
test('no session at all: it says so in whole sentences, and the next words are no answer to a question nobody asked', async () => {
  const d = setup({ sessions: [] }); assert.equal(await d.ask('Switch to payroll'), 'I have no session called payroll. No sessions are running.'); assert.equal(await d.ask('Investigate the tests'), 'No sessions are running.'); assert.equal(d.sent.length, 0);
});
test('the session closes while it works: says so, does not wait for ever', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); d.world.sessions = [{ id: M, name: 'menu', status: 'idle' }];
  for (let i = 0; i < 5; i++) await d.desk.tick();
  assert.match(d.said().speech, /closed before it answered/);
});
test('repeated, old, malformed and replayed requests are refused', async () => {
  const d = setup(); await d.ask('switch to website');
  const ts = d.now(), one = { id: 'same-id-1', ts, text: 'Investigate it' };
  await d.send(one); const n = d.out.length; await d.send(one); assert.equal(d.sent.length, 1); assert.equal(d.out.length, n);
  await d.finish(W, 'x');
  assert.match((await d.send({ text: 'Do it', ts: d.now() - 11_000 })).speech, /too old/);
  assert.match((await d.send({ text: 'Do it', ts: d.now() + 60_000 })).speech, /too old/);
  assert.equal(await d.send({ id: '../../x', text: 'Do it' }), undefined);
  assert.match((await d.send({ text: '' })).speech, /one short request/); assert.match((await d.send({ text: 'x'.repeat(1001) })).speech, /one short request/);
  assert.equal(d.sent.length, 1);
});
test('a request from before the service started is refused', async () => { const d = setup(); assert.match((await d.send({ text: 'Do it', ts: d.now() - 5000 })).speech, /too old/); });
test("a Home Assistant clock that is wrong by an hour still works, and expiry still holds", async () => {
  const d = setup(); d.later(100, false); const hour = 3_600_000;
  d.desk.onControl({ ts: d.now() + hour, enabled: true, notify: 'all' });
  assert.match((await d.send({ text: 'status', ts: d.now() + hour })).speech, /Which session/);
  assert.match((await d.send({ text: 'status', ts: d.now() + hour - 11_000 })).speech, /too old/);
});
test('switched off, never heard, gone quiet, or disconnected all count as off', async () => {
  const off = /switched off/;
  const d = setup({ control: { enabled: false } }); assert.match(await d.ask('status'), off);
  const e = setup(); e.later(71_000, false); assert.match(await e.ask('status'), off);
  const f = setup(); f.desk.onConnection(false); assert.match(await f.ask('status'), off); f.desk.onConnection(true); assert.match(await f.ask('status'), off); f.later(1); assert.doesNotMatch(await f.ask('status'), off);
  const g = setup(); g.later(1000, false); g.desk.onControl({ ts: g.now(), enabled: 'yes' }); assert.match(await g.ask('status'), off);
});
test('an old "on" cannot be replayed after "off"', async () => {
  const d = setup(); const old = { ts: d.now(), enabled: true, notify: 'all' }; d.later(1000, false); d.beat({ enabled: false }); d.desk.onControl(old);
  assert.match(await d.ask('status'), /switched off/);
  const again = setup({ saved: { lastControl: d.now() + 1e12 } }); assert.match(await again.ask('status'), /switched off/);   // nor after a restart
});
test('switching off mid-task: the answer is not spoken and the waiting prompt is dropped', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); assert.match(await d.ask('And the menu too'), /busy/);
  d.beat(d.later(1, false) ?? { enabled: false }); const a = await d.finish(W, 'Spoken: Done.'); assert.equal(a.speak, false);
  await d.desk.tick(); assert.equal(d.sent.length, 1);
});
test('no guard in the session: status only', async () => {
  const d = setup(); d.world.unguarded.add(W);
  assert.match(await d.ask('switch to website'), /Status only/); assert.match(await d.ask('Investigate it'), /only give you the status.*Nothing was sent/); assert.match(await d.ask('stop'), /only give you the status/);
  assert.match(await d.ask('what are you working on'), /^Website is idle/); assert.equal(d.sent.length, 0); assert.ok(!d.did.includes('escape'));
});
test('waiting at the PC: voice cannot answer it, whatever is said', async () => {
  const d = setup({ sessions: [{ id: W, name: 'website', status: 'waiting', waitingFor: 'permission prompt' }] });
  for (const t of ['yes', 'approve it', 'go ahead', 'allow', '1', 'continue']) assert.match(await d.ask(t), /waiting for you at the PC.*Nothing was sent/, t);
  assert.equal(d.sent.length, 0);
});
test('it announces that a session waits, once, with what it wants', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Fix it'); await d.desk.tick();
  d.world.events.push({ type: 'asks', session: W, tool: 'Edit', at: d.now() }); Object.assign(d.world.sessions[0], { status: 'waiting', waitingFor: 'permission prompt' });
  await d.desk.tick(); await d.desk.tick(); const all = d.out.filter(o => o.topic === 'announce');
  assert.equal(all.length, 1); assert.equal(all[0].speech, 'Website is waiting for you at the PC. It wants to edit a file.');
});
test('a busy session: prompts wait in line and go one at a time, in order; a sixth is not taken', async () => {
  const d = setup(); await d.ask('switch to website'); d.world.sessions[0].status = 'busy';
  assert.match(await d.ask('First thing'), /busy\. I'll pass that on/); assert.equal(await d.ask('Second thing'), 'Website is still busy. That is number 2 in line.');
  await d.desk.tick(); assert.equal(d.sent.length, 0); d.world.sessions[0].status = 'shell'; await d.desk.tick(); await d.desk.tick();
  assert.equal(d.sent.length, 1); assert.match(d.sent[0].text, /First thing$/);
  for (const words of ['Third thing', 'Fourth thing', 'Fifth thing', 'Sixth thing']) assert.match(await d.ask(words), /still busy/);
  assert.equal(await d.ask('Seventh thing'), '5 requests already wait for website. This one was not sent.');
  await d.finish(W, 'Spoken: One.'); assert.match(await d.ask('Now this'), /not sent/, 'free for a moment, but the line goes first');
  for (const _ of [2, 3, 4, 5, 6]) { await d.desk.tick(); await d.finish(W, 'Spoken: Next.'); }
  await d.desk.tick(); assert.deepEqual(d.sent.map(s => s.text.split('] ')[1]), ['First thing', 'Second thing', 'Third thing', 'Fourth thing', 'Fifth thing', 'Sixth thing']);
});
test('taken back before it is sent: no session sees it, and the Show keeps it with a button', async () => {
  const d = setup(); await d.ask('switch to website'); assert.equal(await d.ask('Investigate the failing tests. Oh, no. Never mind.'), 'Okay, dropped.');
  assert.equal(d.sent.length, 0); assert.deepEqual(await d.turns(), ['1 late failing']); assert.equal(d.turn(1).text, 'Okay, dropped. Nothing was sent.'); assert.equal(d.about.at(-1), 1);
  assert.equal(await d.tap('resend', null, 1), 'Sent to website.'); assert.match(d.sent[0].text, /\] Investigate the failing tests$/);
  const e = setup(); await e.ask('switch to website'); assert.equal(await e.ask('Tell menu to deploy the page, never mind.'), 'Okay, dropped.'); await e.turns(); assert.equal(await e.tap('resend', null, 1), 'Sent to menu.'); assert.equal(e.sent[0].to, M);
  const f = setup(); assert.equal(await f.ask('Switch to website. No, never mind.'), 'Okay, dropped.'); assert.match(await f.ask('status'), /Which session/); assert.deepEqual(await f.turns(), []);
  const g = setup(); await g.ask('Investigate it'); assert.equal(await g.ask('Disregard.'), 'Okay, dropped.'); assert.deepEqual(await g.turns(), ['1 late investigate']);
  const h = setup(); await h.ask('switch to website'); const n = h.out.filter(o => o.topic === 'announce').length; await h.send({ text: 'Delete the branches, never mind.', lost: true });
  assert.equal(h.out.filter(o => o.topic === 'announce').length, n); assert.equal(h.sent.length, 0); assert.equal((await h.turns()).length, 1);
});
test('in doubt it is sent on: the words in the middle, for somebody else, or about a thing', async () => {
  for (const text of ['Disregard the last one and make it blue', 'Tell them never mind about Friday', 'Make it blue. Disregard the shed part', "Draft a mail to the team. Don't send it", 'If the build is still running, cancel it', 'Does the form save it when it finds the word disregard']) {
    const d = setup(); await d.ask('switch to website'); await d.ask(text); assert.equal(d.sent.length, 1, text); assert.ok(d.sent[0].text.endsWith(text), text);
  }
});
test('taken back right after it was sent: the session is stopped, and says what was already done', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Deploy the page'); d.later(20_000);
  assert.equal(await d.ask('Disregard that last.'), 'Okay, I stopped website. It will say what was already done.'); assert.equal(d.did.filter(x => x === 'escape').length, 1);
  assert.equal(d.sent.length, 2); assert.match(d.sent[1].text, /took the last request back.*undo nothing/); assert.deepEqual((await d.turns()).map(t => t.split(' ').slice(0, 2).join(' ')), ['1 late', '2 work']); assert.equal(d.turn(1).text, 'Stopped website, as you said.');
  assert.match((await d.finish(W, 'Spoken: Nothing was done yet.')).speech, /Nothing was done yet/);
  const e = setup(); await e.ask('switch to website'); await e.ask('Deploy the page'); e.later(180_000); assert.match(await e.ask('Never mind.'), /still working on your last request/); assert.equal(e.did.includes('escape'), false);
  assert.match(await e.ask('Cancel my last request'), /I stopped website/);
  const f = setup(); await f.ask('switch to website'); await f.ask('Deploy the page'); f.world.stop = 'not-tmux'; assert.match(await f.ask('Never mind.'), /can't stop website from here/); assert.equal(f.sent.length, 1); assert.match((await f.turns())[0], /^1 work/);
});
test('taken back while it waits in line: only that one goes', async () => {
  const d = setup(); await d.ask('switch to website'); d.world.sessions[0].status = 'busy'; await d.ask('First thing'); await d.ask('Second thing'); assert.equal(await d.ask('Never mind.'), 'Okay, dropped.');
  assert.deepEqual((await d.turns()).map(t => t.split(' ')[1]), ['wait', 'late']); d.world.sessions[0].status = 'idle'; await d.desk.tick(); await d.finish(W, 'Spoken: Done.'); await d.desk.tick();
  assert.deepEqual(d.sent.map(s => s.text.split('] ')[1]), ['First thing']); assert.equal(d.did.includes('escape'), false);
});
test('nothing to take back: "never mind" is only an okay, "disregard that" after an answer goes to the session', async () => {
  const d = setup(); assert.equal(await d.ask('Oh, no. Never mind.'), 'Okay.'); await d.ask('switch to website'); await d.ask('Deploy the page'); await d.finish(W, 'Spoken: Passed on.'); d.quiet();
  assert.equal(await d.ask('Never mind.'), 'Okay.'); assert.equal(d.sent.length, 1); await d.ask('Disregard that last.'); assert.equal(d.sent.length, 2); assert.match(d.sent[1].text, /Disregard that last$/);
});
test('words that were written down too late: shown with what the user said, read out, and never sent', async () => {
  const d = setup(); await d.ask('switch to website'); await d.send({ text: 'Delete the old branches.', lost: true }); assert.equal(d.sent.length, 0);
  assert.deepEqual([d.said().kind, d.said().speak], ['error', true]); assert.match(d.said().speech, /too late, so I did not send it/); await d.settle();
  assert.deepEqual([d.shown.at(-1)[0], /too late/.test(d.shown.at(-1)[1])], ['Delete the old branches.', true]);
  const e = setup({ control: { enabled: false } }); await e.send({ text: 'Delete them.', lost: true }); assert.equal(e.said(), undefined);
});
test('a prompt that waited half an hour is dropped, and it says so', async () => {
  const d = setup(); await d.ask('switch to website'); d.world.sessions[0].status = 'busy'; await d.ask('First thing'); d.later(31 * 60_000); d.world.sessions[0].status = 'idle'; await d.desk.tick();
  assert.equal(d.sent.length, 0); assert.match(d.said().speech, /dropped your waiting request for website/);
  const e = setup(); await e.ask('switch to website'); e.world.sessions[0].status = 'busy'; await e.ask('One thing'); await e.ask('Another thing'); e.world.sessions.shift(); await e.desk.tick(); await e.desk.tick();
  assert.deepEqual(e.out.filter(o => o.topic === 'announce').map(o => o.speech), ['I dropped your 2 waiting requests, because the session closed.']);
});
test('the session cannot be reached: nothing was sent, and the guard record goes away', async () => {
  const d = setup(); d.world.takes = false; d.world.way = 'unreachable'; await d.ask('switch to website');
  assert.match(await d.ask('Investigate it'), /could not reach website, so nothing was sent/); assert.equal(d.marks.size, 0);
});
test('a second prompt that is not sent, or never taken, leaves the guard of the first one in place', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); const first = d.marks.get(W).id; await d.finish(W, 'Spoken: Done.');
  d.world.takes = false; d.world.way = 'unreachable'; assert.match(await d.ask('And now this'), /nothing was sent/); assert.equal(d.marks.get(W).id, first);
  d.world.way = 'timeout'; assert.match(await d.ask('And now this'), /has not confirmed yet/); assert.notEqual(d.marks.get(W).id, first); d.later(121_000); await d.desk.tick(); assert.equal(d.marks.get(W).id, first);
});
test('the guard records on disk: put back, and kept for a session that closed before anybody typed', () => {
  const state = mkdtempSync(join(tmpdir(), 'desk-marks-')), c = createClaude({ state, home: state, proc: join(state, 'proc') }), s = { id: '33333333-0000-4000-8000-000000000000' }, f = (d, id = s.id) => join(state, d, `${id}.json`), id = () => existsSync(f('voice')) && JSON.parse(readFileSync(f('voice'), 'utf8')).id;
  assert.equal(c.mark(s, { id: 'a' }), null); const was = c.mark(s, { id: 'b' }); assert.equal(was.id, 'a'); c.unmark(s, 'x', was); assert.equal(id(), 'b'); c.unmark(s, 'b', was); assert.equal(id(), 'a');
  const old = () => { writeFileSync(f('checkin'), '{}'); utimesSync(f('checkin'), 1, 1); c.tidy(new Set()); };
  old(); assert.equal(id(), 'a'); assert.ok(!existsSync(f('checkin'))); writeFileSync(f('released'), '{"id":"a"}'); assert.equal(c.mark(s, { id: 'c' }), null, 'a freed one is not put back'); c.unmark(s, 'c', null); assert.equal(id(), false);
  c.mark(s, { id: 'a' }); old(); assert.equal(id(), false);
});
test('no word back: it says so, keeps the guard, and gives up later', async () => {
  const d = setup(); d.world.takes = false; await d.ask('switch to website');
  assert.match(await d.ask('Investigate it'), /has not confirmed yet/); assert.equal(d.marks.size, 1);
  d.later(121_000); await d.desk.tick(); assert.equal(d.marks.size, 0); assert.match(d.said().speech, /never took your last request/);
});
test('a stop that another hook turned back is not the end', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); const id = d.marks.get(W).id;
  await d.desk.onEvent({ type: 'stop', session: W, id, at: d.now(), text: 'The date is wrong in two places.' }); assert.equal(d.said(), undefined);
  assert.equal((await d.finish(W, 'The footer, printed again.')).speech, 'Website. The date is wrong in two places. The footer, printed again.');
  const e = setup(); await e.ask('switch to website'); await e.ask('Investigate it'); e.world.back = [true]; await e.desk.onEvent({ type: 'stop', session: W, id: e.marks.get(W).id, at: e.now(), text: 'The date is wrong in two places.' });
  assert.equal((await e.finish(W, 'The date is wrong in three places.')).speech, 'Website. The date is wrong in three places.', 'written once more: not said twice');
});
test('what another turn wrote before it was sent back is not spoken with their answer', async () => {
  const d = setup(), typed = text => d.desk.onEvent({ type: 'stop', session: W, id: null, at: d.now(), text }); await d.ask('switch to website');
  d.world.back = [true]; await typed('An old story the user read at the PC.'); d.world.back = [false]; await typed('Its last words.');
  await d.ask('Investigate it'); assert.equal((await d.finish(W, 'The new answer.')).speech, 'Website. The new answer.');
});
test('Stop hooks that take a while: it waits for them, then speaks, and never stays silent', async () => {
  const stop = async back => { const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); d.world.back = back; const n = d.waits.length; await d.desk.onEvent({ type: 'stop', session: W, id: d.marks.get(W).id, at: d.now(), text: 'Spoken: Done.' }); return [d.said()?.speech, d.waits.length - n]; };
  assert.deepEqual(await stop([null, null, false]), ['Website. Done.', 3]); assert.deepEqual(await stop([null, true]), [undefined, 2]);
  assert.deepEqual(await stop([null]), ['Website. Done.', 30]);
});
test('a turn is over when the transcript says so, though a helper in the background keeps the registry at busy', () => {
  const home = mkdtempSync(join(tmpdir(), 'desk-turns-')), dir = join(home, '.claude/projects/-w'), s = { id: W, root: '.claude', pid: 7, cwd: '/w' }, t0 = Date.parse('2026-12-30T12:00:00Z');
  for (const d of [dir, join(home, '.claude/sessions')]) mkdirSync(d, { recursive: true });
  const c = createClaude({ state: join(home, 'state'), home, proc: join(home, 'proc') }), reg = status => writeFileSync(join(home, '.claude/sessions/7.json'), JSON.stringify({ pid: 7, sessionId: W, cwd: '/w', name: 'w', status }));
  const line = (type, sec, more = {}) => appendFileSync(join(dir, `${W}.jsonl`), JSON.stringify({ type, timestamp: new Date(t0 + sec * 1000).toISOString(), ...more }) + '\n'), over = sec => line('system', sec, { subtype: 'turn_duration' });
  const now = () => [c.status(s), c.turnedBack(s, t0)];
  mkdirSync(join(home, 'proc/7'), { recursive: true }); writeFileSync(join(home, 'proc/7/stat'), '7 (claude) S');
  reg('busy'); assert.deepEqual(now(), ['busy', null], 'no transcript yet');
  line('user', -9); line('assistant', -1); line('assistant', 1); assert.deepEqual(now(), ['busy', null]);
  line('user', 2, { isSidechain: true }); line('system', 2, { subtype: 'stop_hook_summary' }); assert.deepEqual(now(), ['busy', null]);
  over(3); line('attachment', 4); assert.deepEqual(now(), ['shell', false]); assert.equal(c.sessions().sessions[0].reg.status, 'shell');
  line('user', 5); assert.deepEqual(now(), ['busy', false], 'the next prompt'); assert.equal(c.turnedBack(s, t0 + 4000), true, 'sent back');
  over(9); reg('waiting'); assert.equal(c.status(s), 'waiting'); reg('idle'); assert.equal(c.status(s), 'idle');
});
test('Escape pressed at the PC: it does not wait for ever', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); d.world.sessions[0].status = 'idle';
  await d.desk.tick(); d.later(11_000); await d.desk.tick(); assert.match(d.said().speech, /stopped before it answered/); assert.equal(await d.ask('Try again'), 'Sent to website.');
});
test('a ten minute task: one progress note, then the answer', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it');
  for (let i = 0; i < 60; i++) { d.later(10_000); await d.desk.tick(); }
  assert.deepEqual(d.out.filter(o => o.topic === 'announce').map(o => o.speech), ['Website is still working on it.']);
  assert.match((await d.finish(W, 'Spoken: Done at last.')).speech, /Done at last/);
});
test('an answer that is ready while Home Assistant is away is spoken when it is back', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); const id = d.marks.get(W).id;
  d.world.sessions[0].status = 'idle'; d.world.events.push({ type: 'stop', session: W, id, at: d.now(), text: 'Spoken: Done.' });
  d.desk.onConnection(false); await d.desk.tick(); assert.equal(d.said(), undefined); assert.equal(d.world.events.length, 1);
  d.desk.onConnection(true); d.later(30_000); await d.desk.tick(); await d.settle(); assert.equal(d.said().speech, 'Website. Done.');
});
test('a restart remembers the choice and who asked', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate it'); const id = d.marks.get(W).id;
  const saved = { selected: W, asked: { [W]: { id, origin: { key: 'kitchen' }, request: 'r', at: d.now(), seen: true } }, follows: { [W]: { key: 'kitchen' } } };
  const e = setup({ saved }); await e.desk.onEvent({ type: 'stop', session: W, id, at: e.now(), text: 'Spoken: Still here.' }); assert.deepEqual([e.said().speech, e.said().origin.key], ['Website. Still here.', 'kitchen']);
});
const kinds = async notify => { const d = setup({ control: { notify } }); await d.ask('switch to website'); const ack = await d.ask('Investigate it'); await d.desk.tick(); Object.assign(d.world.sessions[0], { status: 'waiting' }); await d.desk.tick(); const w = d.said()?.speak; const last = await d.finish(W, 'Spoken: x.'), f = last?.kind === 'finished' && last.speak; return { ack, w: !!w, f: !!f }; };
test('notification choices', async () => {
  assert.deepEqual(await kinds('all').then(k => [k.w, k.f]), [true, true]); assert.deepEqual(await kinds('finished').then(k => [k.w, k.f]), [false, true]);
  assert.deepEqual(await kinds('attention').then(k => [k.w, k.f]), [true, false]); const s = await kinds('silent'); assert.deepEqual([s.w, s.f], [false, false]); assert.match(s.ack, /Announcements are off/);
});
test('quiet hours, across midnight too', async () => {
  for (const [from, to, speak] of [['13:00', '15:00', false], ['22:00', '07:00', true], ['13:30:00', '07:00:00', false], ['00:00', '00:00', true]]) {
    const d = setup({ control: { quietFrom: from, quietTo: to } }); await d.ask('switch to website'); await d.ask('Investigate it'); assert.equal((await d.finish(W, 'Spoken: x.')).speak, speak, `${from} to ${to}`);
  }
});
test('only sessions the user spoke to are announced, unless every session is on', async () => {
  const d = setup(); d.world.sessions[1].status = 'idle'; await d.desk.onEvent({ type: 'stop', session: M, id: null, at: d.now(), text: 'Done.' }); assert.equal(d.said(), undefined); assert.ok(!d.world.all);
  d.later(1, false); d.beat({ everySession: true }); assert.equal(d.world.all, true); await d.desk.onEvent({ type: 'stop', session: M, id: null, at: d.now(), text: 'Done.' }); assert.equal(d.said().speech, 'Menu finished. Done.');
});
const LONG = `${Array.from({ length: 70 }, (_, i) => `This is sentence ${i} of the long answer.`).join(' ')} And the last word is pineapple.`;
test('a long answer is read to its last sentence, in pieces, and the screen has the words of the piece that is spoken', async () => {
  const d = setup(); d.world.speaks = false; await d.ask('switch to website'); await d.ask('Tell me everything'); d.shown.length = 0;
  const a = await d.finish(W, `${LONG}\n\nSpoken: A short version.`); assert.ok(LONG.length > 2500); assert.equal(a.speech, `Website. ${LONG}`); assert.equal(a.pieces.join(' '), a.speech); assert.ok(a.pieces.length > 10 && a.pieces.every(p => p.length <= 220 && p.endsWith('.')));
  assert.deepEqual(d.shown, [], 'nothing is spoken yet'); await d.begins(a.reading, 0, 12); await d.begins(a.reading, 0); await d.begins(a.reading, 1); await d.begins('another', 2); await d.begins(a.reading, 99); assert.deepEqual(d.shown.map(x => x[1]), a.pieces.slice(0, 2));
  await d.begins(a.reading, a.pieces.length - 1); assert.equal(d.shown.at(-1)[1], a.pieces.slice(2).join(' '), 'an Echo that took the rest in one go');
});
test('a job that ends later under their question is read whole too, a turn the user typed only to its first sentences', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Tell me everything'); const { id } = d.marks.get(W); await d.finish(W, 'It is running.');
  await d.desk.onEvent({ type: 'stop', session: W, id, at: d.now(), text: LONG }); assert.match(d.said().speech, /^Website finished\. This.*pineapple\.$/);
  await d.desk.onEvent({ type: 'stop', session: W, id: null, at: d.now(), text: LONG }); assert.ok(d.said().speech.length < 400);
});
test('reading the last answer: all of it, on the Echo that asked, and without the microphone', async () => {
  const d = setup({ control: { notify: 'silent' } }); await d.ask('switch to website'); d.world.answers[W] = `${LONG}\nSpoken: Short one.`;
  for (const words of ['Read your last response', 'Full response']) { const r = await d.send({ text: words }); assert.deepEqual([r.silent, r.listen, r.speech], [true, false, 'Reading out what website said.']); assert.deepEqual([d.said().speech, d.said().speak, d.said().origin.key], [LONG, true, 'kitchen']); }
  assert.equal(await d.ask('Read your last response', 'app:sam'), LONG); assert.equal(d.sent.length, 0);
});
test('their finger on the words, or Voice off, ends a reading', async () => {
  const d = setup(); d.world.speaks = false; await d.ask('switch to website'); await d.ask('Tell me everything'); const a = await d.finish(W, LONG); await d.desk.onTap({ do: 'hush', age: 40 }); assert.deepEqual([d.said().kind, d.said().speech], ['hush', undefined]);
  d.later(5, false); d.beat({ enabled: false }); d.later(5, false); d.beat({ enabled: true }); const n = d.shown.length; await d.begins(a.reading, 3); assert.equal(d.shown.length, n);
});
test('stop: one Escape, and honest when it cannot', async () => {
  const d = setup(); await d.ask('switch to website'); assert.match(await d.ask('Stop the current task'), /not working on anything/); d.world.sessions[0].status = 'busy'; assert.equal(await d.ask('Stop the current task'), 'Stopped website.');
  assert.equal(d.did.filter(x => x === 'escape').length, 1); d.world.sessions[0].status = 'busy'; d.world.stop = 'not-tmux'; assert.match(await d.ask('stop'), /can't stop website from here/);
});
test('resume: reopens by name, then says when it is ready', async () => {
  const d = setup({ past: [{ id: OLD, name: 'kitchen-remodel', repo: 'r', root: '.claude', cwd: '/x' }] });
  assert.match(await d.ask('Resume the kitchen remodel session'), /^Reopening kitchen remodel, in normal permission mode/); assert.ok(d.did.includes(`resume ${OLD}`));
  d.world.sessions.push({ id: OLD, name: 'kitchen-remodel', status: 'idle' }); await d.desk.tick(); assert.equal(d.said().speech, 'Kitchen remodel is ready.'); assert.equal(await d.ask('What is left to do'), 'Sent to kitchen remodel.');
  assert.match(await d.ask('Resume the menu session'), /already open/); assert.match(await d.ask('Resume the garage session'), /no past session/);
});
test('"resume" inside an ordinary request is still a prompt', async () => { const d = setup(); await d.ask('switch to website'); assert.equal(await d.ask('Resume work on the login page'), 'Sent to website.'); });
test('without a session list nothing is sent', async () => { const d = setup(); await d.ask('switch to website'); d.world.fresh = false; assert.match(await d.ask('Investigate it'), /no Claude Code sessions folder.*nothing was sent/); });
test('the list says who is doing what', async () => {
  const d = setup(); d.world.sessions[0].status = 'busy'; await d.ask('switch to menu');
  assert.equal(await d.ask('What sessions are running?'), '2 sessions. Website is working. Menu is idle. You are on menu.');
});
test('the journal never holds what was said', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Investigate the zebra tests'); await d.finish(W, 'Spoken: The zebra is wrong.'); assert.ok(d.logs.length); assert.doesNotMatch(d.logs.join('\n'), /zebra/i);
});

const RUNS = () => [{ id: W, name: 'website', status: 'idle' }, { id: R1, name: 'nightly-build 2026-12-28', status: 'idle' }, { id: OLD, name: 'nightly-build-fixes', status: 'idle' }];
test('the usual session: the newest of that name without choosing it, a chosen one for as long as the user speaks to it, then the usual one again', async () => {
  const d = setup({ sessions: RUNS(), usual: 'nightly-build' }), sentTo = () => d.sent.at(-1).to; let n = 0;
  const say = async (text, id) => { await d.ask(text); assert.equal(sentTo(), id, text); await d.finish(id, 'Spoken: Fine.'); assert.equal(d.sent.length, ++n); };
  await say('Check the mail', R1);
  d.world.sessions.push({ id: R2, name: 'nightly-build 2026-12-29', status: 'idle' }); d.world.unguarded.add(R2);
  d.later(31 * 60_000); await say('Check it again', R1);                    // today's has not checked in yet
  d.world.unguarded.clear(); d.later(31 * 60_000); await say('Check it once more', R2);
  await say('Tell website to run the tests', W); d.later(20 * 60_000); await say('Run them again', W); d.later(20 * 60_000); await say('And once more', W);
  d.later(31 * 60_000); d.desk.state(true); assert.equal(d.out.at(-1).selected, R2); await say('Check the mail', R2);
});
test('the usual session: a chosen one that ends while the user uses it is not swapped for another; one with a request still open is kept', async () => {
  const d = setup({ sessions: RUNS(), usual: 'nightly-build' }); await d.ask('Tell website to run the tests'); d.later(40 * 60_000);
  assert.match(await d.ask('What are you working on?'), /^Website/); await d.finish(W, 'Spoken: Done.');
  d.world.sessions.shift(); assert.match(await d.ask('Delete the old ones'), /session you were using has ended/); assert.equal(d.sent.length, 1);
  const none = setup({ usual: 'nightly-build' }); assert.match(await none.ask('Run the tests'), /^Which session/);
});
const checked = async (more = {}) => {
  const d = setup({ control: { mode: 'act' }, ...more }); await d.ask('switch to website'); await d.ask('Clean up the old branches');
  const spoken = await d.finish(W, 'I found three.\n\nNeeds yes: delete\nSpoken: Delete the three merged branches?'); return { ...d, spoken };
};
test('speech to text sometimes hears the wake word twice around a short word: it is still a yes, a no or a stop', async () => {
  const yes = await checked(); assert.equal(await yes.ask('Yes Computer'), 'Sent to website.'); assert.deepEqual(yes.marks.get(W).sure, ['delete']);
  for (const no of ['No computer', 'No, computer.', 'Stop Computer']) { const d = await checked(); assert.equal(await d.ask(no), 'Okay, that was not done.', no); assert.equal(d.marks.get(W).sure, undefined); }
});
test('what cannot be undone waits: the question, a yes from that Echo, and that yes covers only what was asked, once', async () => {
  const d = await checked(); assert.equal(d.spoken.speech, 'Website. I found three. Delete the three merged branches? Wake me, then say yes or no.'); assert.doesNotMatch(d.spoken.speech, /computer/i); assert.match(d.shown.at(-1)[2], /^[0-9a-f]{8}$/);
  assert.deepEqual([d.spoken.pieces.at(-1), d.shown.at(-1)[1]], ['Delete the three merged branches? Wake me, then say yes or no.', 'Website. Delete the three merged branches?']); assert.equal(d.marks.get(W).sure, undefined);
  assert.equal(await d.ask('Yes.'), 'Sent to website.'); assert.deepEqual(d.marks.get(W).sure, ['delete']); assert.match(d.sent.at(-1).text, /\] Yes, go ahead with exactly/);
  await d.finish(W, 'Spoken: Deleted.'); assert.equal(d.marks.get(W).sure, undefined);
  await d.ask('yes'); assert.equal(d.marks.get(W).sure, undefined, 'nothing is waiting any more: it is a prompt like any other');
});
test('a yes counts only as a plain yes, in time, from the Echo that was asked', async () => {
  for (const no of ['No', 'Never mind', 'stop', "No, don't do it"]) { const d = await checked(); assert.equal(await d.ask(no), 'Okay, that was not done.', no); assert.equal(d.sent.length, 1); await d.ask('yes'); assert.equal(d.marks.get(W).sure, undefined); }
  for (const other of ['Yes, but keep the second one', 'Yesterday was fine', 'Delete them']) { const d = await checked(); await d.ask(other); assert.equal(d.sent.length, 2, other); assert.equal(d.marks.get(W).sure, undefined, other); }
  const late = await checked(); late.later(6 * 60_000); await late.ask('yes'); assert.equal(late.marks.get(W).sure, undefined);
  const elsewhere = await checked(); await elsewhere.ask('yes', 'bedroom'); assert.equal(elsewhere.marks.get(W).sure, undefined);
  const off = await checked(); off.later(1000, false); off.beat({ enabled: false }); off.later(1000, false); off.beat({ enabled: true }); await off.ask('yes'); assert.equal(off.marks.get(W).sure, undefined);
  const again = await checked(); assert.match(await again.ask('Read your last response'), /not said anything|./); assert.equal(await again.ask('Yes, go ahead'), 'Sent to website.'); assert.deepEqual(again.marks.get(W).sure, ['delete']);
  const asks = setup({ control: { mode: 'supervised' } }); await asks.ask('switch to website'); await asks.ask('Clean up'); assert.doesNotMatch((await asks.finish(W, 'Needs yes: delete\nSpoken: Delete them?')).speech, /yes or no/);
});
test('a question at the end of a long answer: no yes counts before it is spoken, and none after the user has gone on', async () => {
  const long = async () => { const d = setup({ control: { mode: 'act' } }); d.world.speaks = false; await d.ask('switch to website'); await d.ask('Clean up'); const a = await d.finish(W, `${LONG}\n\nNeeds yes: delete\nSpoken: Delete them?`), last = a.pieces.length - 1; assert.equal(a.pieces[last], 'Delete them? Wake me, then say yes or no.'); return { d, a, last }; };
  const x = await long(); await x.d.begins(x.a.reading, x.last - 1); await x.d.ask('yes'); assert.equal(x.d.marks.get(W).sure, undefined); await x.d.begins(x.a.reading, x.last); assert.equal(x.d.shown.at(-1)[2], undefined, 'their new request closed it');
  const y = await long(); await y.d.begins(y.a.reading, y.last - 1); y.d.later(6 * 60_000); await y.d.begins(y.a.reading, y.last); assert.match(y.d.shown.at(-1)[2], /^[0-9a-f]{8}$/); await y.d.ask('yes'); assert.deepEqual(y.d.marks.get(W).sure, ['delete']);
});
test('a yes is to the last thing asked: not after the user has typed something else there', async () => {
  const d = await checked(); await d.desk.onEvent({ type: 'stop', session: W, id: null, at: d.now(), text: 'Spoken: Shall I push it?' }); await d.ask('yes'); assert.equal(d.sent.length, 2); assert.equal(d.marks.get(W).sure, undefined);
});
test('a yes after the user has heard something else: the question is read out again first', async () => {
  const d = await checked(); await d.ask('Tell menu to run the tests'); await d.finish(M, 'Spoken: They pass. Shall I also run the slow ones?'); const n = d.sent.length;
  assert.equal(await d.ask('yes'), 'Website asked: Delete the three merged branches? If you mean that, wake me and say yes once more.'); assert.equal(d.sent.length, n);
  assert.equal(await d.ask('yes'), 'Sent to website.'); assert.deepEqual([d.sent.at(-1).to, d.marks.get(W).sure], [W, ['delete']]);
});
test('a yes is not kept for later, and does not outlive a task that was stopped', async () => {
  const d = await checked(); d.world.sessions[0].status = 'busy'; assert.equal(await d.ask('yes'), 'Website is busy with something else, so your yes was not sent.'); d.world.sessions[0].status = 'idle'; d.later(2000); await d.desk.tick(); assert.equal(d.sent.length, 1);
  await d.ask('yes'); assert.deepEqual(d.marks.get(W).sure, ['delete']); await d.ask('Stop the current task'); assert.equal(d.marks.get(W).sure, undefined);
  const e = await checked(); await e.ask('yes'); e.world.sessions[0].status = 'idle'; for (let i = 0; i < 3; i++) { await e.desk.tick(); e.later(8000); } await e.desk.tick(); assert.match(e.said().speech, /was stopped before it answered/); assert.equal(e.marks.get(W).sure, undefined);
});
test('a question the user did not hear cannot be answered; read out, it can', async () => {
  const d = await checked({ control: { mode: 'act', quietFrom: '13:00', quietTo: '15:00' } }); await d.ask('yes'); assert.equal(d.marks.get(W).sure, undefined);
  const e = await checked({ control: { mode: 'act', quietFrom: '13:00', quietTo: '15:00' } }); e.world.answers[W] = 'Needs yes: delete\nSpoken: Delete the three merged branches?';
  await e.ask('Read your last response'); assert.equal(e.said().speech, 'Delete the three merged branches? Wake me, then say yes or no.'); await e.ask('yes'); assert.deepEqual(e.marks.get(W).sure, ['delete']);
  const f = await checked({ control: { mode: 'act', notify: 'attention' } }); assert.equal(f.spoken.speak, true); await f.ask('yes'); assert.deepEqual(f.marks.get(W).sure, ['delete']);
});
test('a question at the end of a turn the user did not ask for by voice: the user hears it, and their yes counts', async () => {
  const d = await checked(); await d.ask('no'); d.marks.delete(W); const q = 'Two old folders are left.\n\nNeeds yes: delete\nSpoken: Delete the two old folders?', a = await d.finish(W, q);
  assert.equal(a.speech, 'Website finished. Two old folders are left. Delete the two old folders? Wake me, then say yes or no.'); assert.equal(await d.ask('Yes.'), 'Sent to website.'); assert.deepEqual(d.marks.get(W).sure, ['delete']);
  const e = await checked({ control: { mode: 'supervised' } }); e.marks.delete(W); assert.doesNotMatch((await e.finish(W, q)).speech, /yes or no/);
  const f = setup({ control: { mode: 'act', everySession: true } }); await f.ask('switch to website'); await f.finish(W, q); await f.ask('yes'); assert.equal(f.marks.get(W)?.sure, undefined, 'never spoken to: only news');
});
test('a yes that comes too late, or after a restart, is not sent on as a prompt that allows nothing: the user hears the question again', async () => {
  const d = await checked(), n = d.sent.length; d.world.answers[W] = 'I found three.\n\nNeeds yes: delete\nSpoken: Delete the three merged branches?'; d.later(6 * 60_000);
  await d.ask('Yes'); assert.equal(d.sent.length, n); assert.equal(d.said().speech, 'Delete the three merged branches? Wake me, then say yes or no.'); await d.ask('Yes'); assert.deepEqual(d.marks.get(W).sure, ['delete']);
  const e = await checked(); e.later(6 * 60_000); e.world.answers[W] = 'All three are deleted.'; await e.ask('yes'); assert.equal(e.marks.get(W).sure, undefined); assert.match(e.sent.at(-1).text, /\] Yes$/i);
});
test('"stop the current task" still stops one while a question waits', async () => {
  const d = await checked(); await d.ask('Tell menu to rebuild everything'); assert.equal(await d.ask('Stop the current task'), 'Stopped menu.'); assert.equal(await d.ask('stop'), 'Okay, that was not done.');
});
test('the usual session: the answer to a question that came after a long task goes to that session', async () => {
  const d = setup({ sessions: RUNS(), usual: 'nightly-build' }); await d.ask('Tell website to run the tests'); d.later(40 * 60_000); await d.finish(W, 'Spoken: Which one, the first or the second?'); assert.equal(await d.ask('The second one, and commit it'), 'Sent to website.');
});
test('an answer of the usual session begins with the answer; every other session says its name first', async () => {
  const d = setup({ sessions: RUNS(), usual: 'nightly-build' }); await d.ask('Investigate it'); await d.finish(R1, 'Spoken: The build is green.'); assert.equal(d.said().speech, 'The build is green.');
  await d.ask('Tell website to run the tests'); await d.finish(W, 'Spoken: The build is green.'); assert.equal(d.said().speech, 'Website. The build is green.');
  const none = setup({ sessions: RUNS() }); await none.ask('Tell website to run the tests'); await none.finish(W, 'Spoken: Done.'); assert.equal(none.said().speech, 'Website. Done.');
});
test('to the usual session it says a short "On it", not always the same, and shows where it went; to another one it says that', async () => {
  const d = setup({ sessions: RUNS(), usual: 'nightly-build' }), last = () => d.out.filter(o => o.topic === 'reply').at(-1);
  assert.equal(await d.ask('Investigate it'), 'On it.'); assert.deepEqual([last().silent, last().pending, last().shown], [undefined, true, undefined]); assert.match(d.shown.at(-1)[1], /^Sent to nightly build/);
  await d.ask('And this too'); assert.match(last().speech, /is busy/); assert.equal(last().silent, undefined);
  await d.ask('Tell website to run the tests'); assert.equal(last().speech, 'Sent to website.');
  await d.finish(R1, 'Spoken: Done.'); await d.desk.tick(); await d.finish(R1, 'Spoken: Done.'); await d.ask('Tell nightly build to go on'); assert.equal(last().speech, 'Got it.');
  const e = setup({ sessions: RUNS(), usual: 'nightly-build', control: { notify: 'silent' } }); await e.ask('Investigate it'); assert.match(e.out.filter(o => o.topic === 'reply').at(-1).speech, /Announcements are off/); assert.equal(e.out.filter(o => o.topic === 'reply').at(-1).silent, undefined);
  const f = setup(); await f.ask('switch to website'); await f.ask('Investigate it'); assert.equal(f.out.filter(o => o.topic === 'reply').at(-1).silent, undefined);
});
test('what is spoken says which of their requests it is about: a new one, its answer, the question the user says yes to; a command is about none', async () => {
  const d = setup({ control: { mode: 'act' } }); await d.ask('switch to website'); assert.equal(d.about.at(-1), undefined); await d.ask('Water the garden'); assert.equal(d.about.at(-1), 1); await d.finish(W, 'Spoken: Done.'); await d.settle(); assert.equal(d.about.at(-1), 1);
  await d.ask('Clean up the branches'); await d.finish(W, 'Needs yes: delete\nSpoken: Delete the three merged branches?'); await d.settle(); await d.ask('yes'); assert.equal(d.about.at(-1), 2); await d.ask('What sessions are running?'); assert.equal(d.about.at(-1), undefined);
});
test('one stray word is not a request, unless it answers something', async () => {
  const d = setup(); await d.ask('switch to website');
  assert.equal(await d.ask('Done.'), 'I only heard the word Done, so nothing was sent.'); assert.equal(await d.ask('Computer'), 'I only heard the word PC, so nothing was sent.'); assert.equal(d.sent.length, 0);
  await d.ask('Which one is next?'); await d.finish(W, 'Spoken: Payroll or website?'); assert.equal(await d.ask('Payroll'), 'Sent to website.');
  await d.finish(W, 'Spoken: Fine.'); assert.equal(await d.ask('Continue'), 'Sent to website.'); assert.equal(d.sent.length, 3);
});
test('a video on the Show: it hears its own sound, so only what steers it gets through; on pause the user can ask', async () => {
  let state = 'gone'; const did = [], video = { state: () => state, start: () => { did.push('start'); state = 'on'; return true; }, steer: (what, n) => { did.push(n ? `${what} ${n}` : what); if (what === 'stop') state = 'gone'; if (what === 'pause') state = 'paused'; if (what === 'play') state = 'on'; } };
  const d = setup({ video, control: { mode: 'act' } }); await d.ask('switch to website'); const shown = d.shown.length;
  assert.equal(await d.ask('Play the latest video'), 'Here is the latest video.'); assert.match(await d.ask('Delete the old branches'), /^That may have been the video, so nothing was sent/);
  for (const t of ['Rewind', 'Fast forward 30 seconds', 'pause the video']) assert.equal(await d.ask(t), 'Okay.', t); assert.equal(d.sent.length, 0); assert.equal(d.shown.length, shown + 2, 'steering it puts nothing over it');
  await d.ask('How is the build?'); assert.equal(d.sent.length, 1); await d.ask('continue'); assert.equal(d.sent.length, 1);
  assert.equal(await d.ask('Stop the video'), 'Stopped the video.'); assert.deepEqual(did, ['start', 'back 15', 'ahead 30', 'pause', 'play', 'stop']);
  assert.equal(await setup().ask('play the video'), 'There is no video yet.');
  const wants = [], e = setup({ video: { state: () => 'held', start: c => { wants.push([c.day, c.part]); return c.day === 'monday' ? '' : 'the night video from yesterday'; }, steer() {}, open: page => { wants.push(page); return true; } } });
  assert.equal(await e.ask("Play yesterday's night video"), 'Here is the night video from yesterday.'); assert.equal(await e.ask('play the video from Monday'), 'I have no such video.'); const n = e.shown.length;
  assert.equal(await e.ask('Show my sessions'), 'Here are your sessions.'); await e.ask('show my past videos'); assert.deepEqual(wants, [['yesterday', 'night'], ['monday', undefined], 'sessions', 'past']); assert.equal(e.shown.length, n, 'the page is the answer');
});
test('a tap while the user speaks pauses what plays here, once; with nothing to pause it ends the listening, and never another one', async () => {
  let says = { paused: 1, playing: 1 }; const did = [], media = { ready: () => did.push('ready'), rest: () => did.push('rest'), pause: async () => { did.push('pause'); if (says instanceof Error) throw says; return says; } };
  const d = setup({ media }), ear = (state, o) => d.desk.onEar({ ts: d.now(), key: 'assist_satellite.show', state, ...o }), tap = (age = 5) => d.desk.onTap({ do: 'pause', age }), ends = () => d.out.filter(o => o.kind === 'enough').map(({ since, speech }) => [since, speech]);
  const listen = () => { d.later(1000); ear('listening'); const t = d.now(); did.length = 0; d.later(1000); return t; };
  await tap(); assert.deepEqual([did, ends()], [[], []], 'nobody is listened to');
  d.later(10); ear('listening'); assert.deepEqual(did, ['ready']); did.length = 0; d.later(1000); await tap(1500); assert.deepEqual(did, [], 'older than this request');
  await Promise.all([tap(), tap()]); await tap(); assert.deepEqual([did, ends()], [['pause'], []], 'it is quiet now: the user may speak on');
  ear('processing'); assert.equal(did.at(-1), 'rest'); did.length = 0; await tap(); assert.deepEqual([did, ends()], [[], []], 'too late');
  const want = []; for (says of [{ paused: 0, playing: 0 }, { paused: 1, playing: 2 }, null, new Error('zebra')]) { want.push([listen(), undefined]); await tap(); await tap(); assert.deepEqual([did, ends()], [['pause'], want]); }
  says = { paused: 0, playing: 0 }; listen(); const late = tap(); ear('processing'); await late; assert.deepEqual(ends(), want, 'the request ended by itself meanwhile');
  listen(); const other = tap(); ear('processing'); d.later(10); ear('listening'); await other; assert.deepEqual(ends(), want, 'and this is the next one');
  listen(); d.later(10, false); d.beat({ enabled: false }); d.later(10, false); did.length = 0; await tap(); assert.deepEqual([did, ends()], [[], want], 'Voice is off'); assert.doesNotMatch(d.logs.join(), /zebra/); assert.equal(d.sent.length, 0);
});
test('Rachel on the Show: what the Echo does, then that a session is at work, then rest', async () => {
  const looks = []; const d = setup({ mood: (m, aside) => looks.push(aside ? `${m}, aside` : m) }), ear = (state, ts = d.now()) => d.desk.onEar({ ts, key: 'assist_satellite.show', state });
  await d.ask('switch to website'); d.later(10); ear('listening'); d.later(10); ear('processing'); await d.ask('Run the tests'); d.later(10); ear('responding'); d.later(10); ear('idle'); await d.finish(W, 'Spoken: Fine.'); await d.desk.tick();
  assert.deepEqual(looks.filter(x => x !== 'resting' || looks.indexOf(x) === looks.length - 1 || true).slice(-5), ['listening', 'thinking', 'speaking', 'thinking, aside', 'resting']);
  ear('listening', d.now() - 60_000); assert.equal(looks.at(-1), 'resting', 'an old one'); d.later(10, false); d.beat({ enabled: false }); d.later(10, false); ear('listening'); assert.equal(looks.at(-1), 'resting', 'switched off');
});

const HERE = 'assist_satellite.show';
test('an answer that waits for the headset: the Show says only that, not a word of it, until it is spoken', async () => {
  const d = setup(); await d.ask('Switch to website'); await d.ask('Read the secret.', 'assist_satellite.headset'); d.world.speaks = false;
  const a = await d.finish(W, 'The word is marmalade.'), all = () => JSON.stringify([d.lists.at(-1), d.shown.at(-1)]);
  d.desk.onEar({ ts: d.now(), key: 'assist_satellite.headset', state: 'waits', reading: a.reading }); assert.match(JSON.stringify(d.shown.at(-1)), /An answer waits for your headset\./); assert.doesNotMatch(JSON.stringify(d.shown.at(-1)), /marmalade|website/i);
  for (const _ of [1, 2]) { d.later(40_000); await d.desk.tick(); } await d.turns(); assert.equal(d.lists.at(-1)[0].state, 'done'); assert.doesNotMatch(all(), /marmalade/i); assert.match(JSON.stringify(d.lists.at(-1)), /An answer waits/);
  d.later(1000); d.begins(a.reading, 0); await d.turns(); assert.match(JSON.stringify(d.shown.at(-1)), /marmalade/);
  // It goes in the middle of that piece, and is back: the same piece once more, and nothing for a third time
  d.desk.onEar({ ts: d.now(), key: 'assist_satellite.headset', state: 'waits', reading: a.reading }); await d.turns(); assert.doesNotMatch(all(), /marmalade/i); d.begins(a.reading, 0); await d.turns(); assert.match(JSON.stringify(d.shown.at(-1)), /marmalade/); const n = d.shown.length; d.begins(a.reading, 0); assert.equal(d.shown.length, n);
  d.quiet('kitchen'); await d.turns(); assert.match(JSON.stringify(d.lists.at(-1)), /marmalade/);
});
const tapped = (more = {}) => { const d = setup({ control: { mode: 'act' }, ...more }); d.desk.onEar({ ts: d.now(), key: HERE, state: 'idle' }); return d; };
test('the board: every session with what can be done there, cleaned, and what it said only after the user looked', async () => {
  const d = tapped({ sessions: [{ id: W, name: 'website', status: 'idle', since: 1798600000.5, doing: 'use the key sk-abcdefgh12345678 in /home/x/y/z.txt', ctx: 140000, ctxMax: 1000000, model: 'opus 5.6', branch: 'main' }, { id: M, name: 'menu', status: 'busy', tool: 'Bash' }, { id: R1, name: 'payroll', status: 'waiting', waitingFor: 'permission prompt' }, { id: OLD, name: 'old', status: 'idle' }] });
  d.world.unguarded.add(OLD); d.world.answers[W] = 'Done.\n\nSpoken: The token is abcdef and it works.'; await d.desk.tick(); const [w, m, p, o] = d.boards.at(-1).sessions;
  assert.deepEqual([w.name, w.state, w.since, w.used, w.said, w.chosen], ['Website', 'idle', 1798600000500, 14, '', false]); assert.doesNotMatch(w.asked, /sk-|home|txt/); assert.equal(d.boards.at(-1).voice, true); assert.equal(d.boards.at(-1).closed, null);
  assert.deepEqual([w, m, p, o].map(s => s.can.join(' ')), ['choose read go where need tell', 'choose read stop tell', 'choose read tell', 'read']);
  assert.deepEqual([m.state, m.doing, p.state, p.doing], ['working', 'running a command', 'waiting', 'wants permission']);
  const n = d.boards.length; await d.desk.tick(); assert.equal(d.boards.length, n, 'nothing new, nothing sent'); d.later(31_000); await d.desk.tick(); assert.equal(d.boards.length, n + 1, 'but every half minute');
  await d.desk.onTap({ do: 'look', age: 20 }); await d.settle(); assert.match(d.row1(W).said, /Done/); d.later(11 * 60_000); await d.desk.tick(); assert.equal(d.row1(W).said, '');
});
test('a tap: choose, a fixed request with the guard down first, and the answer comes to the Show the user touched', async () => {
  const d = tapped(); assert.equal(await d.tap('choose', M), 'What you say next goes to menu.'); assert.equal(d.row1(M).chosen, true); assert.ok(!d.row1(M).can.includes('choose')); await d.ask('Run the tests'); assert.equal(d.sent.at(-1).to, M);
  assert.equal(await d.tap('where', W), 'Sent to website.'); assert.match(d.sent.at(-1).text, /^\[Talk It Done voice [0-9a-f]{16}\] Where are we\?/); assert.equal(d.sent.at(-1).to, W); assert.match(d.did.slice(-3).join(' | '), /^follow .* \| mark [0-9a-f]{16} \| send$/);
  assert.equal(d.row1(W).yours, true); assert.deepEqual(d.row1(W).can, ['read', 'stop']);
  const a = await d.finish(W, 'Spoken: Half done.'); assert.deepEqual([a.speech, a.origin.key, a.speak], ['Where are we, on website: Half done.', HERE, true]);
});
test('a tap that may not be: voice off, too old, unknown words, a session that is gone, a thing it cannot do now, a trembling finger', async () => {
  const d = tapped(); await d.desk.onTap({ do: 'go', id: W, age: 11_000 }); await d.desk.onTap({ do: 'go', id: W }); assert.equal(d.sent.length, 0);
  assert.equal(await d.tap('erase', W), 'Website has moved on, so nothing was done.'); assert.equal(await d.tap('stop', W), 'Website has moved on, so nothing was done.'); assert.equal(await d.tap('go', R2), 'That session has ended, so nothing was done.');
  assert.equal(await d.tap('__proto__', W), 'Website has moved on, so nothing was done.'); d.world.unguarded.add(M); assert.equal(await d.tap('go', M), 'Menu has moved on, so nothing was done.'); assert.equal(d.sent.length, 0);
  await Promise.all([1, 2, 3].map(() => d.desk.onTap({ do: 'go', id: W, age: 5 }))); assert.equal(d.sent.length, 1);
  d.world.unguarded.clear(); await Promise.all([1, 2].map(() => d.desk.onTap({ do: 'tell', id: M, age: 5 }))); assert.equal(d.row1(M).tell, true, 'one touch, not on and off again');
  d.world.fresh = false; assert.match(await d.tap('go', W), /no Claude Code sessions folder/); d.world.fresh = true;
  d.later(1000, false); d.beat({ enabled: false }); d.world.sessions[0].status = 'idle'; assert.equal(await d.tap('choose', M), 'Voice is off, so nothing was done.'); assert.equal(d.boards.at(-1).voice, false); assert.equal(d.sent.length, 1);
});
test('their finger on yes: only to the question the user had in front of the user, and once', async () => {
  const d = await checked(), n = d.shown.at(-1)[2]; await d.desk.tick(); assert.deepEqual([d.row1(W).ask, d.row1(W).can.slice(-2)], [{ n, text: 'Delete the three merged branches?' }, ['yes', 'no']]);
  assert.match(await d.tap('yes', W, 'deadbeef'), /no longer open/); assert.match(await d.tap('yes'), /no longer open/); assert.equal(d.sent.length, 1);
  assert.equal(await d.tap('yes', undefined, n), 'Sent to website.'); assert.deepEqual(d.marks.get(W).sure, ['delete']); assert.deepEqual(d.shown.at(-1), [null, 'Sent to website.']);
  await d.finish(W, 'Spoken: Deleted.'); assert.equal(d.marks.get(W).sure, undefined); assert.match(await d.tap('yes', undefined, n), /no longer open/); assert.equal(d.sent.length, 2);
  const e = await checked(); assert.equal(await e.tap('no', W, e.shown.at(-1)[2]), 'Okay, that was not done.'); assert.deepEqual(e.shown.at(-1), [null, null]); assert.equal(e.sent.length, 1); await e.ask('yes'); assert.equal(e.marks.get(W).sure, undefined);
  const late = await checked(), m = late.shown.at(-1)[2]; late.later(6 * 60_000); assert.match(await late.tap('yes', undefined, m), /no longer open/);
});
test('a tap reads out, stops, drops a request that waits, tells or keeps quiet, and reopens a closed one', async () => {
  const d = tapped({ past: [{ id: OLD, name: 'payroll', repo: 'r', at: 5 }] }); d.world.answers[W] = 'Spoken: All tests pass.';
  assert.equal(await d.tap('read', W), 'Reading out what website said.'); assert.deepEqual([d.said().speech, d.said().origin.key, d.said().speak], ['All tests pass.', HERE, true]); assert.deepEqual(d.shown.at(-1), [null, 'All tests pass.']);
  d.world.answers[W] = 'Needs yes: delete\nSpoken: Delete the three merged branches?'; await d.tap('read', W); assert.equal(d.shown.at(-1)[1], 'Delete the three merged branches?'); assert.equal(await d.tap('yes', undefined, d.shown.at(-1)[2]), 'Sent to website.'); assert.deepEqual(d.marks.get(W).sure, ['delete']);
  assert.equal(await d.tap('stop', W), 'Stopped website.'); assert.ok(d.did.includes('escape')); assert.equal(d.marks.get(W).sure, undefined);
  d.world.sessions[1].status = 'busy'; await d.ask('Tell menu to run the tests'); await d.desk.tick(); assert.deepEqual([d.row1(M).held, d.row1(M).can.includes('drop')], ['run the tests.', true]); assert.equal(await d.tap('drop', M), 'Dropped your request to menu.');
  d.world.sessions[1].status = 'idle'; d.later(2000); await d.desk.tick(); assert.ok(!d.sent.some(s => s.to === M));
  assert.match(await d.tap('tell', M), /^I'll tell you when menu/); assert.equal(d.row1(M).tell, true); assert.match(await d.tap('tell', M), /^I'll keep quiet/); assert.equal(d.did.at(-1), `unfollow ${M}`); assert.equal(d.row1(M).tell, false);
  assert.match(await d.tap('open', OLD), /not on the list/); await d.desk.onTap({ do: 'closed', age: 3 }); assert.deepEqual(d.boards.at(-1).closed, [{ id: OLD, name: 'Payroll', at: 5, repo: 'r' }]);
  assert.match(await d.tap('open', OLD), /^Reopening payroll, in normal permission mode/); assert.ok(d.did.includes(`resume ${OLD}`));
});
test('a question ends for good: by a no on every Echo, by a later turn in a session the user never spoke to, and by the off switch while it is read', async () => {
  const d = await checked(); d.world.answers[W] = 'Needs yes: delete\nSpoken: Delete the three merged branches?'; d.desk.onEar({ ts: d.now(), key: HERE, state: 'idle' }); await d.tap('read', W);
  assert.match(await d.tap('yes', M, d.shown.at(-1)[2]), /no longer open/, 'not with another session\'s name on it'); assert.equal(await d.tap('no', W, d.shown.at(-1)[2]), 'Okay, that was not done.'); await d.ask('yes'); assert.equal(d.marks.get(W).sure, undefined); assert.equal(d.row1(W).ask, null);
  const e = tapped(); e.world.answers[W] = d.world.answers[W]; await e.tap('read', W); assert.ok(e.did.includes(`follow ${W}`), 'the hook must report what is typed there next'); assert.ok(!e.row1(W).can.includes('tell')); const n = e.shown.at(-1)[2];
  await e.desk.onEvent({ type: 'stop', session: W, id: null, at: e.now(), text: 'Spoken: Shall I push it?' }); assert.match(await e.tap('yes', W, n), /no longer open/); assert.equal(e.sent.length, 0);
  const f = tapped(); f.world.answers[W] = new Promise(r => setTimeout(r, 40, d.world.answers[W])); const reading = f.desk.onTap({ do: 'read', id: W, age: 5 }); await new Promise(r => setTimeout(r, 5)); f.later(10, false); f.beat({ enabled: false }); await reading;
  assert.equal(f.out.filter(o => o.topic === 'announce').length, 0); f.later(10, false); f.beat({ enabled: true }); await f.desk.tick(); assert.equal(f.row1(W).ask, null);
});
test('a tap that reads out another session: a yes to the question before it is asked for once more, and "full response" is about the new one', async () => {
  const d = await checked({ show: 'kitchen' }); d.world.answers[M] = `Spoken: They pass.\n\n${'All is well here. '.repeat(12)}`; await d.tap('read', M); assert.match(await d.ask('yes'), /^Website asked: Delete/); await d.ask('no');
  d.world.answers[W] = `Spoken: Three.\n\n${'This is website. '.repeat(60)}`; await d.ask('switch to website'); await d.ask('full response'); assert.match(d.said().speech, /This is website/); await d.tap('read', M); await d.ask('full response'); assert.match(d.said().speech, /All is well/);
});
test('an open session is not opened twice, one that cannot be read does not hide the others, and no news is promised while announcements are off', async () => {
  const d = tapped({ past: [{ id: OLD, name: 'payroll', repo: 'r', at: 5 }], control: { mode: 'act', notify: 'silent' } }); await d.desk.onTap({ do: 'closed', age: 3 }); d.world.sessions.push({ id: OLD, name: 'payroll', status: 'idle' });
  assert.match(await d.tap('open', OLD), /^Payroll is already open/); assert.ok(!d.did.includes(`resume ${OLD}`)); assert.deepEqual(d.boards.at(-1).closed, []); assert.match(await d.tap('tell', M), /Announcements are off now/);
  const claude = d.world.answers; Object.defineProperty(claude, W, { get() { throw Object.assign(new Error('zebra'), { code: 'EACCES' }); } }); claude[M] = 'Spoken: Fine.'; for (const x of d.world.sessions) x.since = 7; d.later(11 * 60_000); await d.desk.onTap({ do: 'look', age: 1 }); await d.settle(); assert.match(d.row1(M).said, /Fine/);
  const n = d.logs.length; await d.desk.tick(); await d.settle(); assert.equal(d.logs.length, n, 'said once'); assert.doesNotMatch(d.logs.join(), /zebra/);
});
test('Rachel\'s scenes: a cheer when work is done and not for a quick answer, the O.R. for an error, a knock, a salute, a phew, and huh', async () => {
  const d = tapped(); await d.ask('switch to website'); await d.ask('What time is it?'); await d.finish(W, 'Spoken: Two.'); assert.deepEqual(d.scenes, []);
  await d.ask('Fix the login page'); d.later(90_000); await d.finish(W, 'Spoken: It works now.'); assert.deepEqual(d.scenes.splice(0), ['king']); assert.equal(d.said().speech, 'Website. It works now.');
  await d.ask('Fix the rest'); d.later(90_000); await d.finish(W, 'Spoken: The old button or the new one?'); assert.deepEqual(d.scenes.splice(0), ['ask']);
  await d.ask('The new one'); await d.desk.onEvent({ type: 'error', session: W, id: d.marks.get(W).id, at: d.now(), error: 'server' }); assert.deepEqual(d.scenes.splice(0), ['or']); d.world.sessions[0].status = 'idle';
  await d.ask('Zebra'); assert.deepEqual(d.scenes.splice(0), ['huh']);
  const e = await checked(); await e.ask('yes'); await e.finish(W, 'Spoken: Deleted.'); assert.deepEqual(e.scenes.splice(0), ['go', 'king']); const f = await checked(); await f.ask('no'); assert.deepEqual(f.scenes, ['phew']);
  await e.desk.tick(); e.world.sessions.push({ id: R1, name: 'payroll', status: 'idle' }); await e.desk.tick(); assert.deepEqual(e.scenes.splice(0), ['hello']); e.world.sessions[0].status = 'waiting'; await e.desk.tick(); assert.deepEqual(e.scenes, ['knock']);
});
test('the answer waits as long as the scene before it takes, and not at all when there is none', async () => {
  for (const sceneMs of [4321, 0]) {
    const d = setup({ sceneMs }), waited = () => d.waits.splice(0).filter(ms => ms === 4321); await d.ask('switch to website'); await d.ask('Fix the login page'); d.later(90_000); waited(); await d.finish(W, 'Spoken: It works now.'); assert.deepEqual([d.scenes.splice(0), waited()], [['king'], sceneMs ? [4321] : []]);
    await d.ask('Fix the rest'); waited(); await d.desk.onEvent({ type: 'error', session: W, id: d.marks.get(W).id, at: d.now(), error: 'server' }); assert.deepEqual([d.scenes, waited()], [['or'], sceneMs ? [4321] : []]); assert.match(d.said().speech, /hit an error/);
  }
});

// ---- The user's requests on the Show, and what became of each ----
const two = async (more = {}) => { const d = setup(more); await d.ask('Tell website to check the deploy'); await d.ask('Tell menu to list the invoices'); return d; };
test('turns: one request goes from sent to answered, and a single answer is spoken as always', async () => {
  const d = setup(); await d.ask('switch to website'); assert.deepEqual(await d.turns(), []); const n = d.lists.length;
  await d.ask('Computer, when is the deploy?'); assert.deepEqual(await d.turns(), ['1 work deploy']); assert.deepEqual([d.turn(1).you, d.turn(1).text, d.turn(1).check, d.turn(1).at], ['when is the deploy?', '', null, d.now()]);
  assert.deepEqual(d.lists.slice(n).map(l => l[0].state), ['heard', 'work']);
  d.world.speaks = false; const a = await d.finish(W, 'At ten past two.'); assert.equal(a.speech, 'Website. At ten past two.'); assert.deepEqual(await d.turns(), ['1 work deploy'], 'not spoken yet');
  d.begins(a.reading, 0); assert.deepEqual(await d.turns(), ['1 speaking deploy']); assert.equal(d.turn(1).text, 'At ten past two.'); d.quiet('bedroom'); assert.deepEqual(await d.turns(), ['1 speaking deploy']); d.quiet(); assert.deepEqual(await d.turns(), ['1 done deploy']);
  assert.deepEqual(Object.keys(d.turn(1)), ['n', 'you', 'word', 'state', 'text', 'check', 'at']);
});
test('turns: two sessions that answer in the other order, each to its own request, and the voice says which one', async () => {
  const d = await two(); assert.deepEqual(await d.turns(), ['1 work deploy', '2 work invoices']);
  assert.equal((await d.finish(M, 'There are four.')).speech, 'About the invoices question: There are four.'); d.quiet(); assert.deepEqual(await d.turns(), ['1 work deploy', '2 done invoices']); assert.equal(d.turn(2).text, 'There are four.');
  assert.equal((await d.finish(W, 'At ten past two.')).speech, 'About the deploy question: At ten past two.'); d.quiet(); assert.deepEqual(await d.turns(), ['1 done deploy', '2 done invoices']); assert.equal(d.turn(1).text, 'At ten past two.');
  await d.ask('Thank the painter'); assert.equal((await d.finish(M, 'Fine.')).speech, 'Menu. Fine.', 'the others were answered before the user asked');
});
test('turns: the user asked something small since, so the answer is named too; a switch is no question', async () => {
  for (const [words, speech] of [['What sessions are running?', 'About the deploy question: Yes.'], ['Switch to menu', 'Website. Yes.']]) { const d = setup(); await d.ask('Tell website to check the deploy'); await d.ask(words); assert.equal((await d.finish(W, 'Yes.')).speech, speech); assert.equal((await d.turns()).length, 1); }
  const e = await two(); await e.desk.onEvent({ type: 'error', session: W, id: e.marks.get(W).id, at: e.now(), error: 'server' }); assert.equal(e.said().speech, 'About the deploy question: Website hit an error and stopped.'); assert.deepEqual(await e.turns(), ['1 failed deploy', '2 work invoices']); assert.equal(e.turn(1).text, 'Website hit an error and stopped.');
});
test('turns: a request without a word of its own, or with the same one as another, is named by its beginning', async () => {
  const d = setup(); await d.ask('Tell website to do it'); await d.ask('Tell menu to do it'); assert.match((await d.finish(W, 'Yes.')).speech, /^About your request, do it: Yes\.$/);
  const e = setup(); await e.ask('switch to website'); await e.ask('The deploy'); await e.ask('Deploy'); await e.ask('The deploy?'); assert.match((await e.finish(W, 'Yes.')).speech, /^About your request, The deploy: Yes\.$/);
});
test('turns: five in line are each a turn of their own, and what is left out of six is never the one at work or the newest', async () => {
  const d = setup(); await d.ask('switch to website'); for (const w of ['alpha', 'bravo', 'charlie', 'delta', 'echoes', 'foxtrot']) await d.ask(`Look at ${w} please`);
  assert.deepEqual(await d.turns(), ['1 work alpha', '2 wait bravo', '3 wait charlie', '4 wait delta', '5 wait echoes', '6 wait foxtrot']);
  await d.ask('Look at golf please'); assert.deepEqual(await d.turns(), ['1 work alpha', '2 wait bravo', '3 wait charlie', '4 wait delta', '5 wait echoes', '7 failed golf']);
  d.later(2000); await d.finish(W, 'One.'); d.quiet(); await d.desk.tick(); const now = await d.turns(); assert.equal(now.length, 6); assert.ok(now.includes('2 work bravo') && now.includes('6 wait foxtrot'), now.join());
  for (const n of [2, 3, 4, 5, 6]) { const a = await d.finish(W, `Answer ${n}.`); d.quiet(); assert.match(a.speech, new RegExp(`^About the \\w+ question: Answer ${n}\\.$`)); await d.turns(); assert.equal(d.turn(n).text, `Answer ${n}.`); await d.desk.tick(); }
  assert.ok((await d.turns()).every(t => /done|failed/.test(t)));
});
test('turns: forgotten three minutes after their last word, never while open, and then it counts from 1 again', async () => {
  const d = await two(); await d.finish(M, 'Four.'); d.quiet(); d.later(179_000); await d.desk.tick(); assert.equal((await d.turns()).length, 2); d.later(2000); await d.desk.tick(); assert.deepEqual(await d.turns(), ['1 work deploy']);
  for (let i = 0; i < 30; i++) { d.later(60_000); await d.desk.tick(); } assert.deepEqual(await d.turns(), ['1 work deploy']); await d.ask('Tell menu to paint the fence'); assert.deepEqual(await d.turns(), ['1 work deploy', '2 work fence']);
  await d.finish(W, 'Yes.'); await d.finish(M, 'Yes.'); d.quiet(); d.later(181_000); await d.desk.tick(); assert.deepEqual(await d.turns(), []); await d.ask('Tell menu to paint the roof'); assert.deepEqual(await d.turns(), ['1 work roof']);
});
test('turns: a yes and a no belong to the turn that asked', async () => {
  const d = await checked(); assert.deepEqual(await d.turns(), ['1 ask branches']); assert.deepEqual([d.turn(1).check, d.turn(1).text], [d.shown.at(-1)[2], 'I found three. Delete the three merged branches?']); d.quiet(); assert.deepEqual(await d.turns(), ['1 ask branches']);
  await d.ask('yes'); assert.deepEqual(await d.turns(), ['1 work branches']); assert.equal(d.turn(1).check, null); await d.finish(W, 'Spoken: Deleted.'); d.quiet(); assert.deepEqual(await d.turns(), ['1 done branches']); assert.equal(d.turn(1).text, 'Deleted.');
  const e = await checked(); await e.ask('no'); assert.deepEqual(await e.turns(), ['1 no branches']); e.quiet(); assert.deepEqual(await e.turns(), ['1 no branches']);
  const f = await checked(); await f.turns(); await f.tap('yes', undefined, f.turn(1).check); assert.deepEqual(await f.turns(), ['1 work branches']);
  const g = await checked(); g.later(6 * 60_000); await g.desk.tick(); assert.deepEqual(await g.turns(), ['1 done branches'], 'the question ran out');
  const h = await checked(); await h.ask('Never mind the branches, water the garden'); assert.deepEqual(await h.turns(), ['1 done branches', '2 work garden']);
  const i = await checked(); i.world.answers[W] = 'Needs yes: delete\nSpoken: Delete the three merged branches?'; await i.ask('Read your last response'); assert.deepEqual(await i.turns(), ['1 ask branches']); assert.equal(i.turn(1).check, i.shown.at(-1)[2]);
});
test('turns: a late request can be sent after all, once, to the session it was for, and only while it stands there', async () => {
  const d = setup({ control: { mode: 'act' } }); await d.ask('switch to website'); await d.send({ text: 'Delete the old branches.', lost: true }); assert.deepEqual(await d.turns(), ['1 late branches']); assert.equal(d.turn(1).text, '');
  for (const bad of ['1', 2, 1.5, null, undefined, {}, '__proto__']) assert.match(await d.tap('resend', undefined, bad), /not there any more/); assert.equal(d.sent.length, 0);
  await d.ask('switch to menu'); assert.equal(await d.tap('resend', undefined, 1), 'Sent to website.'); assert.deepEqual([d.sent.length, d.sent[0].to, d.sent[0].text.split('] ')[1]], [1, W, 'Delete the old branches']); assert.deepEqual(await d.turns(), ['1 work branches']); assert.equal(d.marks.get(W).sure, undefined);
  assert.match(await d.tap('resend', undefined, 1), /not there any more/); assert.equal(d.sent.length, 1);
  const late = async (text, more) => { const e = setup(more); await e.ask('switch to website'); await e.send({ text, lost: true }); return e; };
  const old = await late('Water the garden'); old.later(181_000); assert.match(await old.tap('resend', undefined, 1), /not there any more/); assert.equal(old.sent.length, 0);
  const off = await late('Water the garden'); off.later(5, false); off.beat({ enabled: false }); assert.equal(await off.tap('resend', undefined, 1), 'Voice is off, so nothing was done.'); off.later(5, false); off.beat({ enabled: true }); assert.match(await off.tap('resend', undefined, 1), /not there any more/); assert.equal(off.sent.length, 0);
  const gone = await late('Water the garden'); gone.world.sessions.shift(); assert.equal(await gone.tap('resend', undefined, 1), 'That session has ended, so nothing was sent.'); assert.deepEqual(await gone.turns(), ['1 failed garden']);
  const stale = await late('Water the garden'); stale.world.fresh = false; await stale.tap('resend', undefined, 1); assert.match(stale.shown.at(-1)[1], /no Claude Code sessions folder.*nothing was done/); assert.equal(stale.sent.length, 0);
  const shy = await late('Water the garden'); shy.world.unguarded.add(W); assert.match(await shy.tap('resend', undefined, 1), /Nothing was sent/); assert.deepEqual(await shy.turns(), ['1 failed garden']);
  const busy = await late('Water the garden'); busy.world.sessions[0].status = 'busy'; assert.match(await busy.tap('resend', undefined, 1), /when it finishes/); assert.deepEqual(await busy.turns(), ['1 wait garden']);
});
test('turns: a late request whose session has ended goes to the usual one, but never when the user had named it', async () => {
  const late = async text => { const d = setup({ sessions: [{ id: W, name: 'website', status: 'idle' }, { id: R1, name: 'nightly-build 2026-12-28', status: 'idle' }], usual: 'nightly-build' }); await d.ask('switch to website'); await d.send({ text, lost: true }); d.world.sessions.shift(); return [await d.tap('resend', undefined, 1), d.sent[0]?.to]; };
  assert.deepEqual(await late('Water the garden'), ['On it.', R1]); assert.deepEqual(await late('Tell website to water the garden'), ['That session has ended, so nothing was sent.', undefined]);
});
test('turns: a yes, a no, a command or one stray word that came too late cannot be sent later', async () => {
  const d = await checked(); for (const text of ['yes', 'Yes, go ahead', 'no', 'stop', 'switch to menu', 'show my sessions', 'What sessions are running?', 'Read your last response', 'Payroll', '', 'x'.repeat(1001)]) await d.send({ text, lost: true }); assert.deepEqual(await d.turns(), ['1 ask branches']);
});
test('turns: what fails says why: not reached, never taken, stopped, closed, dropped, not understood', async () => {
  const start = async () => { const d = setup(); await d.ask('switch to website'); return d; }, why = async (d, n = 1) => { const all = await d.turns(); return [all[n - 1].split(' ')[1], d.turn(n).text]; };
  const a = await start(); a.world.takes = false; a.world.way = 'unreachable'; await a.ask('Water the garden'); assert.deepEqual(await why(a), ['failed', 'I could not reach website, so nothing was sent.']);
  const b = await start(); b.world.takes = false; await b.ask('Water the garden'); assert.deepEqual(await b.turns(), ['1 heard garden']); b.later(121_000); await b.desk.tick(); assert.match((await why(b)).join(), /^failed,Website never took/);
  const c = await start(); await c.ask('Water the garden'); c.world.sessions[0].status = 'idle'; await c.desk.tick(); c.later(11_000); await c.desk.tick(); assert.match((await why(c)).join(), /^failed,Website was stopped/);
  const e = await start(); await e.ask('Water the garden'); await e.ask('Paint the fence'); e.world.sessions.shift(); for (let i = 0; i < 5; i++) await e.desk.tick(); assert.match((await why(e)).join(), /^failed,The session closed/); assert.match((await why(e, 2)).join(), /^failed,The session closed/);
  const f = await start(); await f.ask('Zebra'); assert.deepEqual(await why(f), ['unclear', 'I only heard the word Zebra, so nothing was sent.']);
  const g = setup(); await g.ask('Water the garden'); await g.ask('purple elephants'); assert.deepEqual(await g.turns(), ['1 unclear garden']); assert.equal(g.turn(1).you, 'Water the garden.');
  const h = await start(); await h.ask('Water the garden'); await h.ask('Paint the fence'); await h.tap('drop', W); await h.ask('Stop the current task'); assert.deepEqual(await h.turns(), ['1 no garden', '2 no fence']);
  const i = await start(); i.world.sessions[0].status = 'waiting'; await i.ask('Water the garden'); assert.match((await why(i)).join(), /^failed,Website is waiting for you/);
});
test('turns: voice off in the middle clears them at once, and nothing that comes later brings them back', async () => {
  const d = await two(); const id = d.marks.get(W).id; d.later(5, false); d.beat({ enabled: false }); assert.deepEqual(await d.turns(), []); await d.desk.onEvent({ type: 'stop', session: W, id, at: d.now(), text: 'Yes.' }); await d.desk.tick(); assert.deepEqual(await d.turns(), []);
  const e = await two(); e.desk.onConnection(false); await e.desk.tick(); assert.equal((await e.turns()).length, 2, 'a short break'); e.later(71_000, false); await e.desk.tick(); assert.deepEqual(await e.turns(), []);
});
test('turns: an answer nobody speaks counts as answered, at once when it may not be spoken and after half a minute when the Echo is silent', async () => {
  const d = setup({ control: { notify: 'silent' } }); await d.ask('switch to website'); await d.ask('Water the garden'); await d.finish(W, 'Done so.'); assert.deepEqual(await d.turns(), ['1 done garden']); assert.equal(d.turn(1).text, 'Done so.');
  const e = setup(); e.world.speaks = false; await e.ask('switch to website'); await e.ask('Water the garden'); await e.finish(W, 'Done so.'); await e.desk.tick(); e.later(31_000); await e.desk.tick(); assert.deepEqual(await e.turns(), ['1 done garden']); assert.equal(e.turn(1).text, 'Done so.');
});
test('turns: a button that asks something is one; a phone, a command and the video are not', async () => {
  const d = tapped(); await d.tap('where', W); assert.deepEqual(await d.turns(), ['1 work where']); assert.equal(d.turn(1).you, 'Where are we?'); await d.ask('Tell menu to paint the fence'); assert.equal((await d.finish(W, 'Half way.')).speech, 'Where are we, on website: Half way.');
  const e = setup(); await e.ask('Tell website to paint the fence', 'app:sam'); for (const t of ['switch to menu', 'What sessions are running?', 'status', 'show my videos', 'never mind', 'stop']) await e.ask(t); await e.send({ text: 'Water the garden', lost: true, origin: { key: 'app:sam' } }); assert.deepEqual(await e.turns(), []);
});
test('turns: cleaned like speech, not in the log and not in what is saved', async () => {
  const d = setup(); await d.ask('switch to website'); await d.ask('Use the key sk-abcdefgh12345678 for the zebra in /home/x/y/z.txt'); await d.finish(W, 'The token is hunter22 and the zebra runs.'); await d.turns();
  assert.doesNotMatch(JSON.stringify(d.lists), /sk-|home|txt|hunter/); assert.equal(d.turn(1).word, 'zebra'); assert.doesNotMatch(d.logs.join(), /zebra/); assert.doesNotMatch(JSON.stringify(d.saves), /zebra/);
});
test('turns: the Show hears them again each half minute, for a page that was loaded anew, and an empty list once', async () => {
  const d = setup(); await d.desk.tick(); assert.deepEqual(d.lists, [[]]); d.later(40_000); await d.desk.tick(); assert.equal(d.lists.length, 1); await d.ask('Tell website to paint the fence'); await d.turns(); const n = d.lists.length; await d.desk.tick(); assert.equal(d.lists.length, n); d.later(31_000); await d.desk.tick(); assert.equal(d.lists.length, n + 1);
});
