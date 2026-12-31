// The page Agents (show/agents.js): when it draws, what it does with strange numbers, and Play everything, in a real Chrome. Skipped where there is none
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';
import { insideAgents } from './agents-hand.mjs';
import { GOOD } from './hand.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-agents-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const inside = insideAgents(ROOT);
/* global $, wait, see, at, press, swipe, job, board, film, numbers, sessions, videos, playVideo, say, home, playAll, films, agents, D, run, pics, there, say1, tasks, kept */

describe('the page Agents, more of it', { concurrency: 2 }, () => {
for (const who of ['rachel', 'line']) test(`${who}: nothing is drawn while the user does not see it, and the titles go when the user leaves`, { skip, timeout: 240_000 }, async () => {
  const got = await inside(who, async function () {
    const o = {}; sessions(board([job('a')])); agents(D(4)); await run(300); o.home = [await pics(600), kept(), document.body.textContent.includes('Task 0')]; await there(); agents(D(4)); await run(2600); o.on = (await pics(900)) > 0; await press('#cog'); await run(700); o.cog = await pics(800); home(); await run(600); await there(); agents(D(4)); await run(2500);
    videos([film('v')]); playVideo('v'); await run(700); o.video = await pics(800); $('v').cmd('stop'); await run(1500); o.after = [at(), (await pics(900)) > 0]; say('', 'Words.', 5); await run(700); o.words = await pics(600); home(); await run(700); o.left = [await pics(600), kept(), document.body.textContent.includes('Task 0')];
    await there(); const still = D(2); still.list[0].agents.forEach(a => { a.state = 'still'; }); still.about = true; agents(still); await run(4500); o.still = [await pics(1200), tasks(), see([...document.querySelectorAll('.agL div')].find(e => e.textContent === 'about'))]; const l = D(2); l.list[0].agents[0].state = 'waits'; agents(l); await run(900); o.waits = getComputedStyle(document.querySelector('.agT')).color; return o;
  });
  assert.deepEqual(got, { home: [0, 0, false], on: true, cog: 0, video: 0, after: ['agents', true], words: 0, left: [0, 0, false], still: [0, ['Task 0 0', 'Task 0 1'], true], waits: 'rgb(92, 200, 255)' });
});
test('forty agents, strange titles, numbers that are none, and nobody who answers', { skip, timeout: 240_000 }, async () => {
  const got = await inside('rachel', async function () {
    const o = {}; await there(); o.first = say1(); const d = D(14, 8, 3, 0, 0); d.agents = 40; d.about = true; d.list[0].agents[0].task = '<img src=x onerror=wrong.push(1)> and a very long title that goes on and on'; d.list[1].state = 'needs'; agents(d); await run(3500); o.many = [say1()[0], kept(), tasks().length > 3 && tasks().length < 9, !document.querySelector('.ag img'), document.querySelector('.agS').classList.contains('need')];
    const turns = new Set(); for (let i = 0; i < 4; i++) { tasks().forEach(t => turns.add(t)); await run(6000); } o.turns = turns.size > 9; const e = [...document.querySelectorAll('.agT')]; o.out = e.every(x => x.getBoundingClientRect().right <= 960);
    for (const bad of [null, undefined, 7, {}, { agents: 'x', sessions: 1 }]) { agents(bad); } o.nobody = say1(); home(); await run(600); await there(); agents(D(1)); await run(400); o.back = say1()[0]; await skip(46_000); await run(700); o.away = [say1(), kept()]; return o;
  });
  assert.deepEqual(got, { first: ['Looking...'], many: ['40', 25, true, true, true], turns: true, out: true, nobody: ['The PC does not answer'], back: '1', away: [['The PC does not answer'], 0] });
});
for (const who of ['rachel', 'line']) test(`${who}: Play everything shows it once with made-up numbers, from one to many and back, and what is true stands there afterwards`, { skip, timeout: 240_000 }, async () => {
  const got = await inside(who, async function () {
    const o = {}; sessions(board([job('a')])); if (window.films) films([{ name: 'king', rank: 3, seconds: 2 }]); numbers(GOOD); agents({ agents: 7, sessions: 3, about: false }); const all = playAll.of.list(); o.last = all.map(s => s.film).filter(f => f === 'agents').length === 1 && all.at(-1).film === 'agents'; playAll.of.list = () => all.slice(-1); o.starts = playAll.start(); const n = [], says = new Set(); let ex = true;
    for (let i = 0; i < 300 && playAll.on(); i++) { await skip(300); if (at() === 'agents' && window.ag()) { const [a, , s] = say1(); if (n.at(-1) !== a) n.push(a); says.add(s); if (i === 20) agents({ ...window.D(2), agents: 2 }); } } o.n = n.filter(x => x !== '7').join(' '); o.example = [...says].filter(s => s.startsWith('An example: ')).length; await run(900); o.home = [at(), kept()]; await there(); o.true = say1()[0]; return o;
  });
  assert.deepEqual(got, { last: true, starts: 1, n: '1 5 12 24 6 1 0', example: 7, home: ['home', 0], true: '2' });
});
test('who wants no motion gets one still picture for each change', { skip, timeout: 240_000 }, async () => {
  const got = await inside('rachel', async function () { const o = {}; await there(); agents(D(3, 1)); await run(1200); o.there = [tasks().length, await pics(1200)]; agents(D(1, 1)); await run(1200); o.less = [tasks().length, kept(), await pics(1200)]; return o; }, { flags: ['--force-prefers-reduced-motion'] });
  assert.deepEqual(got, { there: [4, 0], less: [2, 2, 0] });
});
});
