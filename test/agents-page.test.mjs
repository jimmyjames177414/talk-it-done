// The page Agents (show/agents.js) of both assistants, in a real Chrome. Skipped where there is none. What runs: agents.test.mjs
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';
import { insideAgents } from './agents-hand.mjs';
import { GOOD } from './hand.mjs';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { page } from '../service/src/screen.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-agents-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const inside = insideAgents(ROOT);
/* global $, wait, see, at, press, swipe, job, board, film, numbers, sessions, videos, playVideo, say, home, playAll, agents, D, run, pics, there, say1, tasks, kept */

const WHO = ASSISTANTS.map(a => a.id);

describe('the page Agents', { concurrency: 2 }, () => {
test('it is in every page once, with nothing left open, and needs nothing from a look', () => { for (const w of WHO) { const p = page(GOOD, true, w); assert.equal(p.split('function agentsPage(').length, 2, w); assert.doesNotMatch(p, /\{\{|https?:\/\/(?!www\.w3\.org\/2000\/svg)/); } });
for (const who of WHO) test(`${who}: beside Sessions, one line that splits into many and comes together, large enough, and home by itself`, { skip, timeout: 240_000 }, async () => {
  const got = await inside(who, async function () {
    const o = {}, seen = []; agents({ agents: 5, sessions: 2, about: false }); for (let i = 0; i < 4; i++) { await swipe(-500); seen.push(at()); } o.order = seen; home(); await run(600); await there(); o.at = at(); o.before = [say1(), kept()];
    agents(D(3, 2)); await run(2800); o.five = [say1(), tasks()]; const box = e => e.getBoundingClientRect(), cog = box($('cog')), big = [...document.querySelectorAll('.agN')], S = getComputedStyle; o.large = big.every(e => parseFloat(S(e.querySelector('b')).fontSize) >= 80 && box(e).right <= cog.left + 1) && !(box(big[0]).right > box(big[1]).left); o.letters = [...document.querySelectorAll('.agT.on,.agS')].every(e => parseFloat(S(e).fontSize) >= 28 && box(e).left >= 0 && box(e).right <= 960 && e.scrollWidth <= e.clientWidth);
    const p = await pics(1000); o.calm = p > 0 && p <= 21; agents(D(1, 0)); await run(3500); o.one = [say1()[0], tasks(), kept()]; agents(D(0, 0)); await run(6500); o.none = [say1()[0], kept(), await pics(1200)]; await skip(61_000); o.home = at(); return o;
  });
  assert.deepEqual(got, { order: ['sessions', 'agents', 'videos', 'clock'], at: 'agents', before: [['5', '2', ''], 0], five: [['5', '2', 'So many.'], ['Task 0 0', 'Task 0 1', 'Task 0 2', 'Task 1 0', 'Task 1 1']], large: true, letters: true, calm: true, one: ['1', ['Task 0 0'], 1], none: ['0', 0, 0], home: 'home' });
});
});
