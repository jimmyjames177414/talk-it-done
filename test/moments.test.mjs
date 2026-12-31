// When Rachel acts by herself, with made-up numbers and a made-up clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMoments, createPassing } from '../service/src/moments.mjs';
import { SCENES } from '../service/src/scenes.mjs';

const V = { sprintDay: '6 of 8', nextMeeting: '3:30 PM', waiting: '3', usage: '41%' }, t = (h, m = 0, d = 29) => new Date(2026, 11, d, h, m);      // the 29th is a Tuesday
test('voice comes on in the morning, and goes off at night: once a day, and not when the user switches it by day', () => {
  const look = createMoments(); assert.equal(look(V, false, t(6, 59)), null); assert.equal(look(V, true, t(7)), 'morning'); assert.equal(look(V, false, t(7, 5)), null); assert.equal(look(V, true, t(7, 6)), null);
  assert.equal(look(V, false, t(14)), null); assert.equal(look(V, true, t(14, 1)), null); assert.equal(look(V, false, t(23)), 'night'); assert.equal(look(V, true, t(7, 0, 30)), 'morning');
  assert.equal(createMoments()(V, true, t(8)), null, 'a restart in the morning is not a morning');
});
test('a meeting in five minutes: once for each, and none that is over or tomorrow\'s', () => {
  const look = createMoments(); assert.equal(look(V, true, t(15, 24)), null); assert.equal(look(V, true, t(15, 25)), 'meeting'); assert.equal(look(V, true, t(15, 26)), null); assert.equal(look({ ...V, nextMeeting: '3:35 PM' }, true, t(15, 31)), 'meeting');
  assert.equal(look({ ...V, nextMeeting: 'none left' }, true, t(15, 40)), null); assert.equal(look({ ...V, nextMeeting: '12:03 PM' }, true, t(12)), 'meeting'); assert.equal(look({ ...V, nextMeeting: '3:45 PM' }, false, t(15, 41)), null, 'voice is off');
});
test('the numbers: nobody waits any more, Claude use over 80, a new sprint day, and what cannot be read is no news', () => {
  const look = createMoments(), at = t(12); look(V, true, at); assert.equal(look({ ...V, waiting: '?' }, true, at), null); assert.equal(look({ ...V, waiting: '0' }, true, at), null, 'it came from a ?'); look(V, true, at); assert.equal(look({ ...V, waiting: '0' }, true, at), 'clear');
  assert.equal(look({ ...V, waiting: '0', usage: '80%' }, true, at), 'hot'); assert.equal(look({ ...V, waiting: '0', usage: '85%' }, true, at), null); assert.equal(look({ ...V, sprintDay: '7 of 8', waiting: '0', usage: '3%' }, true, at), 'post'); assert.equal(look({}, true, at), null); assert.equal(look(null, true, at), null);
});
test('Friday at five, and the evening of the last sprint day', () => {
  const look = createMoments(); assert.equal(look(V, true, t(16, 59, 25)), null); assert.equal(look(V, true, t(17, 0, 25)), 'friday'); assert.equal(look(V, true, t(17, 1, 25)), null); assert.equal(look({ ...V, sprintDay: '8 of 8' }, true, t(17, 2, 25)), 'finish'); assert.equal(look({ ...V, sprintDay: '8 of 8' }, true, t(17, 3, 25)), null);
});
test('nothing happens for three quarters of an hour: a quiet scene, each in its turn, and none while voice is off', () => {
  const look = createMoments(), min = m => new Date(t(12).getTime() + m * 60_000); assert.equal(look(V, true, min(0)), null); assert.equal(look(V, true, min(44)), null); assert.equal(look(V, true, min(45)), 'beagle'); assert.equal(look(V, true, min(46)), null);
  look.played(min(80)); assert.equal(look(V, true, min(91)), null); assert.equal(look(V, true, min(125)), 'read'); assert.equal(look(V, false, min(300)), null); assert.equal(look(V, true, min(301)), null); assert.equal(look({ ...V, nextMeeting: 'none left' }, true, min(346)), 'jeep');
});
test('a new sprint day comes at night, and she hops to it in the morning, after her good morning', () => {
  const look = createMoments(); look(V, true, t(22)); assert.equal(look(V, false, t(23)), 'night'); const next = { ...V, sprintDay: '7 of 8' }; for (let h = 0; h < 7; h++) assert.equal(look(next, false, t(h, 0, 30)), null);
  assert.equal(look(next, true, t(7, 0, 30)), 'morning'); assert.equal(look(next, true, t(7, 1, 30)), 'post'); assert.equal(look(next, true, t(7, 2, 30)), null);
});
test('what comes by on her page: 10 to 20 minutes after any other scene, only while the screen rests', () => {
  for (const [dice, gap] of [[0, 10], [.5, 15], [.999, 19.99]]) {
    const pass = createPassing(() => dice), min = m => new Date(+t(12) + m * 60_000); assert.equal(pass(['market'], true, min(0)), null, 'not right after the start');
    assert.equal(pass(['market'], true, min(gap - .1)), null); assert.equal(pass(['market'], false, min(gap + .1)), null); assert.equal(pass(['market'], true, min(gap + .1)), 'market', 'it waits for the rest');
    pass.played('market', min(60)); pass.played('king', min(70)); assert.equal(pass(['market'], true, min(70 + gap - .1)), null); assert.equal(pass(['market'], true, min(70 + gap + .1)), 'market');
  }
});
test('what comes by: from 7 to 23, what fits the time of the day, and never one that belongs to an event', () => {
  const all = ['king', 'market', 'page', 'wish'], at = (h, m, there = all) => { const pass = createPassing(() => 0); pass.played('', new Date(+t(h, m) - 3_600_000)); return pass(there, true, t(h, m)); };
  assert.deepEqual([at(9), at(17, 0), at(22, 59), at(23, 0), at(6, 59)], ['market', 'page', 'wish', null, null]); assert.equal(at(9, 0, ['page', 'king']), null); assert.equal(at(9, 0, ['king', 'read']), 'read', 'the quiet ones fit all day');
  const pass = createPassing(() => 0); pass(all, true, t(6, 59)); assert.equal(pass(all, true, t(7, 0)), null, 'the good morning comes first'); assert.equal(pass(all, true, t(7, 11)), 'market');
});
test('what comes by: each has its turn before one comes again, and never the same twice in a row', () => {
  const there = Object.keys(SCENES), day = there.filter(n => SCENES[n].mood === 'day' || !SCENES[n].rank && !SCENES[n].mood); let seed = 5; const pass = createPassing(() => (seed = seed * 16807 % 2147483647) / 2147483647), came = [];
  for (let k = 0; k < 3 * day.length; k++) { const now = t(12, 0, 1 + k % 28); pass.played('', new Date(+now - 3_600_000)); const n = pass(there, true, now); pass.played(n, now); came.push(n); }
  for (let r = 0; r < 3; r++) assert.deepEqual(came.slice(r * day.length, (r + 1) * day.length).sort(), [...day].sort(), `round ${r + 1}`); for (let i = 1; i < came.length; i++) assert.notEqual(came[i], came[i - 1]);
});
