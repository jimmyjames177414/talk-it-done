// Play everything (show/round.js) on the pages that share machine.js, in a real Chrome. Skipped where there is none. Line Rachel's: line-rachel.test.mjs
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';
import { insideOf } from './hand.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-round-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const DIR = join(ROOT, 'rachel'); mkdirSync(DIR); const run = insideOf('rachel', DIR);
/* global $, t, skip, wait, see, polled, at, touch, press, job, board, film, playAll, LOOK, numbers, sessions, videos, playVideo, openPage, mood, say, confirm, scene, home, films, GOOD */
// The round to its end: what stood there, with its number. Its last one is the page Agents, which has no film (agents-more.test.mjs)
const TOOLS = `window.shown=()=>{const f=document.querySelector('.act video')||document.querySelector('#pHome video.on');return f&&!f.paused?/(\\w+)\\.mp4/.exec(f.getAttribute('src'))[1]:''};
window.whole=async()=>{const o=[];for(let i=0;i<900&&playAll.on();i++){const n=$('round').textContent,w=n+' '+(at()==='rachel'?document.querySelector('#pAv .av').dataset.mood:shown());if(playAll.on()&&n.split(' ')[0]==playAll.at()[0]&&!/ $|resting$/.test(w)&&o[o.length-1]!==w)o.push(w);await skip(400)}return o};window.asBefore=()=>[playAll.on(),!!$('round'),!!document.querySelector('.act'),LOOK.only===undefined,at()];`;
const inside = (run, steps) => run(`async function(){${TOOLS}return(${steps})()}`);

describe('Play everything', { concurrency: 2 }, () => {
test('from another page, once at a time, whatever comes in meanwhile, and what does not begin is left out after two seconds', { skip, timeout: 240_000 }, async () => {
  const got = await inside(run, async function () {
    const o = {}; films([]); sessions(board([job('a')])); openPage('sessions'); await wait(350); films(['king', 'or', 'coffee'].map(name => ({ name, rank: 1, seconds: 2 }))); window.stuck = v => /or\.mp4/.test(v.getAttribute('src'));
    await press('#cog'); const r = $('rAll').getBoundingClientRect(); o.button = [t('rAll'), r.height >= 72]; await press('#rAll'); o.began = [playAll.on(), see($('set')), at(), polled().rests]; touch('pointerdown', 480, 200); touch('pointerup', 480, 200); o.still = playAll.on(); o.twice = [playAll.start(), document.querySelectorAll('#round').length];
    await skip(1000); mood('thinking', true); sessions(board([job('b', { state: 'working' })])); numbers(GOOD); mood('resting'); o.kept = playAll.on(); o.seen = (await whole()).map(x => x.split(' ')[0]).join(); o.after = asBefore(); return o;
  });
  assert.deepEqual(got.button, ['Play everything', true]); assert.deepEqual(got.began, [true, false, 'home', false]); assert.equal(got.still, true); assert.deepEqual(got.twice, [0, 1]); assert.equal(got.kept, true); assert.match(got.seen, /^1,3,4,5,6,7$/); assert.deepEqual(got.after, [false, false, false, true, 'home']);
});
test('a finger, their voice, an answer, a question, a video, a page, home and Voice off end it at once; with Voice off it plays when the user asks, without sound', { skip, timeout: 240_000 }, async () => {
  const got = await inside(run, async function () {
    const o = {}, day = () => { numbers(GOOD); sessions(board([job('b', { state: 'waiting' })])); }, ways = { tap: () => { touch('pointerdown', 700, 90); touch('pointerup', 700, 90); }, ear: () => mood('listening'), heard: () => mood('thinking'), say: () => say('', 'Words.', 5), ask: () => confirm('Shall I?', 'q'), video: () => playVideo('a'), page: () => openPage('sessions'), home: () => home(), voice: () => sessions(board([], { voice: false })) };
    films([{ name: 'king', rank: 3, seconds: 9 }]); videos([film('a')]); for (const k in ways) { day(); home(); await skip(600); playAll.start(); await skip(1500); const was = [playAll.on(), !!document.querySelector('.act')].join(); ways[k](); await skip(150); o[k] = `${was} ${asBefore().slice(0, 4)}`; if ($('v')) $('v').cmd('stop'); confirm(null); home(); await skip(3500); }
    sessions(board([], { voice: false })); await skip(300); await press('#cog'); await press('#rAll'); await skip(1000); o.night = [playAll.on(), shown(), document.querySelector('.act video').muted]; return o;
  });
  const { night, ...ways } = got; assert.equal(Object.keys(ways).length, 9); for (const k in ways) assert.equal(ways[k], 'true,true false,false,false,true', k); assert.deepEqual(night, [true, 'king', true]);
});
test('Just Rachel: her films, each once, then how she listens, thinks, speaks and asks on her own page, and home again', { skip, timeout: 240_000 }, async () => {
  const got = await inside(run, async function () {
    const o = {}; films([{ name: 'king', rank: 3, seconds: 2 }, { name: 'coffee', mood: 'day', seconds: 2 }, { name: 'huh', rank: 1, seconds: 2 }]); window.stuck = v => /huh/.test(v.getAttribute('src')); await press('#cog'); await press('#rAll'); o.seen = await whole(); await wait(350); o.after = asBefore(); o.her = document.querySelector('#pAv .av').dataset.mood;
    playAll.of.list = (l => () => l().slice(-4))(playAll.of.list); playAll.start(); await skip(1500); o.there = [at(), playAll.on()]; mood('listening'); o.ear = [at(), playAll.on()]; mood('resting'); await skip(3500); o.back = [at(), document.querySelector('#pAv .av').dataset.mood]; return o;
  });
  assert.deepEqual(got, { seen: ['1 of 8 king', '2 of 8 coffee', '4 of 8 listening', '5 of 8 thinking', '6 of 8 speaking', '7 of 8 needsyou'], after: [false, false, false, true, 'home'], her: 'resting', there: ['rachel', true], ear: ['rachel', false], back: ['home', 'resting'] });
});
});
