// A tap while the Show listens (show/hold.js), on every page, in a real Chrome. Skipped where there is none.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';
import { insideOf } from './hand.mjs';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { PAUSES } from '../service/src/media.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-hold-')), skip = !chrome && 'no Chrome here'; after(() => rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
/* global $, wait, skip, see, taps, touch, polled, at, board, job, film, turn, sessions, videos, playVideo, mood, say, confirm, turns, home */
async function STEPS() {
  const o = {}, sign = () => see($('hold')) ? $('hold').lastChild.textContent : '', tap = async (x = 700, y = 120) => { touch('pointerdown', x, y); touch('pointerup', x, y); (document.elementFromPoint(x, y) || document.body).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(20); };
  const all = []; for (let x = 40; x < 960; x += 110) for (const y of [30, 160, 300, 420]) all.push([x, y]);
  sessions(board([job('a', { state: 'working' }), job('b')])); videos([film('f')]); turns([]); await skip(500); taps(); o.rest = sign();
  mood('listening'); await tap(); o.early = [taps(), sign()]; await skip(500); await tap(); o.one = [taps(), sign()]; for (const p of all) await tap(...p); o.more = [taps(), sign(), document.querySelectorAll('.act,#v').length];
  mood('thinking'); o.over = sign(); mood('listening'); await skip(500); o.next = sign(); touch('pointerdown', 700, 120); mood('thinking'); touch('pointerup', 700, 120); o.ended = taps();
  mood('listening'); await skip(500); touch('pointerdown', 700, 120); touch('pointermove', 400, 120); touch('pointerup', 400, 120); o.swipe = taps(); home(); o.home = sign();
  // everywhere it opens nothing else
  o.any = []; for (const [x, y] of all) { mood('thinking'); mood('listening'); await skip(450); await tap(x, y); const t = taps(); if (JSON.stringify(t) !== '[{"do":"pause"}]' || at() !== 'rachel' && at() !== 'home') o.any.push([x, y, t, at()]); }
  mood('resting'); home(); await skip(4000); turns([turn(1, 'late'), turn(2, 'work')]); mood('listening'); await skip(500); for (const [x, y] of all.slice(0, 12)) await tap(x, y); o.talk = taps();
  // the Show's own video, held while it listens
  mood('resting'); home(); await skip(4000); playVideo('f'); mood('listening'); await skip(500); await tap(480, 200); o.video = [taps(), $('v').state()]; $('v').cmd('stop');
  // a question keeps its answers
  mood('resting'); home(); await skip(4000); confirm('Delete it?', 'q7'); mood('listening'); await skip(500); o.ask = sign(); const no = [...document.querySelectorAll('.no,[data-do=no]')].find(see), r = no.getBoundingClientRect(); await tap(r.left + r.width / 2, r.top + r.height / 2); o.no = taps();
  mood('resting'); mood('listening'); await skip(121_000); o.given = sign(); return o;
}
describe('a tap while it listens', { concurrency: 2 }, () => {
  for (const { id, name } of ASSISTANTS) test(`${name}: once for each request, it opens nothing, and Yes and No stay`, { skip }, async () => {
    const own = join(ROOT, id); mkdirSync(own); const o = await insideOf(id, own)(STEPS), P = [{ do: 'pause' }], T = PAUSES ? 'Tap: pause the video' : 'Tap: stop listening';
    assert.deepEqual(o, { rest: '', early: [[], T], one: [P, 'Got your tap'], more: [[], 'Got your tap', 0], over: '', next: T, ended: [], swipe: [], home: '', any: [], talk: P, video: [P, 'held'], ask: '', no: [{ do: 'no', n: 'q7' }], given: '' });
  });
});
