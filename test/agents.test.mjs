// What runs on this PC, as the page Agents tells it (service/src/agents.mjs), with made-up session folders. Nothing here reads the real ones. The page itself: agents-page.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgents, createPlain, sentence } from '../service/src/agents.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-agents-')); after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const LINES = { think: { type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }, command: { type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'Bash' }] } }, end: { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'SECRET words' }] } },
  stopped: { type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } }, quoted: { type: 'user', message: { content: [{ type: 'tool_result', content: '[Request interrupted by user]' }] } } };
let homes = 0; const uuid = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
function world() {
  const home = join(ROOT, `home${++homes}`), proc = join(home, 'proc'), t0 = Date.now(); let shift = 0;
  mkdirSync(proc, { recursive: true }); mkdirSync(join(home, '.claude/sessions'), { recursive: true });
  const w = { home, look: createAgents({ home, proc, now: () => t0 + shift }), later: s => { shift += s * 1000; },
    program: (pid, start = '77') => { mkdirSync(join(proc, String(pid)), { recursive: true }); writeFileSync(join(proc, String(pid), 'stat'), `${pid} (a (b) c) S ${Array(18).fill(0).join(' ')} ${start} 0`); }, dies: pid => rmSync(join(proc, String(pid)), { recursive: true }),
    session(n, { root = '.claude', status = 'busy', cwd = '/w/x', startedAt = t0 - 9e6 } = {}) {
      const s = { id: uuid(n), pid: 100 + n, root, cwd }; w.program(s.pid); mkdirSync(join(home, root, 'sessions'), { recursive: true }); writeFileSync(join(home, root, 'sessions', `${s.pid}.json`), JSON.stringify({ pid: s.pid, sessionId: s.id, cwd, name: 'Client Budget', kind: 'interactive', status, startedAt, procStart: '77' }));
      s.dir = join(home, root, 'projects', cwd.replace(/\W/g, '-'), s.id, 'subagents'); mkdirSync(s.dir, { recursive: true }); return s; },
    // quiet: seconds since its last line; end: seconds from that line to the note that it is finished
    agent(s, id, { title = 'Check the page', last = 'think', quiet = 0, end, raw } = {}) { const log = join(s.dir, `agent-${id}.jsonl`), meta = join(s.dir, `agent-${id}.meta.json`), when = (t0 + shift) / 1000 - quiet; writeFileSync(log, `${JSON.stringify(LINES.end)}\n${raw ?? JSON.stringify(LINES[last])}\n{"type":"api-request"}\n`); utimesSync(log, when, when); writeFileSync(meta, JSON.stringify({ description: title, ...(end === undefined ? {} : { finished: true }) })); utimesSync(meta, when + (end || 0), when + (end || 0)); },
    of: () => Object.fromEntries((w.look()?.list || []).flatMap(x => x.agents.map(a => [a.id, a.state]))) };
  return w;
}
test('a running agent and one that is finished, stopped, sent on again, or was left behind', () => {
  const w = world(), s = w.session(1), a = (id, o) => w.agent(s, id, o);
  a('works'); a('thinks', { quiet: 200 }); a('command', { last: 'command', quiet: 30 }); a('waits', { last: 'command', quiet: 200 }); a('long', { last: 'command', quiet: 700 }); a('silent', { quiet: 400 }); a('lost', { quiet: 3700 });
  a('done', { last: 'end', end: 0 }); a('done2', { last: 'end', quiet: 600, end: 1 }); a('stopped', { last: 'stopped', quiet: 5 }); a('quoted', { last: 'quoted', quiet: 5 }); a('ended', { last: 'end', quiet: 30 }); a('ending', { last: 'end', quiet: 10 }); a('again', { last: 'command', quiet: 1, end: -500 }); a('againdone', { last: 'end', quiet: 1, end: -500 });
  assert.deepEqual(w.of(), { works: 'works', thinks: 'works', command: 'works', waits: 'waits', long: 'still', silent: 'still', quoted: 'works', ending: 'works', again: 'works' });
  const v = w.look(); assert.deepEqual([v.agents, v.sessions, v.about], [9, 1, true]); assert.match(v.says, /^About 9 agents for one session.* Two stand still\.$/);
});
test('it goes within half a minute: finished, stopped, or its session gone, started anew, or another program with its number', () => {
  const w = world(), s = w.session(1), two = w.session(2, { root: '.claude-second' }), three = w.session(3); w.agent(s, 'a'); w.agent(s, 'b'); w.agent(two, 'c'); w.agent(three, 'd'); assert.deepEqual(Object.keys(w.of()).sort(), ['a', 'b', 'c', 'd'], 'every login has its own folder');
  w.later(10); w.agent(s, 'a', { last: 'end', end: 0 }); w.agent(s, 'b', { last: 'stopped' }); w.later(10); assert.deepEqual(w.of(), { c: 'works', d: 'works' });
  w.dies(102); assert.deepEqual([w.of(), w.look().sessions], [{ d: 'works' }, 2]); w.program(103, '78'); assert.deepEqual([w.of(), w.look().sessions], [{}, 1]);
  const v = world(), r = v.session(1, { startedAt: Date.now() - 60_000 }); v.agent(r, 'old', { quiet: 90 }); v.agent(r, 'new'); assert.deepEqual(v.of(), { new: 'works' }, 'the session came back without its agents');
});
test('what cannot be known: no folder of Claude Code says nothing, broken files are passed over', () => {
  const w = world(), s = w.session(1); w.agent(s, 'a'); assert.deepEqual([w.look().agents, w.look().about], [1, false]); assert.equal(createAgents({ home: join(ROOT, 'nobody') })(), null);
  const reg = join(w.home, '.claude/sessions'); for (const [i, bad] of ['', '{', 'null', '{"sessionId":"../../x","pid":101}', `{"sessionId":"${uuid(9)}","pid":"one"}`, `{"sessionId":"${uuid(8)}","pid":999}`].entries()) writeFileSync(join(reg, `${500 + i}.json`), bad);
  writeFileSync(join(s.dir, 'agent-half.meta.json'), '{"desc'); writeFileSync(join(s.dir, 'agent-half.jsonl'), ''); writeFileSync(join(s.dir, 'agent-alone.meta.json'), '{}'); writeFileSync(join(s.dir, 'agent-x.prefix.json'), '{}'); mkdirSync(join(s.dir, 'agent-dir.meta.json')); writeFileSync(join(s.dir, 'agent-nul.meta.json'), 'null'); writeFileSync(join(s.dir, 'agent-nul.jsonl'), 'no json\n');
  w.agent(s, 'huge', { quiet: 9, raw: JSON.stringify({ ...LINES.think, more: 'y'.repeat(200_000) }) }); assert.deepEqual(w.of(), { a: 'works', nul: 'works', huge: 'works' });
  assert.equal(w.look().list[0].agents.find(a => a.id === 'nul').task, 'a task');
});
test('nothing of a session but its state comes out, and of an agent only its title', () => {
  const w = world(), s = w.session(1), q = w.session(2, { status: 'waiting' }); w.session(3, { status: 'idle' }); w.agent(s, 'a', { title: 'Check the page, then tell Maria' }); w.agent(q, 'b', { title: 'Check the page' });
  const out = JSON.stringify(w.look()); assert.doesNotMatch(out, /SECRET|Client|Budget|Maria|\/w/); assert.deepEqual(w.look().list.map(x => [x.state, x.agents.map(a => a.task)]), [['works', ['a task']], ['needs', ['Check the page']], ['rests', []]]); assert.equal(w.look().says, 'One session needs you. 2 agents at work.');
});
test('forty agents: the number is true, twenty-five are drawn, and a look costs under 50 ms of processor', () => {
  const w = world(), s = w.session(1), two = w.session(2); for (let i = 0; i < 40; i++) w.agent(i < 30 ? s : two, `n${String(i).padStart(2, '0')}`, { quiet: i % 2 ? 30 : 0 }); for (let i = 0; i < 300; i++) w.agent(s, `old${i}`, { last: 'end', quiet: 5000, end: 0 });
  const v = w.look(); assert.deepEqual([v.agents, v.list.reduce((n, x) => n + x.agents.length, 0)], [40, 25]); const c = process.cpuUsage(); for (let i = 0; i < 10; i++) w.look(); const d = process.cpuUsage(c); assert.ok((d.user + d.system) / 10_000 < 50, `${(d.user + d.system) / 10_000} ms`);
});
test('a title: at most five words, and "a task" where any word is not on the list, a path or a number of a work item is in it', () => {
  const plain = createPlain();
  for (const [t, is] of [['Repair the headset page', 'Repair the headset page'], ['Review the new page: all of it', 'Review the new page'], ['Check every page of the old and new list', 'Check every page'], ['Fix, then test', 'Fix then test'], ['  Draw\nten\tpictures ', 'Draw ten pictures'], ["The user's page", 'a task']]) assert.equal(plain(t), is, t);
  for (const t of ['Review the Acme page', 'Acme review', 'ACME REVIEW', 'acme review', 'Ask maria about it', "Fix maria's page", 'Look at Kowalski', 'Fix bug 12345', 'Review PR 72', 'Check INC1234567', 'Close #12', 'Fix #7', 'Read /home/x/notes', 'Fix src/app', 'Test page.mjs', 'Open https://x.y', 'Mail a@b.c', 'Fix C:\\x', 'Draw <img src=x>', '', '   ', '...', null, undefined, 7, {}, '\u4f60\u597d', '\u{1f600}']) assert.equal(plain(t), 'a task', String(t));
  assert.ok(plain('Make '.repeat(300)).length <= 40);
});
test('the sentence: from fixed words only, and never too long', () => {
  const s = (n, state = 'works', task = 'Make films') => ({ state, agents: Array(n).fill({ task, state: 'works' }) });
  assert.equal(sentence([]), 'All is quiet. Nobody is working.'); assert.equal(sentence([s(0, 'rests')]), 'All is quiet. Nobody is working.'); assert.equal(sentence([s(0), s(0, 'rests')]), 'No agents. One session at work.'); assert.equal(sentence([s(1)]), '1 agent for one session: films.'); assert.equal(sentence([s(2, 'needs'), s(0, 'needs')], true), 'Two sessions need you. About 2 agents at work.'); assert.equal(sentence([s(3, 'works', 'Zebra words')]), '3 agents for one session.');
  const all = ['films', 'game', 'speech', 'headset', 'weather', 'screen', 'pictures', 'page', 'play', 'check', 'test', 'plan', 'notes', 'read', 'fix', 'build'].map(task => ({ task, state: 'still' })); for (let i = 0; i < all.length; i++) { const t = sentence([{ state: 'works', agents: all.slice(i) }, s(1)], true); assert.ok(t.length <= 62, t); }
});
